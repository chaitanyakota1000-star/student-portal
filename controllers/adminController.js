const path = require('path');
const fs = require('fs');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const FacultyProfile = require('../models/FacultyProfile');
const Course = require('../models/Course');
const Grade = require('../models/Grade');
const Timetable = require('../models/Timetable');
const Certificate = require('../models/Certificate');
const {
  normalizeOptionalString,
  normalizeOptionalNumber,
  normalizeSection,
  parseTimeToMinutes,
  computeAllStudentShortages,
  recalculateAndUpdateStudentCgpa,
  createStudentRecord,
  updateStudentRecord,
  deleteStudentRecord,
  upsertSemesterSubjectGrade,
  createCertificateRecord
} = require('../utils/academicHelpers');

async function getDashboard(req, res, next) {
  try {
    const [
      totalStudents,
      totalFaculty,
      totalCourses,
      publishedTimetableCount,
      pendingCertCount,
      approvedCertCount,
      shortages
    ] = await Promise.all([
      StudentProfile.countDocuments({}),
      FacultyProfile.countDocuments({}),
      Course.countDocuments({}),
      Timetable.countDocuments({ isPublished: true }),
      Certificate.countDocuments({ status: 'Pending' }),
      Certificate.countDocuments({ status: 'Approved', isPublished: true }),
      computeAllStudentShortages(75)
    ]);

    const recentCertificates = await Certificate.find({})
      .populate('student', 'fullName rollNumber section')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    return res.render('admin/dashboard', {
      title: 'Admin Dashboard',
      pageTitle: 'Administration Overview',
      activeNav: 'dashboard',
      user: req.session.user,
      kpis: {
        totalStudents,
        totalFaculty,
        totalCourses,
        publishedTimetableCount,
        pendingCertCount,
        approvedCertCount,
        shortageCount: shortages.length
      },
      shortages: shortages.slice(0, 5),
      recentCertificates
    });
  } catch (err) {
    return next(err);
  }
}

async function getStudents(req, res, next) {
  try {
    const [students, grades, courses] = await Promise.all([
      StudentProfile.find({}).populate('user', 'email isActive').sort({ rollNumber: 1 }).lean(),
      Grade.find({}).sort({ semester: -1 }).lean(),
      Course.find({}).sort({ code: 1 }).lean()
    ]);

    return res.render('admin/students', {
      title: 'Manage Students',
      pageTitle: 'Student Records & Academic Publishing',
      activeNav: 'students',
      user: req.session.user,
      students,
      grades,
      courses,
      flashMessage: req.query.msg || null,
      errorMessage: req.query.err || null
    });
  } catch (err) {
    return next(err);
  }
}

