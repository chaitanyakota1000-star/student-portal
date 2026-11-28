const express = require('express');
const { isAuthenticated, requireRole } = require('../middleware/authMiddleware');
const studentController = require('../controllers/studentController');

const router = express.Router();

router.use(isAuthenticated, requireRole('student'));

router.get('/dashboard', studentController.getDashboard);
router.get('/attendance', studentController.getAttendance);
router.get('/grades', studentController.getGrades);
router.get('/timetable', studentController.getTimetable);
router.get('/courses', studentController.getCourses);
router.get('/certificates', studentController.getCertificates);
router.get('/certificates/:id/download', studentController.downloadCertificate);

module.exports = router;
