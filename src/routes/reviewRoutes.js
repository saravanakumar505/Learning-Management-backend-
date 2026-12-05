const express = require('express');
const router = express.Router();
const reviewController = require('../controllers/reviewController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { reviewSchema } = require('../validators/courseValidators');

router.get('/course/:courseId', reviewController.getCourseReviews);
router.post(
  '/course/:courseId',
  protect,
  validate(reviewSchema),
  reviewController.createReview
);
router.put('/:id', protect, reviewController.updateReview);
router.delete('/:id', protect, reviewController.deleteReview);

module.exports = router;

