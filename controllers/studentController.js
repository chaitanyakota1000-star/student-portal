const path = require('path');
const fs = require('fs');
const StudentProfile = require('../models/StudentProfile');
const Course = require('../models/Course');
const Certificate = require('../models/Certificate');
const {
  computeStudentAttendanceSummary,
  computeStudentGradesSummary,
  getPublishedTimetableByDay,
  normalizeSection
} = require('../utils/academicHelpers');

async function loadStudentContext(req) {
  const profile = await StudentProfile.findOne({ user: req.session.user.id }).lean();
  if (!profile) {
    return {
      profile: null,
      attendance: {
        hasAttendance: false,
        overallPercentage: null,
        eligible: null,
        totalPresent: 0,
        totalAbsent: 0,
        totalClasses: 0,
        subjects: [],
        sessionLogs: [],
        chartData: null
      },
      gradesSummary: {
        hasGrades: false,
        grades: [],
        latestGrade: null,
        latestSgpa: null,
        cgpa: null,
        earnedCredits: null
      },
      certificates: [],
      timetable: { hasTimetable: false, days: [], slots: [], blockInfo: null, slotPattern: null }
    };
  }

  const [attendance, gradesSummary, certificates, timetable] = await Promise.all([
    computeStudentAttendanceSummary(profile._id),
    computeStudentGradesSummary(profile._id),
    Certificate.find({
      student: profile._id,
      status: 'Approved',
      isPublished: true,
      filePath: { $ne: null }
    })
      .sort({ createdAt: -1 })
      .lean(),
    getPublishedTimetableByDay(profile.section)
  ]);

  return {
    profile,
    attendance,
    gradesSummary,
    certificates,
    timetable
  };
}

async function getDashboard(req, res, next) {
  try {
    const ctx = await loadStudentContext(req);
    const certByType = {
      NPTEL: ctx.certificates.find((c) => c.type === 'NPTEL') || null,
      GRADE_CARD: ctx.certificates.find((c) => c.type === 'GRADE_CARD') || null,
      GATE: ctx.certificates.find((c) => c.type === 'GATE') || null
    };

    const publishedCredCount = [certByType.NPTEL, certByType.GRADE_CARD, certByType.GATE].filter(
      Boolean
    ).length;

    return res.render('student/dashboard', {
      title: 'Academic Dashboard',
      pageTitle: 'Academic Dashboard',
      activeNav: 'dashboard',
      user: req.session.user,
      ...ctx,
      certByType,
      publishedCredCount
    });
  } catch (err) {
    return next(err);
  }
}

async function getAttendance(req, res, next) {
  try {
    const ctx = await loadStudentContext(req);
    return res.render('student/attendance', {
      title: 'Attendance Breakdown',
      pageTitle: 'Attendance Breakdown',
      activeNav: 'attendance',
      user: req.session.user,
      ...ctx
    });
  } catch (err) {
    return next(err);
  }
}

async function getGrades(req, res, next) {
  try {
    const ctx = await loadStudentContext(req);
    const gradeCardCert = ctx.certificates.find((c) => c.type === 'GRADE_CARD') || null;
    return res.render('student/grades', {
      title: 'Semester Grades',
      pageTitle: 'Semester Grades',
      activeNav: 'grades',
      user: req.session.user,
      ...ctx,
      gradeCardCert
    });
  } catch (err) {
    return next(err);
  }
}

async function getTimetable(req, res, next) {
  try {
    const ctx = await loadStudentContext(req);
    return res.render('student/timetable', {
      title: 'Class Schedule',
      pageTitle: 'Class & Lab Schedule',
      activeNav: 'timetable',
      user: req.session.user,
      ...ctx
    });
  } catch (err) {
    return next(err);
  }
}

async function getCourses(req, res, next) {
  try {
    const ctx = await loadStudentContext(req);
    let courses = [];

    if (ctx.profile) {
      const normSection = normalizeSection(ctx.profile.section);
      const filter = { isPublished: true };
      const sectionChoices = normSection ? [normSection, null, '', 'ALL'] : [null, '', 'ALL'];

      if (ctx.profile.semester && normSection) {
        filter.semester = ctx.profile.semester;
        filter.section = { $in: sectionChoices };
        courses = await Course.find(filter)
          .populate('faculty', 'fullName designation department')
          .sort({ semester: -1, code: 1 })
          .lean();
      } else if (normSection) {
        filter.section = { $in: [normSection, 'ALL'] };
        courses = await Course.find(filter)
          .populate('faculty', 'fullName designation department')
          .sort({ semester: -1, code: 1 })
          .lean();
      } else if (ctx.profile.semester) {
        filter.semester = ctx.profile.semester;
        filter.section = { $in: [null, '', 'ALL'] };
        courses = await Course.find(filter)
          .populate('faculty', 'fullName designation department')
          .sort({ semester: -1, code: 1 })
          .lean();
      }
    }

    return res.render('student/courses', {
      title: 'Enrolled Courses',
      pageTitle: 'University Courses',
      activeNav: 'courses',
      user: req.session.user,
      ...ctx,
      courses
    });
  } catch (err) {
    return next(err);
  }
}

async function getCertificates(req, res, next) {
  try {
    const ctx = await loadStudentContext(req);
    return res.render('student/certificates', {
      title: 'Certificates & Scorecards',
      pageTitle: 'Academic Certificates & Milestones',
      activeNav: 'certificates',
      user: req.session.user,
      ...ctx
    });
  } catch (err) {
    return next(err);
  }
}

async function downloadCertificate(req, res, next) {
  try {
    const profile = await StudentProfile.findOne({ user: req.session.user.id }).lean();
    if (!profile) {
      return res.status(403).render('error', {
        title: '403 Forbidden',
        statusCode: 403,
        message: 'Student profile not available.',
        user: req.session.user
      });
    }

    const cert = await Certificate.findOne({
      _id: req.params.id,
      student: profile._id,
      status: 'Approved',
      isPublished: true,
      filePath: { $ne: null }
    }).lean();

    if (!cert) {
      return res.status(404).render('error', {
        title: 'Not Available',
        statusCode: 404,
        message: 'Certificate is not available or has not been published by faculty/admin.',
        user: req.session.user
      });
    }

    const absolutePath = path.join(__dirname, '..', 'public', cert.filePath.replace(/^\//, ''));
    if (!fs.existsSync(absolutePath)) {
      return res.status(404).render('error', {
        title: 'File Not Available',
        statusCode: 404,
        message: 'Uploaded certificate file could not be found.',
        user: req.session.user
      });
    }

    const safeName = cert.originalFileName || `${cert.type.toLowerCase()}-${profile.rollNumber}.pdf`;
    return res.download(absolutePath, safeName);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboard,
  getAttendance,
  getGrades,
  getTimetable,
  getCourses,
  getCertificates,
  downloadCertificate
};
