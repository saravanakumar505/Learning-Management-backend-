const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('admin'));

router.get('/dashboard', adminController.getAdminDashboard);

router.get('/users', adminController.getUsers);
router.post('/users', adminController.createUser);
router.put('/users/:id', adminController.updateUser);
router.delete('/users/:id', adminController.deleteUser);
router.put('/users/:id/toggle-status', adminController.toggleUserStatus);
router.put('/users/:id/trainer-application', adminController.reviewTrainerApplication);

router.get('/courses', adminController.getAllCoursesAdmin);
router.put('/courses/:id/approve', adminController.approveCourse);
router.put('/courses/:id/reject', adminController.rejectCourse);

router.get('/certificates', adminController.getCertificateRequestsAdmin);
router.put('/certificates/:id/approve', adminController.approveCertificateRequest);
router.put('/certificates/:id/reject', adminController.rejectCertificateRequest);

router.get('/enrollments', adminController.getAllEnrollmentsAdmin);
router.get('/payments', adminController.getAllPaymentsAdmin);
router.get('/reviews', adminController.getAllReviewsAdmin);
router.get('/reports', adminController.getAdminReports);

router.post('/notifications/broadcast', adminController.sendBroadcastNotification);

router.get('/settings', adminController.getSettings);
router.put('/settings', adminController.updateSettings);

module.exports = router;

