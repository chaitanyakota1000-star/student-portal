const StudentProfile = require('../models/StudentProfile');
const FacultyProfile = require('../models/FacultyProfile');
const Course = require('../models/Course');
const Attendance = require('../models/Attendance');
const Grade = require('../models/Grade');
const Timetable = require('../models/Timetable');
const Certificate = require('../models/Certificate');
const {
  normalizeOptionalString,
  normalizeOptionalNumber,
  normalizeSection,
  parseTimeToMinutes,
  formatDateInput,
  createStudentRecord,
  updateStudentRecord,
  deleteStudentRecord,
  upsertSemesterSubjectGrade,
  createCertificateRecord
} = require('../utils/academicHelpers');

async function loadFacultyContext(req) {
  const faculty = await FacultyProfile.findOne({ user: req.session.user.id })
    .populate('assignedCourses.course')
    .lean();

  let assignedCourses = [];
  let assignedSections = [];

  if (faculty) {
    const courseQuery = { $or: [{ faculty: faculty._id }] };
    const mappedIds = (faculty.assignedCourses || [])
      .map((ac) => ac.course && ac.course._id)
      .filter(Boolean);
    if (mappedIds.length > 0) {
      courseQuery.$or.push({ _id: { $in: mappedIds } });
    }
    assignedCourses = await Course.find(courseQuery).sort({ semester: 1, code: 1 }).lean();

    const sectionSet = new Set(faculty.assignedSections || []);
    for (const ac of faculty.assignedCourses || []) {
      if (ac.section) sectionSet.add(ac.section.toUpperCase());
    }
    for (const c of assignedCourses) {
      if (c.section && c.section !== 'ALL') sectionSet.add(c.section.toUpperCase());
    }
    assignedSections = Array.from(sectionSet).sort();
  }

  return { faculty, assignedCourses, assignedSections };
}

function getTodayDayName() {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[new Date().getDay()];
}

async function getDashboard(req, res, next) {
  try {
    const { faculty, assignedCourses, assignedSections } = await loadFacultyContext(req);
    const todayName = getTodayDayName();

    const timetableFilter = { dayOfWeek: todayName };
    if (faculty && assignedSections.length > 0) {
      timetableFilter.$or = [{ faculty: faculty._id }, { section: { $in: assignedSections } }];
    } else if (faculty) {
      timetableFilter.faculty = faculty._id;
    }

    const todayLectures =
      todayName === 'Sunday'
        ? []
        : await Timetable.find(timetableFilter)
            .populate('course', 'code title')
            .lean();
    todayLectures.sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const todayMarkedLogs = await Attendance.find({
      markedBy: req.session.user.id,
      date: { $gte: todayStart, $lte: todayEnd }
    }).lean();

    const markedKeys = new Set(
      todayMarkedLogs.map(
        (l) => `${l.course.toString()}::${l.section.toUpperCase()}::${l.sessionSlot}`
      )
    );

    const lecturesWithStatus = todayLectures.map((lec) => {
      const key = `${lec.course ? lec.course._id.toString() : 'none'}::${lec.section.toUpperCase()}::${lec.startTime}`;
      return { ...lec, attendanceMarked: markedKeys.has(key) };
    });

    const studentFilter = assignedSections.length > 0 ? { section: { $in: assignedSections } } : {};
    const studentCount = await StudentProfile.countDocuments(studentFilter);
    const recentAttendance = await Attendance.find({ markedBy: req.session.user.id })
      .populate('course', 'code title')
      .sort({ date: -1, createdAt: -1 })
      .limit(5)
      .lean();

    return res.render('faculty/dashboard', {
      title: 'Faculty Dashboard',
      pageTitle: 'Faculty Dashboard',
      activeNav: 'dashboard',
      user: req.session.user,
      faculty,
      assignedCourses,
      assignedSections,
      todayName,
      todayLectures: lecturesWithStatus,
      studentCount,
      recentAttendance
    });
  } catch (err) {
    return next(err);
  }
}

