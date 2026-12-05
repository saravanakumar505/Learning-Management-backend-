const Review = require('../models/Review');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { syncCourseRating } = require('../services/courseStatsService');

const getCourseReviews = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const reviews = await Review.find({ course: courseId })
    .populate('student', 'name avatar')
    .sort({ createdAt: -1 })
    .lean();

  res.json(new ApiResponse(200, reviews));
});

const createReview = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const { rating, title, comment } = req.body;

  const course = await Course.findById(courseId);
  if (!course) throw new ApiError(404, 'Course not found.');

  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: courseId,
  });
  if (!enrollment) {
    throw new ApiError(403, 'Only enrolled students can review this course.');
  }

  const existing = await Review.findOne({
    course: courseId,
    student: req.user._id,
  });
  if (existing) {
    throw new ApiError(
      409,
      'You have already submitted a review for this course. You can edit your existing review.'
    );
  }

  const review = await Review.create({
    course: courseId,
    student: req.user._id,
    rating: Number(rating),
    title: title || '',
    comment,
  });

  await syncCourseRating(course._id);
  await review.populate('student', 'name avatar');

  res.status(201).json(new ApiResponse(201, review, 'Review submitted successfully.'));
});

const updateReview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const review = await Review.findById(id);
  if (!review) throw new ApiError(404, 'Review not found.');

  if (
    review.student.toString() !== req.user._id.toString() &&
    req.user.role !== 'admin'
  ) {
    throw new ApiError(403, 'You can only edit your own review.');
  }

  if (req.body.rating !== undefined) review.rating = Number(req.body.rating);
  if (req.body.title !== undefined) review.title = req.body.title;
  if (req.body.comment !== undefined) review.comment = req.body.comment;

  await review.save();
  await syncCourseRating(review.course);
  await review.populate('student', 'name avatar');

  res.json(new ApiResponse(200, review, 'Review updated successfully.'));
});

const deleteReview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const review = await Review.findById(id);
  if (!review) throw new ApiError(404, 'Review not found.');

  if (
    review.student.toString() !== req.user._id.toString() &&
    req.user.role !== 'admin'
  ) {
    throw new ApiError(403, 'You can only delete your own review.');
  }

  const courseId = review.course;
  await Review.findByIdAndDelete(id);
  await syncCourseRating(courseId);

  res.json(new ApiResponse(200, null, 'Review deleted successfully.'));
});

module.exports = {
  getCourseReviews,
  createReview,
  updateReview,
  deleteReview,
};