async function postCreateStudent(req, res, next) {
  try {
    const result = await createStudentRecord(req.body, req.session.user.id);
    if (!result.ok) {
      return res.redirect('/admin/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/admin/students?msg=' + encodeURIComponent('Student created successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postUpdateStudent(req, res, next) {
  try {
    const result = await updateStudentRecord(req.params.id, req.body, req.session.user.id);
    if (!result.ok) {
      return res.redirect('/admin/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/admin/students?msg=' + encodeURIComponent('Student updated successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postDeleteStudent(req, res, next) {
  try {
    const result = await deleteStudentRecord(req.params.id);
    if (!result.ok) {
      return res.redirect('/admin/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/admin/students?msg=' + encodeURIComponent('Student deleted successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postUploadGrade(req, res, next) {
  try {
    const result = await upsertSemesterSubjectGrade(req.body, req.session.user.id, 'Exam Cell Admin');
    if (!result.ok) {
      return res.redirect('/admin/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/admin/students?msg=' + encodeURIComponent('Grade record saved and updated.'));
  } catch (err) {
    return next(err);
  }
}

async function postToggleGradePublish(req, res, next) {
  try {
    const gradeDoc = await Grade.findById(req.params.id);
    if (!gradeDoc) {
      return res.redirect('/admin/students?err=' + encodeURIComponent('Grade record not found.'));
    }
    gradeDoc.isPublished = !gradeDoc.isPublished;
    await gradeDoc.save();
    await recalculateAndUpdateStudentCgpa(gradeDoc.student);
    return res.redirect('/admin/students?msg=' + encodeURIComponent('Grade publication visibility updated.'));
  } catch (err) {
    return next(err);
  }
}

async function getFaculty(req, res, next) {
  try {
    const [facultyList, courses, timetableSlots] = await Promise.all([
      FacultyProfile.find({})
        .populate('user', 'email isActive')
        .populate('assignedCourses.course', 'code title')
        .sort({ employeeId: 1 })
        .lean(),
      Course.find({}).populate('faculty', 'fullName employeeId').sort({ semester: 1, code: 1 }).lean(),
      Timetable.find({})
        .populate('course', 'code title')
        .populate('faculty', 'fullName')
        .sort({ section: 1, dayOfWeek: 1, startTime: 1 })
        .lean()
    ]);

    return res.render('admin/faculty', {
      title: 'Faculty, Courses & Timetable',
      pageTitle: 'Faculty, Courses & Timetable Management',
      activeNav: 'faculty',
      user: req.session.user,
      facultyList,
      courses,
      timetableSlots,
      flashMessage: req.query.msg || null,
      errorMessage: req.query.err || null
    });
  } catch (err) {
    return next(err);
  }
}

async function postCreateFaculty(req, res, next) {
  try {
    const { email, password, employeeId, fullName, designation, department, assignedSections } = req.body;
    if (!email || !password || !employeeId || !fullName) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Email, password, employee ID, and full name are required.'));
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanEmpId = employeeId.trim().toUpperCase();

    if (await User.findOne({ email: cleanEmail })) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Email already exists.'));
    }
    if (await FacultyProfile.findOne({ employeeId: cleanEmpId })) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Employee ID already exists.'));
    }

    const newUser = await User.create({
      email: cleanEmail,
      password,
      role: 'faculty',
      isActive: true
    });

    const sections = (assignedSections || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    await FacultyProfile.create({
      user: newUser._id,
      employeeId: cleanEmpId,
      fullName: fullName.trim(),
      designation: normalizeOptionalString(designation),
      department: normalizeOptionalString(department),
      assignedSections: sections
    });

    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Faculty member created successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postUpdateFaculty(req, res, next) {
  try {
    const faculty = await FacultyProfile.findById(req.params.id);
    if (!faculty) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Faculty record not found.'));
    }

    const { employeeId, fullName, designation, department, assignedSections, email } = req.body;
    if (employeeId) faculty.employeeId = employeeId.trim().toUpperCase();
    if (fullName) faculty.fullName = fullName.trim();
    faculty.designation = normalizeOptionalString(designation);
    faculty.department = normalizeOptionalString(department);
    faculty.assignedSections = (assignedSections || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    await faculty.save();

    if (email && faculty.user) {
      await User.findByIdAndUpdate(faculty.user, { email: email.trim().toLowerCase() });
    }

    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Faculty record updated.'));
  } catch (err) {
    return next(err);
  }
}

async function postDeleteFaculty(req, res, next) {
  try {
    const faculty = await FacultyProfile.findById(req.params.id);
    if (!faculty) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Faculty record not found.'));
    }

    await Promise.all([
      Course.updateMany({ faculty: faculty._id }, { $set: { faculty: null } }),
      Timetable.updateMany({ faculty: faculty._id }, { $set: { faculty: null } }),
      User.findByIdAndDelete(faculty.user),
      FacultyProfile.findByIdAndDelete(faculty._id)
    ]);

    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Faculty record deleted.'));
  } catch (err) {
    return next(err);
  }
}

async function postCreateCourse(req, res, next) {
  try {
    const { code, title, credits, semester, department, section, facultyId, isPublished } = req.body;
    if (!code || !title || !credits || !semester) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Course code, title, credits, and semester are required.'));
    }

    const cleanCode = code.trim().toUpperCase();
    if (await Course.findOne({ code: cleanCode })) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Course code already exists.'));
    }

    let facultyName = null;
    if (facultyId) {
      const fac = await FacultyProfile.findById(facultyId).lean();
      if (fac) facultyName = fac.fullName;
    }

    const cleanSection = normalizeSection(section);

    const course = await Course.create({
      code: cleanCode,
      title: title.trim(),
      credits: Number(credits),
      semester: Number(semester),
      department: normalizeOptionalString(department),
      section: cleanSection,
      faculty: facultyId || null,
      facultyName,
      uploadedBy: req.session.user.id,
      isPublished: isPublished === 'on' || isPublished === 'true'
    });

    if (facultyId) {
      await FacultyProfile.findByIdAndUpdate(facultyId, {
        $push: {
          assignedCourses: {
            course: course._id,
            section: cleanSection || 'ALL'
          }
        }
      });
    }

    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Course created successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postToggleCoursePublish(req, res, next) {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Course not found.'));
    }
    course.isPublished = !course.isPublished;
    await course.save();
    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Course visibility updated.'));
  } catch (err) {
    return next(err);
  }
}

async function postDeleteCourse(req, res, next) {
  try {
    await Course.findByIdAndDelete(req.params.id);
    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Course deleted.'));
  } catch (err) {
    return next(err);
  }
}

async function postCreateTimetable(req, res, next) {
  try {
    const {
      section,
      semester,
      academicYear,
      blockInfo,
      slotPattern,
      dayOfWeek,
      startTime,
      endTime,
      courseId,
      courseTitle,
      room,
      facultyId,
      isPublished
    } = req.body;

    const cleanSection = normalizeSection(section);
    if (!cleanSection || !dayOfWeek || !startTime || (!courseId && !courseTitle)) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Section, day, start time, and course/title are required.'));
    }

    let resolvedTitle = normalizeOptionalString(courseTitle);
    let resolvedCode = null;
    if (courseId) {
      const course = await Course.findById(courseId).lean();
      if (course) {
        resolvedTitle = resolvedTitle || course.title;
        resolvedCode = course.code;
      }
    }

    let facultyName = null;
    if (facultyId) {
      const fac = await FacultyProfile.findById(facultyId).lean();
      if (fac) facultyName = fac.fullName;
    }

    await Timetable.create({
      section: cleanSection,
      semester: normalizeOptionalNumber(semester),
      academicYear: normalizeOptionalString(academicYear),
      blockInfo: normalizeOptionalString(blockInfo),
      slotPattern: normalizeOptionalString(slotPattern),
      dayOfWeek,
      startTime: startTime.trim(),
      endTime: normalizeOptionalString(endTime),
      course: courseId || null,
      courseCode: resolvedCode,
      courseTitle: resolvedTitle,
      room: normalizeOptionalString(room),
      faculty: facultyId || null,
      facultyName,
      uploadedBy: req.session.user.id,
      uploadedByName: 'Admin',
      isPublished: isPublished === 'on' || isPublished === 'true'
    });

    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Lecture schedule slot saved.'));
  } catch (err) {
    return next(err);
  }
}

async function postToggleTimetablePublish(req, res, next) {
  try {
    const slot = await Timetable.findById(req.params.id);
    if (!slot) {
      return res.redirect('/admin/faculty?err=' + encodeURIComponent('Schedule slot not found.'));
    }
    slot.isPublished = !slot.isPublished;
    await slot.save();
    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Schedule visibility updated.'));
  } catch (err) {
    return next(err);
  }
}

async function postDeleteTimetable(req, res, next) {
  try {
    await Timetable.findByIdAndDelete(req.params.id);
    return res.redirect('/admin/faculty?msg=' + encodeURIComponent('Schedule slot deleted.'));
  } catch (err) {
    return next(err);
  }
}

async function getReports(req, res, next) {
  try {
    const [shortages, certificates, students] = await Promise.all([
      computeAllStudentShortages(75),
      Certificate.find({})
        .populate('student', 'fullName rollNumber section')
        .sort({ status: 1, createdAt: -1 })
        .lean(),
      StudentProfile.find({}).sort({ rollNumber: 1 }).lean()
    ]);

    return res.render('admin/reports', {
      title: 'Reports & Certificate Approvals',
      pageTitle: 'Shortage Lists & Certificate Approvals',
      activeNav: 'reports',
      user: req.session.user,
      shortages,
      certificates,
      students,
      flashMessage: req.query.msg || null,
      errorMessage: req.query.err || null
    });
  } catch (err) {
    return next(err);
  }
}

async function postUploadCertificate(req, res, next) {
  try {
    const result = await createCertificateRecord(
      req.body,
      req.file,
      req.session.user.id,
      'Exam Cell Admin',
      true
    );
    if (!result.ok) {
      return res.redirect('/admin/reports?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/admin/reports?msg=' + encodeURIComponent('Official certificate uploaded and published to student.'));
  } catch (err) {
    return next(err);
  }
}

async function downloadCertificateAdmin(req, res, next) {
  try {
    const cert = await Certificate.findById(req.params.id).lean();
    if (!cert || !cert.filePath) {
      return res.status(404).render('error', {
        title: 'Not Available',
        statusCode: 404,
        message: 'Certificate file not found.',
        user: req.session.user
      });
    }
    const absolutePath = path.join(__dirname, '..', 'public', cert.filePath.replace(/^\//, ''));
    if (!fs.existsSync(absolutePath)) {
      return res.status(404).render('error', {
        title: 'Not Available',
        statusCode: 404,
        message: 'Uploaded file does not exist on disk.',
        user: req.session.user
      });
    }
    return res.download(absolutePath, cert.originalFileName || 'certificate.pdf');
  } catch (err) {
    return next(err);
  }
}

async function postApproveCertificate(req, res, next) {
  try {
    const cert = await Certificate.findById(req.params.id);
    if (!cert) {
      return res.redirect('/admin/reports?err=' + encodeURIComponent('Certificate not found.'));
    }
    cert.status = 'Approved';
    cert.isPublished = true;
    cert.approvedBy = req.session.user.id;
    await cert.save();
    return res.redirect('/admin/reports?msg=' + encodeURIComponent('Certificate approved and published.'));
  } catch (err) {
    return next(err);
  }
}

async function postRejectCertificate(req, res, next) {
  try {
    const cert = await Certificate.findById(req.params.id);
    if (!cert) {
      return res.redirect('/admin/reports?err=' + encodeURIComponent('Certificate not found.'));
    }
    cert.status = 'Rejected';
    cert.isPublished = false;
    await cert.save();
    return res.redirect('/admin/reports?msg=' + encodeURIComponent('Certificate rejected and hidden from student view.'));
  } catch (err) {
    return next(err);
  }
}

async function postDeleteCertificate(req, res, next) {
  try {
    const cert = await Certificate.findById(req.params.id);
    if (cert && cert.filePath) {
      const absPath = path.join(__dirname, '..', 'public', cert.filePath.replace(/^\//, ''));
      if (fs.existsSync(absPath)) {
        fs.unlinkSync(absPath);
      }
    }
    await Certificate.findByIdAndDelete(req.params.id);
    return res.redirect('/admin/reports?msg=' + encodeURIComponent('Certificate deleted.'));
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboard,
  getStudents,
  postCreateStudent,
  postUpdateStudent,
  postDeleteStudent,
  postUploadGrade,
  postToggleGradePublish,
  getFaculty,
  postCreateFaculty,
  postUpdateFaculty,
  postDeleteFaculty,
  postCreateCourse,
  postToggleCoursePublish,
  postDeleteCourse,
  postCreateTimetable,
  postToggleTimetablePublish,
  postDeleteTimetable,
  getReports,
  postUploadCertificate,
  downloadCertificateAdmin,
  postApproveCertificate,
  postRejectCertificate,
  postDeleteCertificate
};