async function getAttendance(req, res, next) {
  try {
    const { faculty, assignedCourses, assignedSections } = await loadFacultyContext(req);
    const allCourses = assignedCourses.length > 0 ? assignedCourses : await Course.find({}).sort({ code: 1 }).lean();

    const selectedCourseId = req.query.courseId || (allCourses[0] ? allCourses[0]._id.toString() : '');
    const selectedCourse = allCourses.find((c) => c._id.toString() === selectedCourseId) || null;
    const rawSection =
      req.query.section ||
      (selectedCourse && selectedCourse.section && selectedCourse.section !== 'ALL'
        ? selectedCourse.section
        : assignedSections[0] || '');
    const selectedSection = normalizeSection(rawSection) || '';
    const selectedDate = req.query.date || formatDateInput(new Date());
    const selectedSlot = (req.query.sessionSlot || '09:00 AM').trim();

    let roster = [];
    let existingLog = null;
    const statusByStudent = {};

    if (selectedCourseId && selectedSection) {
      roster = await StudentProfile.find({ section: selectedSection }).sort({ rollNumber: 1 }).lean();

      const targetDate = new Date(selectedDate);
      if (!Number.isNaN(targetDate.getTime())) {
        const dayStart = new Date(targetDate);
        dayStart.setUTCHours(0, 0, 0, 0);
        const dayEnd = new Date(targetDate);
        dayEnd.setUTCHours(23, 59, 59, 999);

        existingLog = await Attendance.findOne({
          course: selectedCourseId,
          section: selectedSection,
          date: { $gte: dayStart, $lte: dayEnd },
          sessionSlot: selectedSlot
        }).lean();

        if (existingLog && existingLog.records) {
          for (const r of existingLog.records) {
            statusByStudent[r.student.toString()] = r.status;
          }
        }
      }
    }

    const recentLogs = await Attendance.find({ markedBy: req.session.user.id })
      .populate('course', 'code title')
      .sort({ date: -1, createdAt: -1 })
      .limit(15)
      .lean();

    return res.render('faculty/attendance', {
      title: 'Mark Attendance',
      pageTitle: 'Class Attendance Management',
      activeNav: 'attendance',
      user: req.session.user,
      faculty,
      courses: allCourses,
      assignedSections,
      selectedCourseId,
      selectedSection,
      selectedDate,
      selectedSlot,
      roster,
      existingLog,
      statusByStudent,
      recentLogs,
      flashMessage: req.query.msg || null,
      errorMessage: req.query.err || null
    });
  } catch (err) {
    return next(err);
  }
}

async function postAttendance(req, res, next) {
  try {
    const { courseId, section, date, sessionSlot, isPublished } = req.body;
    const normalizedSection = normalizeSection(section) || '';
    const slot = (sessionSlot || '').trim();

    if (!courseId || !normalizedSection || !date || !slot) {
      return res.redirect('/faculty/attendance?err=' + encodeURIComponent('Course, section, date, and session slot are required.'));
    }

    const targetDate = new Date(date);
    targetDate.setUTCHours(0, 0, 0, 0);

    const students = await StudentProfile.find({ section: normalizedSection }).lean();
    const records = students.map((st) => {
      const rawStatus = req.body[`status_${st._id.toString()}`] || 'Present';
      const validStatus = ['Present', 'Absent', 'Late'].includes(rawStatus) ? rawStatus : 'Present';
      return { student: st._id, status: validStatus };
    });

    const faculty = await FacultyProfile.findOne({ user: req.session.user.id }).lean();
    const markedByName = faculty ? faculty.fullName : req.session.user.fullName;

    await Attendance.findOneAndUpdate(
      { course: courseId, section: normalizedSection, date: targetDate, sessionSlot: slot },
      {
        $set: {
          markedBy: req.session.user.id,
          markedByName,
          isPublished: isPublished === 'on' || isPublished === 'true',
          records
        }
      },
      { upsert: true, new: true, runValidators: true }
    );

    const redirectUrl = `/faculty/attendance?courseId=${encodeURIComponent(courseId)}&section=${encodeURIComponent(normalizedSection)}&date=${encodeURIComponent(date)}&sessionSlot=${encodeURIComponent(slot)}&msg=${encodeURIComponent('Attendance saved successfully.')}`;
    return res.redirect(redirectUrl);
  } catch (err) {
    return next(err);
  }
}

async function toggleAttendancePublish(req, res, next) {
  try {
    const log = await Attendance.findOne({ _id: req.params.id, markedBy: req.session.user.id });
    if (!log) {
      return res.redirect('/faculty/attendance?err=' + encodeURIComponent('Attendance record not found.'));
    }
    log.isPublished = !log.isPublished;
    await log.save();
    return res.redirect('/faculty/attendance?msg=' + encodeURIComponent('Attendance visibility updated.'));
  } catch (err) {
    return next(err);
  }
}

