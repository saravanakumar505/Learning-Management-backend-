const Course = require('../models/Course');
const Lesson = require('../models/Lesson');
const Review = require('../models/Review');
const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');

const syncCourseMetrics = async (courseId) => {
  const lessons = await Lesson.find({ course: courseId }).select('duration');
  const totalLessons = lessons.length;
  const totalDuration = lessons.reduce((sum, l) => sum + (l.duration || 0), 0);

  await Course.findByIdAndUpdate(courseId, {
    totalLessons,
    ...(totalDuration > 0 ? { duration: totalDuration } : {}),
  });

  // Keep enrollments' totalLessonsCount updated
  await Enrollment.updateMany(
    { course: courseId },
    { $set: { totalLessonsCount: totalLessons } }
  );
};

const syncCourseRating = async (courseId) => {
  const stats = await Review.aggregate([
    { $match: { course: courseId } },
    {
      $group: {
        _id: '$course',
        averageRating: { $avg: '$rating' },
        reviewCount: { $sum: 1 },
      },
    },
  ]);

  if (stats.length > 0) {
    await Course.findByIdAndUpdate(courseId, {
      averageRating: Math.round(stats[0].averageRating * 10) / 10,
      reviewCount: stats[0].reviewCount,
    });
  } else {
    await Course.findByIdAndUpdate(courseId, {
      averageRating: 0,
      reviewCount: 0,
    });
  }
};

const recalculateEnrollmentProgress = async (studentId, courseId, lastLessonId = null) => {
  const enrollment = await Enrollment.findOne({
    student: studentId,
    course: courseId,
  });
  if (!enrollment) return null;

  const totalLessons = await Lesson.countDocuments({ course: courseId });
  const completedLessons = await LessonProgress.countDocuments({
    student: studentId,
    course: courseId,
    isCompleted: true,
  });

  const progress =
    totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0;

  enrollment.completedLessonsCount = completedLessons;
  enrollment.totalLessonsCount = totalLessons;
  enrollment.progress = progress;

  if (lastLessonId) {
    enrollment.lastAccessedLesson = lastLessonId;
  }

  if (totalLessons > 0 && completedLessons >= totalLessons) {
    enrollment.status = 'completed';
    if (!enrollment.completedAt) {
      enrollment.completedAt = new Date();
    }
  } else {
    enrollment.status = 'active';
  }

  await enrollment.save();

  return enrollment;
};

module.exports = {
  syncCourseMetrics,
  syncCourseRating,
  recalculateEnrollmentProgress,
};

