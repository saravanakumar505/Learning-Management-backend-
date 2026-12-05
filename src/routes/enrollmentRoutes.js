const express = require('express');
const router = express.Router();
const enrollmentController = require('../controllers/enrollmentController');
const { protect } = require('../middleware/auth');

router.get('/my-courses', protect, enrollmentController.getMyCourses);
router.post('/:courseId', protect, enrollmentController.enrollInCourse);
router.get('/:courseId', protect, enrollmentController.getCourseEnrollment);

module.exports = router;

