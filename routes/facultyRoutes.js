const express = require('express');
const { isAuthenticated, requireRole } = require('../middleware/authMiddleware');
const { uploadCertificate } = require('../middleware/uploadMiddleware');
const facultyController = require('../controllers/facultyController');

const router = express.Router();

router.use(isAuthenticated, requireRole('faculty'));

router.get('/dashboard', facultyController.getDashboard);
router.get('/attendance', facultyController.getAttendance);
router.post('/attendance', facultyController.postAttendance);
router.post('/attendance/:id/toggle', facultyController.toggleAttendancePublish);

router.get('/students', facultyController.getStudents);
router.post('/students', facultyController.postCreateStudent);
router.post('/students/:id/update', facultyController.postUpdateStudent);
router.post('/students/:id/delete', facultyController.postDeleteStudent);
router.post('/grades', facultyController.postUploadGrade);
router.post(
  '/certificates',
  uploadCertificate.single('certificateFile'),
  facultyController.postUploadCertificate
);

router.get('/courses', facultyController.getCourses);
router.post('/timetable', facultyController.postTimetableSlot);
router.post('/timetable/:id/toggle', facultyController.toggleTimetablePublish);
router.post('/timetable/:id/delete', facultyController.deleteTimetableSlot);

module.exports = router;
