const path = require('path');
const fs = require('fs');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const FacultyProfile = require('../models/FacultyProfile');
const Course = require('../models/Course');
const Attendance = require('../models/Attendance');
const Grade = require('../models/Grade');
const Timetable = require('../models/Timetable');
const Certificate = require('../models/Certificate');

function normalizeOptionalString(val) {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSection(val) {
  const clean = normalizeOptionalString(val);
  return clean ? clean.toUpperCase().replace(/\s+/g, '-') : null;
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + mins;
}

function normalizeOptionalNumber(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function formatDateInput(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

async function computeStudentAttendanceSummary(studentId) {
  const logs = await Attendance.find({
    isPublished: true,
    'records.student': studentId
  })
    .populate('course', 'code title credits facultyName')
    .sort({ date: -1, sessionSlot: 1 })
    .lean();

  if (!logs.length) {
    return {
      hasAttendance: false,
      overallPercentage: null,
      eligible: null,
      totalPresent: 0,
      totalAbsent: 0,
      totalClasses: 0,
      subjects: [],
      sessionLogs: [],
      chartData: null
    };
  }

  const courseMap = new Map();
  const sessionLogs = [];
  let totalPresent = 0;
  let totalAbsent = 0;
  let totalClasses = 0;

  for (const log of logs) {
    const record = (log.records || []).find(
      (r) => r.student && r.student.toString() === studentId.toString()
    );
    if (!record) continue;

    const isPresent = record.status === 'Present' || record.status === 'Late';
    totalClasses += 1;
    if (isPresent) totalPresent += 1;
    else totalAbsent += 1;

    const courseObj = log.course || {};
    const courseId = courseObj._id ? courseObj._id.toString() : 'unknown';

    if (!courseMap.has(courseId)) {
      courseMap.set(courseId, {
        courseId,
        code: courseObj.code || 'N/A',
        title: courseObj.title || 'Course',
        facultyName: log.markedByName || courseObj.facultyName || 'Faculty',
        present: 0,
        absent: 0,
        total: 0,
        percentage: 0,
        isSafe: true
      });
    }

    const entry = courseMap.get(courseId);
    entry.total += 1;
    if (isPresent) entry.present += 1;
    else entry.absent += 1;

    sessionLogs.push({
      date: log.date,
      sessionSlot: log.sessionSlot,
      courseCode: courseObj.code || 'N/A',
      courseTitle: courseObj.title || 'Course',
      markedByName: log.markedByName || 'Faculty',
      status: record.status
    });
  }

  if (totalClasses === 0) {
    return {
      hasAttendance: false,
      overallPercentage: null,
      eligible: null,
      totalPresent: 0,
      totalAbsent: 0,
      totalClasses: 0,
      subjects: [],
      sessionLogs: [],
      chartData: null
    };
  }

  const subjects = Array.from(courseMap.values()).map((s) => {
    const pct = Number(((s.present / s.total) * 100).toFixed(1));
    return {
      ...s,
      percentage: pct,
      absentPercentage: Number(((s.absent / s.total) * 100).toFixed(1)),
      isSafe: pct >= 75
    };
  });

  const overallPercentage = Number(((totalPresent / totalClasses) * 100).toFixed(1));
  const overallAbsentPct = Number(((totalAbsent / totalClasses) * 100).toFixed(1));

  const chartData = {
    overall: {
      key: 'overall',
      label: 'Overall Present',
      courseName: 'Overall (All)',
      present: totalPresent,
      absent: totalAbsent,
      total: totalClasses,
      percentage: overallPercentage,
      absentPercentage: overallAbsentPct,
      isSafe: overallPercentage >= 75
    },
    subjects: subjects.reduce((acc, s) => {
      acc[s.courseId] = {
        key: s.courseId,
        label: s.title,
        courseName: s.title,
        present: s.present,
        absent: s.absent,
        total: s.total,
        percentage: s.percentage,
        absentPercentage: s.absentPercentage,
        isSafe: s.isSafe
      };
      return acc;
    }, {})
  };

  return {
    hasAttendance: true,
    overallPercentage,
    eligible: overallPercentage >= 75,
    totalPresent,
    totalAbsent,
    totalClasses,
    subjects,
    sessionLogs,
    chartData
  };
}

async function computeStudentGradesSummary(studentId) {
  const grades = await Grade.find({
    student: studentId,
    isPublished: true
  })
    .sort({ semester: -1 })
    .lean();

  if (!grades.length) {
    return {
      hasGrades: false,
      grades: [],
      latestGrade: null,
      latestSgpa: null,
      cgpa: null,
      earnedCredits: null
    };
  }

  let totalCreditsAll = 0;
  let totalWeightedPointsAll = 0;

  const normalizedGrades = grades.map((g) => {
    const subjects = g.subjects || [];
    let semCredits = 0;
    let semWeightedPoints = 0;

    for (const sub of subjects) {
      const c = Number(sub.credits || 0);
      const p = Number(sub.gradePoints || 0);
      semCredits += c;
      semWeightedPoints += c * p;
    }

    const computedSgpa =
      g.sgpa != null
        ? Number(g.sgpa)
        : semCredits > 0
          ? Number((semWeightedPoints / semCredits).toFixed(2))
          : null;

    const credits =
      g.earnedCredits && g.earnedCredits > 0 ? Number(g.earnedCredits) : semCredits;

    if (credits > 0 && computedSgpa != null) {
      totalCreditsAll += credits;
      totalWeightedPointsAll += credits * computedSgpa;
    }

    return {
      ...g,
      earnedCredits: credits,
      sgpa: computedSgpa
    };
  });

  const latestGrade = normalizedGrades[0];
  const computedCgpa =
    totalCreditsAll > 0
      ? Number((totalWeightedPointsAll / totalCreditsAll).toFixed(2))
      : latestGrade.cgpa != null
        ? Number(latestGrade.cgpa)
        : null;

  return {
    hasGrades: true,
    grades: normalizedGrades,
    latestGrade,
    latestSgpa: latestGrade.sgpa,
    cgpa: computedCgpa,
    earnedCredits: totalCreditsAll > 0 ? totalCreditsAll : null
  };
}

async function recalculateAndUpdateStudentCgpa(studentId) {
  const published = await Grade.find({ student: studentId, isPublished: true }).sort({
    semester: 1
  });
  let totalCredits = 0;
  let totalWeighted = 0;

  for (const g of published) {
    const subs = g.subjects || [];
    let semCredits = 0;
    let semWeighted = 0;
    for (const s of subs) {
      semCredits += Number(s.credits || 0);
      semWeighted += Number(s.credits || 0) * Number(s.gradePoints || 0);
    }
    if (semCredits > 0) {
      g.earnedCredits = semCredits;
      g.sgpa = Number((semWeighted / semCredits).toFixed(2));
    }
    const c = Number(g.earnedCredits || 0);
    if (c > 0 && g.sgpa != null) {
      totalCredits += c;
      totalWeighted += c * Number(g.sgpa);
    }
  }

  const cgpa = totalCredits > 0 ? Number((totalWeighted / totalCredits).toFixed(2)) : null;
  for (const g of published) {
    g.cgpa = cgpa;
    await g.save();
  }
}

async function getPublishedTimetableByDay(section) {
  const normSec = normalizeSection(section);
  if (!normSec) {
    return { hasTimetable: false, days: [], slots: [], blockInfo: null, slotPattern: null };
  }

  const slots = await Timetable.find({
    section: normSec,
    isPublished: true
  })
    .populate('course', 'code title')
    .populate('faculty', 'fullName')
    .lean();

  if (!slots.length) {
    return { hasTimetable: false, days: [], slots: [], blockInfo: null, slotPattern: null };
  }

  const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const grouped = new Map();
  for (const day of dayOrder) {
    grouped.set(day, []);
  }

  let blockInfo = null;
  let slotPattern = null;

  for (const slot of slots) {
    if (!blockInfo && slot.blockInfo) blockInfo = slot.blockInfo;
    if (!slotPattern && slot.slotPattern) slotPattern = slot.slotPattern;
    if (grouped.has(slot.dayOfWeek)) {
      grouped.get(slot.dayOfWeek).push(slot);
    }
  }

  const days = [];
  for (const day of dayOrder) {
    const daySlots = grouped.get(day);
    if (daySlots.length > 0 || day !== 'Saturday') {
      daySlots.sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
      days.push({ day, slots: daySlots });
    }
  }

  return {
    hasTimetable: true,
    days,
    slots,
    blockInfo,
    slotPattern
  };
}

async function computeAllStudentShortages(threshold = 75) {
  const students = await StudentProfile.find({}).sort({ rollNumber: 1 }).lean();
  const shortages = [];

  for (const st of students) {
    const summary = await computeStudentAttendanceSummary(st._id);
    if (!summary.hasAttendance) continue;

    const belowSubjects = summary.subjects.filter((s) => s.percentage < threshold);
    if (summary.overallPercentage < threshold || belowSubjects.length > 0) {
      shortages.push({
        student: st,
        overallPercentage: summary.overallPercentage,
        totalPresent: summary.totalPresent,
        totalClasses: summary.totalClasses,
        belowSubjects
      });
    }
  }

  return shortages;
}

async function createStudentRecord(body, actorUserId) {
  const {
    email,
    password,
    rollNumber,
    fullName,
    program,
    department,
    year,
    semester,
    section,
    bloodGroup,
    hostel,
    academicYear,
    totalRequiredCredits
  } = body;

  if (!email || !password || !rollNumber || !fullName) {
    return { ok: false, error: 'Email, password, roll number, and full name are required.' };
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanRoll = rollNumber.trim().toUpperCase();

  if (await User.findOne({ email: cleanEmail })) {
    return { ok: false, error: 'A user with this email already exists.' };
  }
  if (await StudentProfile.findOne({ rollNumber: cleanRoll })) {
    return { ok: false, error: 'A student with this roll number already exists.' };
  }

  const newUser = await User.create({
    email: cleanEmail,
    password,
    role: 'student',
    isActive: true
  });

  const cleanSec = normalizeSection(section);
  await StudentProfile.create({
    user: newUser._id,
    rollNumber: cleanRoll,
    fullName: fullName.trim(),
    program: normalizeOptionalString(program),
    department: normalizeOptionalString(department),
    year: normalizeOptionalString(year),
    semester: normalizeOptionalNumber(semester),
    section: cleanSec,
    bloodGroup: normalizeOptionalString(bloodGroup),
    hostel: normalizeOptionalString(hostel),
    academicYear: normalizeOptionalString(academicYear),
    totalRequiredCredits: normalizeOptionalNumber(totalRequiredCredits),
    uploadedBy: actorUserId,
    isPublished: true
  });

  return { ok: true };
}

async function updateStudentRecord(studentId, body, actorUserId) {
  const student = await StudentProfile.findById(studentId);
  if (!student) {
    return { ok: false, error: 'Student record not found.' };
  }

  const {
    rollNumber,
    fullName,
    program,
    department,
    year,
    semester,
    section,
    bloodGroup,
    hostel,
    academicYear,
    totalRequiredCredits,
    email,
    isActive
  } = body;

  if (rollNumber) student.rollNumber = rollNumber.trim().toUpperCase();
  if (fullName) student.fullName = fullName.trim();
  student.program = normalizeOptionalString(program);
  student.department = normalizeOptionalString(department);
  student.year = normalizeOptionalString(year);
  student.semester = normalizeOptionalNumber(semester);
  student.section = normalizeSection(section);
  student.bloodGroup = normalizeOptionalString(bloodGroup);
  student.hostel = normalizeOptionalString(hostel);
  student.academicYear = normalizeOptionalString(academicYear);
  student.totalRequiredCredits = normalizeOptionalNumber(totalRequiredCredits);
  student.uploadedBy = actorUserId;
  await student.save();

  if (student.user) {
    const userUpdate = {};
    if (email) userUpdate.email = email.trim().toLowerCase();
    if (isActive !== undefined) userUpdate.isActive = isActive === 'on' || isActive === 'true';
    if (Object.keys(userUpdate).length > 0) {
      await User.findByIdAndUpdate(student.user, userUpdate);
    }
  }

  return { ok: true };
}

async function deleteStudentRecord(studentId) {
  const student = await StudentProfile.findById(studentId);
  if (!student) {
    return { ok: false, error: 'Student record not found.' };
  }

  const certs = await Certificate.find({ student: student._id }).lean();
  for (const c of certs) {
    if (c.filePath) {
      const absPath = path.join(__dirname, '..', 'public', c.filePath.replace(/^\//, ''));
      if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
    }
  }

  await Promise.all([
    Grade.deleteMany({ student: student._id }),
    Certificate.deleteMany({ student: student._id }),
    Attendance.updateMany(
      { 'records.student': student._id },
      { $pull: { records: { student: student._id } } }
    ),
    User.findByIdAndDelete(student.user),
    StudentProfile.findByIdAndDelete(student._id)
  ]);

  return { ok: true };
}

async function upsertSemesterSubjectGrade(body, actorUserId, verifierName) {
  const {
    studentId,
    semester,
    academicYear,
    courseCode,
    courseTitle,
    credits,
    gradeLetter,
    gradePoints,
    isPublished
  } = body;

  if (
    !studentId ||
    !semester ||
    !courseCode ||
    !courseTitle ||
    !credits ||
    !gradeLetter ||
    gradePoints === undefined ||
    gradePoints === ''
  ) {
    return { ok: false, error: 'All grade fields are required.' };
  }

  const semNum = Number(semester);
  const publishFlag = isPublished === 'on' || isPublished === 'true';

  let gradeDoc = await Grade.findOne({ student: studentId, semester: semNum });
  if (!gradeDoc) {
    gradeDoc = new Grade({
      student: studentId,
      semester: semNum,
      academicYear: normalizeOptionalString(academicYear),
      subjects: [],
      uploadedBy: actorUserId,
      uploadedByName: verifierName,
      isPublished: publishFlag
    });
  } else {
    if (academicYear) gradeDoc.academicYear = normalizeOptionalString(academicYear);
    gradeDoc.uploadedBy = actorUserId;
    gradeDoc.uploadedByName = verifierName;
    gradeDoc.isPublished = publishFlag;
  }

  const cleanCode = courseCode.trim().toUpperCase();
  const existingIndex = gradeDoc.subjects.findIndex((s) => s.courseCode === cleanCode);
  const subjectPayload = {
    courseCode: cleanCode,
    courseTitle: courseTitle.trim(),
    credits: Number(credits),
    gradeLetter: gradeLetter.trim().toUpperCase(),
    gradePoints: Number(gradePoints),
    verifiedBy: verifierName
  };

  if (existingIndex >= 0) {
    gradeDoc.subjects[existingIndex] = subjectPayload;
  } else {
    gradeDoc.subjects.push(subjectPayload);
  }

  let semCredits = 0;
  let semWeighted = 0;
  for (const s of gradeDoc.subjects) {
    semCredits += Number(s.credits || 0);
    semWeighted += Number(s.credits || 0) * Number(s.gradePoints || 0);
  }
  gradeDoc.earnedCredits = semCredits;
  gradeDoc.sgpa = semCredits > 0 ? Number((semWeighted / semCredits).toFixed(2)) : null;

  await gradeDoc.save();
  await recalculateAndUpdateStudentCgpa(studentId);
  return { ok: true };
}

async function createCertificateRecord(body, file, actorUserId, uploaderName, forceApprove) {
  const {
    studentId,
    type,
    title,
    subtitle,
    credentialId,
    issuingAuthority,
    issueDate,
    semester,
    sgpa,
    totalCredits,
    nptelScore,
    nptelTier,
    gateScore,
    gateRank,
    gateYear,
    gatePaper,
    publishImmediately
  } = body;

  if (!studentId || !type || !title || !file) {
    return { ok: false, error: 'Student, certificate type, title, and PDF file are required.' };
  }

  const isApproved = forceApprove || publishImmediately === 'on' || publishImmediately === 'true';

  await Certificate.create({
    student: studentId,
    type,
    title: title.trim(),
    subtitle: normalizeOptionalString(subtitle),
    credentialId: normalizeOptionalString(credentialId),
    issuingAuthority: normalizeOptionalString(issuingAuthority),
    issueDate: normalizeOptionalString(issueDate),
    semester: normalizeOptionalNumber(semester),
    sgpa: normalizeOptionalNumber(sgpa),
    totalCredits: normalizeOptionalNumber(totalCredits),
    nptelScore: normalizeOptionalNumber(nptelScore),
    nptelTier: normalizeOptionalString(nptelTier),
    gateScore: normalizeOptionalNumber(gateScore),
    gateRank: normalizeOptionalNumber(gateRank),
    gateYear: normalizeOptionalNumber(gateYear),
    gatePaper: normalizeOptionalString(gatePaper),
    filePath: `/uploads/certificates/${file.filename}`,
    originalFileName: file.originalname,
    status: isApproved ? 'Approved' : 'Pending',
    isPublished: isApproved,
    uploadedBy: actorUserId,
    uploadedByName: uploaderName,
    approvedBy: isApproved ? actorUserId : null
  });

  return { ok: true };
}

module.exports = {
  normalizeOptionalString,
  normalizeOptionalNumber,
  normalizeSection,
  parseTimeToMinutes,
  formatDateInput,
  computeStudentAttendanceSummary,
  computeStudentGradesSummary,
  recalculateAndUpdateStudentCgpa,
  getPublishedTimetableByDay,
  computeAllStudentShortages,
  createStudentRecord,
  updateStudentRecord,
  deleteStudentRecord,
  upsertSemesterSubjectGrade,
  createCertificateRecord
};
