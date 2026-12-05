const express = require('express');
const router = express.Router();
const courseController = require('../controllers/courseController');
const reviewController = require('../controllers/reviewController');
const { protect, optionalAuth, authorize } = require('../middleware/auth');
const { uploadImage } = require('../middleware/upload');
const validate = require('../middleware/validate');
const {
  courseCreateSchema,
  courseUpdateSchema,
  reviewSchema,
} = require('../validators/courseValidators');

router.get('/public-stats', courseController.getPublicStats);
router.get('/', optionalAuth, courseController.getCourses);
router.get('/:id', optionalAuth, courseController.getCourseById);

router.post(
  '/',
  protect,
  authorize('trainer', 'admin'),
  validate(courseCreateSchema),
  courseController.createCourse
);
router.put(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  validate(courseUpdateSchema),
  courseController.updateCourse
);
router.delete(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  courseController.deleteCourse
);

router.post(
  '/:id/thumbnail',
  protect,
  authorize('trainer', 'admin'),
  uploadImage.single('thumbnail'),
  courseController.uploadCourseThumbnail
);
router.post(
  '/:id/submit-approval',
  protect,
  authorize('trainer', 'admin'),
  courseController.submitCourseForApproval
);
router.post(
  '/:id/publish',
  protect,
  authorize('trainer', 'admin'),
  courseController.publishCourse
);

// Course review endpoints
router.get('/:courseId/reviews', reviewController.getCourseReviews);
router.post(
  '/:courseId/submit-review',
  protect,
  validate(reviewSchema),
  reviewController.createReview
);

module.exports = router;

