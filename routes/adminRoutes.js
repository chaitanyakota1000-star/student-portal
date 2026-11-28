const express = require('express');
const { isAuthenticated, requireRole } = require('../middleware/authMiddleware');
const { uploadCertificate } = require('../middleware/uploadMiddleware');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.use(isAuthenticated, requireRole('admin'));

router.get('/dashboard', adminController.getDashboard);

router.get('/students', adminController.getStudents);
router.post('/students', adminController.postCreateStudent);
router.post('/students/:id/update', adminController.postUpdateStudent);
router.post('/students/:id/delete', adminController.postDeleteStudent);
router.post('/grades', adminController.postUploadGrade);
router.post('/grades/:id/toggle', adminController.postToggleGradePublish);

router.get('/faculty', adminController.getFaculty);
router.post('/faculty', adminController.postCreateFaculty);
router.post('/faculty/:id/update', adminController.postUpdateFaculty);
router.post('/faculty/:id/delete', adminController.postDeleteFaculty);

router.post('/courses', adminController.postCreateCourse);
router.post('/courses/:id/toggle', adminController.postToggleCoursePublish);
router.post('/courses/:id/delete', adminController.postDeleteCourse);

router.post('/timetable', adminController.postCreateTimetable);
router.post('/timetable/:id/toggle', adminController.postToggleTimetablePublish);
router.post('/timetable/:id/delete', adminController.postDeleteTimetable);

router.get('/reports', adminController.getReports);
router.post(
  '/certificates',
  uploadCertificate.single('certificateFile'),
  adminController.postUploadCertificate
);
router.get('/certificates/:id/download', adminController.downloadCertificateAdmin);
router.post('/certificates/:id/approve', adminController.postApproveCertificate);
router.post('/certificates/:id/reject', adminController.postRejectCertificate);
router.post('/certificates/:id/delete', adminController.postDeleteCertificate);

module.exports = router;