async function getStudents(req, res, next) {
  try {
    const { faculty, assignedCourses, assignedSections } = await loadFacultyContext(req);
    const selectedSection = normalizeSection(req.query.section) || '';

    const filter = {};
    if (selectedSection) {
      filter.section = selectedSection;
    } else if (assignedSections.length > 0) {
      filter.section = { $in: assignedSections };
    }

    const students = await StudentProfile.find(filter).populate('user', 'email isActive').sort({ rollNumber: 1 }).lean();
    const studentIds = students.map((s) => s._id);
    const [grades, certificates, allCourses] = await Promise.all([
      Grade.find({ student: { $in: studentIds } }).sort({ semester: -1 }).lean(),
      Certificate.find({ student: { $in: studentIds } }).sort({ createdAt: -1 }).lean(),
      assignedCourses.length > 0 ? Promise.resolve(assignedCourses) : Course.find({}).sort({ code: 1 }).lean()
    ]);

    return res.render('faculty/students', {
      title: 'Section Student Roster',
      pageTitle: 'Section Student Roster & Academic Uploads',
      activeNav: 'students',
      user: req.session.user,
      faculty,
      assignedSections,
      selectedSection,
      students,
      grades,
      certificates,
      courses: allCourses,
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
      return res.redirect('/faculty/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/faculty/students?msg=' + encodeURIComponent('Student record created successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postUpdateStudent(req, res, next) {
  try {
    const result = await updateStudentRecord(req.params.id, req.body, req.session.user.id);
    if (!result.ok) {
      return res.redirect('/faculty/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/faculty/students?msg=' + encodeURIComponent('Student record updated successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postDeleteStudent(req, res, next) {
  try {
    const result = await deleteStudentRecord(req.params.id);
    if (!result.ok) {
      return res.redirect('/faculty/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/faculty/students?msg=' + encodeURIComponent('Student record deleted successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function postUploadGrade(req, res, next) {
  try {
    const faculty = await FacultyProfile.findOne({ user: req.session.user.id }).lean();
    const verifierName = faculty ? faculty.fullName : req.session.user.fullName;
    const result = await upsertSemesterSubjectGrade(req.body, req.session.user.id, verifierName);
    if (!result.ok) {
      return res.redirect('/faculty/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/faculty/students?msg=' + encodeURIComponent('Subject grade uploaded and published.'));
  } catch (err) {
    return next(err);
  }
}

async function postUploadCertificate(req, res, next) {
  try {
    const faculty = await FacultyProfile.findOne({ user: req.session.user.id }).lean();
    const uploaderName = faculty ? faculty.fullName : req.session.user.fullName;
    const result = await createCertificateRecord(req.body, req.file, req.session.user.id, uploaderName, false);
    if (!result.ok) {
      return res.redirect('/faculty/students?err=' + encodeURIComponent(result.error));
    }
    return res.redirect('/faculty/students?msg=' + encodeURIComponent('Certificate PDF uploaded successfully.'));
  } catch (err) {
    return next(err);
  }
}

async function getCourses(req, res, next) {
  try {
    const { faculty, assignedCourses, assignedSections } = await loadFacultyContext(req);
    const timetableFilter = {};
    if (faculty && assignedSections.length > 0) {
      timetableFilter.$or = [{ faculty: faculty._id }, { section: { $in: assignedSections } }];
    } else if (faculty) {
      timetableFilter.faculty = faculty._id;
    }

    const timetableSlots = await Timetable.find(timetableFilter)
      .populate('course', 'code title')
      .sort({ section: 1, dayOfWeek: 1, startTime: 1 })
      .lean();

    return res.render('faculty/courses', {
      title: 'Assigned Courses & Timetable',
      pageTitle: 'Assigned Courses & Class Schedule Publishing',
      activeNav: 'courses',
      user: req.session.user,
      faculty,
      assignedCourses,
      assignedSections,
      timetableSlots,
      flashMessage: req.query.msg || null,
      errorMessage: req.query.err || null
    });
  } catch (err) {
    return next(err);
  }
}

async function postTimetableSlot(req, res, next) {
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
      isPublished
    } = req.body;

    const cleanSection = normalizeSection(section);
    if (!cleanSection || !dayOfWeek || !startTime || (!courseId && !courseTitle)) {
      return res.redirect('/faculty/courses?err=' + encodeURIComponent('Section, day, start time, and course/title are required.'));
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

    const faculty = await FacultyProfile.findOne({ user: req.session.user.id }).lean();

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
      faculty: faculty ? faculty._id : null,
      facultyName: faculty ? faculty.fullName : req.session.user.fullName,
      uploadedBy: req.session.user.id,
      uploadedByName: faculty ? faculty.fullName : req.session.user.fullName,
      isPublished: isPublished === 'on' || isPublished === 'true'
    });

    return res.redirect('/faculty/courses?msg=' + encodeURIComponent('Timetable slot saved.'));
  } catch (err) {
    return next(err);
  }
}

async function toggleTimetablePublish(req, res, next) {
  try {
    const slot = await Timetable.findById(req.params.id);
    if (!slot) {
      return res.redirect('/faculty/courses?err=' + encodeURIComponent('Timetable slot not found.'));
    }
    slot.isPublished = !slot.isPublished;
    await slot.save();
    return res.redirect('/faculty/courses?msg=' + encodeURIComponent('Timetable publication status updated.'));
  } catch (err) {
    return next(err);
  }
}

async function deleteTimetableSlot(req, res, next) {
  try {
    await Timetable.findByIdAndDelete(req.params.id);
    return res.redirect('/faculty/courses?msg=' + encodeURIComponent('Timetable slot deleted.'));
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboard,
  getAttendance,
  postAttendance,
  toggleAttendancePublish,
  getStudents,
  postCreateStudent,
  postUpdateStudent,
  postDeleteStudent,
  postUploadGrade,
  postUploadCertificate,
  getCourses,
  postTimetableSlot,
  toggleTimetablePublish,
  deleteTimetableSlot
};
