const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Review = require('../models/Review');
const Payment = require('../models/Payment');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const getTrainerDashboard = asyncHandler(async (req, res) => {
  const trainerId = req.user._id;

  const courses = await Course.find({ trainer: trainerId })
    .populate('category', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const courseIds = courses.map((c) => c._id);

  const [enrollments, payments, reviews] = await Promise.all([
    Enrollment.find({ course: { $in: courseIds } })
      .populate('student', 'name email avatar')
      .populate('course', 'title')
      .sort({ enrolledAt: -1 })
      .lean(),
    Payment.find({ trainer: trainerId, status: 'paid' }).lean(),
    Review.find({ course: { $in: courseIds } }).lean(),
  ]);

  const uniqueStudentIds = new Set(
    enrollments.map((e) => e.student?._id?.toString()).filter(Boolean)
  );
  const completedEnrollments = enrollments.filter(
    (e) => e.status === 'completed' || e.progress === 100
  ).length;
  const completionRate =
    enrollments.length > 0
      ? Math.round((completedEnrollments / enrollments.length) * 100)
      : 0;

  const averageRating =
    reviews.length > 0
      ? Math.round(
          (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10
        ) / 10
      : 0;

  const totalRevenue = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

  const coursePerformance = courses.slice(0, 8).map((c) => {
    const cEnrolls = enrollments.filter(
      (e) => e.course?._id?.toString() === c._id.toString()
    );
    const avgProg =
      cEnrolls.length > 0
        ? Math.round(
            cEnrolls.reduce((s, e) => s + (e.progress || 0), 0) / cEnrolls.length
          )
        : 0;
    return {
      name: c.title.length > 20 ? `${c.title.slice(0, 20)}...` : c.title,
      enrollments: cEnrolls.length,
      avgProgress: avgProg,
      rating: c.averageRating || 0,
    };
  });

  res.json(
    new ApiResponse(200, {
      stats: {
        totalCourses: courses.length,
        publishedCourses: courses.filter((c) => c.status === 'published').length,
        draftCourses: courses.filter((c) => c.status === 'draft').length,
        pendingCourses: courses.filter((c) => c.status === 'pending').length,
        totalStudents: uniqueStudentIds.size,
        totalEnrollments: enrollments.length,
        averageRating,
        completionRate,
        totalRevenue,
      },
      recentEnrollments: enrollments.slice(0, 8),
      coursePerformance,
    })
  );
});

const getTrainerCourses = asyncHandler(async (req, res) => {
  const courses = await Course.find({ trainer: req.user._id })
    .populate('category', 'name slug')
    .sort({ updatedAt: -1 })
    .lean();

  res.json(new ApiResponse(200, courses));
});

const getTrainerStudents = asyncHandler(async (req, res) => {
  const { courseId } = req.query;
  const trainerCourses = await Course.find({ trainer: req.user._id }).select('_id title');
  const courseIds = trainerCourses.map((c) => c._id);

  const filter = {
    course: courseId ? courseId : { $in: courseIds },
  };
  if (courseId && !courseIds.some((id) => id.toString() === courseId)) {
    return res.json(new ApiResponse(200, []));
  }

  const enrollments = await Enrollment.find(filter)
    .populate('student', 'name email avatar')
    .populate('course', 'title slug')
    .sort({ enrolledAt: -1 })
    .lean();

  res.json(new ApiResponse(200, enrollments));
});

const getTrainerReviews = asyncHandler(async (req, res) => {
  const courses = await Course.find({ trainer: req.user._id }).select('_id');
  const reviews = await Review.find({ course: { $in: courses.map((c) => c._id) } })
    .populate('student', 'name avatar')
    .populate('course', 'title slug')
    .sort({ createdAt: -1 })
    .lean();

  res.json(new ApiResponse(200, reviews));
});

const getTrainerEarnings = asyncHandler(async (req, res) => {
  const payments = await Payment.find({
    trainer: req.user._id,
    status: 'paid',
  })
    .populate('student', 'name email')
    .populate('course', 'title price')
    .sort({ paidAt: -1 })
    .lean();

  const totalRevenue = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

  // Group by month for chart
  const monthMap = new Map();
  payments.forEach((p) => {
    const d = new Date(p.paidAt || p.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthMap.set(key, (monthMap.get(key) || 0) + (p.amount || 0));
  });

  const monthlyRevenue = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, revenue]) => ({ month, revenue }));

  res.json(
    new ApiResponse(200, {
      totalRevenue,
      transactionCount: payments.length,
      monthlyRevenue,
      payments,
    })
  );
});

module.exports = {
  getTrainerDashboard,
  getTrainerCourses,
  getTrainerStudents,
  getTrainerReviews,
  getTrainerEarnings,
};

