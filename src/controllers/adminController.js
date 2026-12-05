const User = require('../models/User');
const Course = require('../models/Course');
const Category = require('../models/Category');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const Review = require('../models/Review');
const QuizAttempt = require('../models/QuizAttempt');
const Certificate = require('../models/Certificate');
const PlatformSetting = require('../models/PlatformSetting');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const {
  createNotification,
  createBulkNotifications,
} = require('../services/notificationService');

const getAdminDashboard = asyncHandler(async (_req, res) => {
  const [
    totalUsers,
    totalStudents,
    totalTrainers,
    pendingTrainerApps,
    totalCourses,
    publishedCourses,
    pendingCourses,
    pendingCertificates,
    totalEnrollments,
    paidPayments,
    recentRegistrations,
    recentEnrollments,
    categoryDist,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: 'student' }),
    User.countDocuments({ role: 'trainer' }),
    User.countDocuments({ 'trainerApplication.status': 'pending' }),
    Course.countDocuments(),
    Course.countDocuments({ status: 'published' }),
    Course.countDocuments({ status: 'pending' }),
    Certificate.countDocuments({ status: 'pending' }),
    Enrollment.countDocuments(),
    Payment.find({ status: 'paid' }).select('amount paidAt createdAt').lean(),
    User.find().select('name email role status createdAt avatar').sort({ createdAt: -1 }).limit(6).lean(),
    Enrollment.find()
      .populate('student', 'name email avatar')
      .populate('course', 'title price')
      .sort({ enrolledAt: -1 })
      .limit(6)
      .lean(),
    Course.aggregate([
      { $group: { _id: '$category', count: { $sum: 1 } } },
      {
        $lookup: {
          from: 'categories',
          localField: '_id',
          foreignField: '_id',
          as: 'cat',
        },
      },
      { $unwind: { path: '$cat', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$cat.name', 'Other'] }, courses: '$count' } },
    ]),
  ]);

  const totalRevenue = paidPayments.reduce((s, p) => s + (p.amount || 0), 0);

  // Build 6-month growth chart from real records
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    months.push({ start: d, end: next, label });
  }

  const growthData = await Promise.all(
    months.map(async (m) => {
      const [users, enrollments, revDocs] = await Promise.all([
        User.countDocuments({ createdAt: { $gte: m.start, $lt: m.end } }),
        Enrollment.countDocuments({ enrolledAt: { $gte: m.start, $lt: m.end } }),
        Payment.find({
          status: 'paid',
          paidAt: { $gte: m.start, $lt: m.end },
        })
          .select('amount')
          .lean(),
      ]);
      return {
        month: m.label,
        users,
        enrollments,
        revenue: revDocs.reduce((s, r) => s + (r.amount || 0), 0),
      };
    })
  );

  res.json(
    new ApiResponse(200, {
      stats: {
        totalUsers,
        totalStudents,
        totalTrainers,
        pendingTrainerApps,
        totalCourses,
        publishedCourses,
        pendingCourses,
        pendingCertificates,
        totalEnrollments,
        totalRevenue,
      },
      recentRegistrations,
      recentEnrollments,
      growthData,
      categoryDistribution: categoryDist,
    })
  );
});

const getUsers = asyncHandler(async (req, res) => {
  const { role, status, search, trainerAppStatus, page = 1, limit = 20 } = req.query;
  const filter = {};

  if (role && role !== 'all') filter.role = role;
  if (status && status !== 'all') filter.status = status;
  if (trainerAppStatus && trainerAppStatus !== 'all') {
    filter['trainerApplication.status'] = trainerAppStatus;
  }
  if (search && search.trim()) {
    const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('-password -refreshTokenHash')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    User.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, users, 'Users fetched.', {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    })
  );
});

const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role = 'student', headline = '' } = req.body;
  if (!name || !email || !password) {
    throw new ApiError(400, 'Name, email, and password are required.');
  }

  const exists = await User.findOne({ email: email.toLowerCase() });
  if (exists) throw new ApiError(409, 'Email is already registered.');

  const user = await User.create({
    name,
    email: email.toLowerCase(),
    password,
    role,
    headline,
    isEmailVerified: true,
    status: 'active',
  });

  res.status(201).json(new ApiResponse(201, user.toSafeJSON(), 'User created.'));
});

const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const user = await User.findById(id);
  if (!user) throw new ApiError(404, 'User not found.');

  const fields = ['name', 'role', 'status', 'headline', 'bio', 'isEmailVerified'];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) user[f] = req.body[f];
  });

  await user.save();
  res.json(new ApiResponse(200, user.toSafeJSON(), 'User updated.'));
});

const deleteUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (id === req.user._id.toString()) {
    throw new ApiError(400, 'You cannot delete your own admin account.');
  }
  const deleted = await User.findByIdAndDelete(id);
  if (!deleted) throw new ApiError(404, 'User not found.');
  res.json(new ApiResponse(200, null, 'User deleted.'));
});

const toggleUserStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (id === req.user._id.toString()) {
    throw new ApiError(400, 'You cannot suspend your own admin account.');
  }
  const user = await User.findById(id);
  if (!user) throw new ApiError(404, 'User not found.');

  user.status = user.status === 'active' ? 'suspended' : 'active';
  await user.save({ validateBeforeSave: false });

  res.json(
    new ApiResponse(
      200,
      user.toSafeJSON(),
      `User account ${user.status === 'active' ? 'activated' : 'suspended'}.`
    )
  );
});

const reviewTrainerApplication = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { action, reason = '' } = req.body; // 'approve' | 'reject'

  const user = await User.findById(id);
  if (!user) throw new ApiError(404, 'User not found.');

  if (action === 'approve') {
    user.role = 'trainer';
    user.trainerApplication.status = 'approved';
    user.trainerApplication.reviewedAt = new Date();
    user.trainerApplication.rejectionReason = '';
    await user.save({ validateBeforeSave: false });

    await createNotification({
      recipient: user._id,
      type: 'trainer_approved',
      title: 'Trainer Application Approved!',
      message: 'Congratulations! You now have trainer privileges and can create courses.',
      link: '/trainer',
    });

    return res.json(
      new ApiResponse(200, user.toSafeJSON(), 'Trainer application approved.')
    );
  }

  if (action === 'reject') {
    user.trainerApplication.status = 'rejected';
    user.trainerApplication.reviewedAt = new Date();
    user.trainerApplication.rejectionReason = reason || 'Application did not meet criteria.';
    await user.save({ validateBeforeSave: false });

    await createNotification({
      recipient: user._id,
      type: 'trainer_rejected',
      title: 'Trainer Application Update',
      message: `Your trainer application was not approved. Reason: ${user.trainerApplication.rejectionReason}`,
      link: '/student/profile',
    });

    return res.json(
      new ApiResponse(200, user.toSafeJSON(), 'Trainer application rejected.')
    );
  }

  throw new ApiError(400, 'Action must be "approve" or "reject".');
});

const getAllCoursesAdmin = asyncHandler(async (req, res) => {
  const { status, search, category, page = 1, limit = 20 } = req.query;
  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (category && category !== 'all') filter.category = category;
  if (search && search.trim()) {
    const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.title = regex;
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [courses, total] = await Promise.all([
    Course.find(filter)
      .populate('trainer', 'name email avatar')
      .populate('category', 'name slug')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Course.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, courses, 'Courses fetched.', {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    })
  );
});

const approveCourse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { autoPublish = false } = req.body || {};

  const course = await Course.findById(id);
  if (!course) throw new ApiError(404, 'Course not found.');

  course.status = autoPublish ? 'published' : 'approved';
  course.rejectionReason = '';
  course.approvedBy = req.user._id;
  course.approvedAt = new Date();
  if (autoPublish) {
    course.publishedAt = course.publishedAt || new Date();
  }
  await course.save();

  await createNotification({
    recipient: course.trainer,
    type: 'course_approved',
    title: 'Course Approved!',
    message: autoPublish
      ? `Your course "${course.title}" was approved and published live!`
      : `Your course "${course.title}" has been approved! You can now publish it.`,
    link: '/trainer/courses',
    metadata: { courseId: course._id },
  });

  res.json(
    new ApiResponse(
      200,
      course,
      autoPublish ? 'Course approved and published.' : 'Course approved.'
    )
  );
});

const rejectCourse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  if (!reason || !reason.trim()) {
    throw new ApiError(400, 'Please provide a rejection reason for the trainer.');
  }

  const course = await Course.findById(id);
  if (!course) throw new ApiError(404, 'Course not found.');

  course.status = 'rejected';
  course.rejectionReason = reason.trim();
  await course.save();

  await createNotification({
    recipient: course.trainer,
    type: 'course_rejected',
    title: 'Course Revision Requested',
    message: `Your course "${course.title}" was not approved. Reason: ${course.rejectionReason}`,
    link: '/trainer/courses',
    metadata: { courseId: course._id },
  });

  res.json(new ApiResponse(200, course, 'Course rejected with feedback.'));
});

const getAllEnrollmentsAdmin = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 25 } = req.query;
  const filter = {};
  if (status && status !== 'all') filter.status = status;

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 25));

  const [enrollments, total] = await Promise.all([
    Enrollment.find(filter)
      .populate('student', 'name email avatar')
      .populate('course', 'title price trainer')
      .sort({ enrolledAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
    Enrollment.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, enrollments, 'Enrollments fetched.', {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    })
  );
});

const getAllPaymentsAdmin = asyncHandler(async (_req, res) => {
  const payments = await Payment.find()
    .populate('student', 'name email')
    .populate('course', 'title price')
    .populate('trainer', 'name email')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  const totalRevenue = payments
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + (p.amount || 0), 0);

  res.json(new ApiResponse(200, { payments, totalRevenue }));
});

const getAllReviewsAdmin = asyncHandler(async (_req, res) => {
  const reviews = await Review.find()
    .populate('student', 'name email avatar')
    .populate('course', 'title slug')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json(new ApiResponse(200, reviews));
});

const getAdminReports = asyncHandler(async (_req, res) => {
  const [
    topCourses,
    quizSummary,
    certificatesIssued,
    completionStats,
    categoriesCount,
  ] = await Promise.all([
    Course.find({ status: 'published' })
      .populate('trainer', 'name')
      .populate('category', 'name')
      .sort({ enrollmentCount: -1 })
      .limit(10)
      .select('title enrollmentCount averageRating reviewCount price')
      .lean(),
    QuizAttempt.aggregate([
      {
        $group: {
          _id: null,
          totalAttempts: { $sum: 1 },
          avgPercentage: { $avg: '$percentage' },
          passedCount: { $sum: { $cond: ['$passed', 1, 0] } },
        },
      },
    ]),
    Certificate.countDocuments({ status: 'approved' }),
    Enrollment.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          avgProgress: { $avg: '$progress' },
        },
      },
    ]),
    Category.countDocuments(),
  ]);

  const quizStats = quizSummary[0] || {
    totalAttempts: 0,
    avgPercentage: 0,
    passedCount: 0,
  };

  const recentQuizAttempts = await QuizAttempt.find()
    .populate('student', 'name email')
    .populate('quiz', 'title')
    .populate('course', 'title')
    .sort({ submittedAt: -1 })
    .limit(15)
    .lean();

  res.json(
    new ApiResponse(200, {
      topCourses,
      quizStats: {
        totalAttempts: quizStats.totalAttempts,
        avgPercentage: Math.round(quizStats.avgPercentage || 0),
        passRate:
          quizStats.totalAttempts > 0
            ? Math.round((quizStats.passedCount / quizStats.totalAttempts) * 100)
            : 0,
      },
      certificatesIssued,
      completionStats,
      categoriesCount,
      recentQuizAttempts,
    })
  );
});

const sendBroadcastNotification = asyncHandler(async (req, res) => {
  const { targetRole = 'all', title, message, link = '' } = req.body;
  if (!title || !message) {
    throw new ApiError(400, 'Title and message are required.');
  }

  const filter = { status: 'active' };
  if (targetRole !== 'all') {
    filter.role = targetRole;
  }

  const users = await User.find(filter).select('_id');
  await createBulkNotifications(
    users.map((u) => u._id),
    {
      type: 'system',
      title: title.trim(),
      message: message.trim(),
      link,
    }
  );

  res.json(
    new ApiResponse(
      200,
      { recipientsCount: users.length },
      `Notification sent to ${users.length} user(s).`
    )
  );
});

const getSettings = asyncHandler(async (_req, res) => {
  let settings = await PlatformSetting.findOne({ key: 'default' });
  if (!settings) {
    settings = await PlatformSetting.create({ key: 'default' });
  }
  res.json(new ApiResponse(200, settings));
});

const updateSettings = asyncHandler(async (req, res) => {
  const allowed = [
    'platformName',
    'supportEmail',
    'allowTrainerApplications',
    'requireCourseApproval',
    'enablePayments',
    'currency',
    'maintenanceMode',
    'certificateIssuerTitle',
  ];

  const updates = {};
  allowed.forEach((k) => {
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  });

  const settings = await PlatformSetting.findOneAndUpdate(
    { key: 'default' },
    { $set: updates },
    { new: true, upsert: true }
  );

  res.json(new ApiResponse(200, settings, 'Platform settings updated.'));
});

const getCertificateRequestsAdmin = asyncHandler(async (req, res) => {
  const { status = 'all', search } = req.query;
  const filter = {};
  if (status && status !== 'all') {
    filter.status = status;
  }
  if (search && search.trim()) {
    const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { studentName: regex },
      { courseTitle: regex },
      { trainerName: regex },
      { certificateId: regex },
    ];
  }

  const [certificates, pendingCount, approvedCount, rejectedCount] = await Promise.all([
    Certificate.find(filter)
      .populate('student', 'name email avatar')
      .populate('course', 'title slug level thumbnail')
      .populate('trainer', 'name email')
      .populate('approvedBy', 'name email')
      .sort({ requestedAt: -1, createdAt: -1 })
      .lean(),
    Certificate.countDocuments({ status: 'pending' }),
    Certificate.countDocuments({ status: 'approved' }),
    Certificate.countDocuments({ status: 'rejected' }),
  ]);

  res.json(
    new ApiResponse(200, certificates, 'Success', {
      counts: {
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
        total: pendingCount + approvedCount + rejectedCount,
      },
    })
  );
});

const approveCertificateRequest = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const certificate = await Certificate.findById(id);
  if (!certificate) {
    throw new ApiError(404, 'Certificate request not found.');
  }

  certificate.status = 'approved';
  certificate.approvedBy = req.user._id;
  certificate.approvedAt = new Date();
  certificate.rejectionReason = '';
  await certificate.save();

  await createNotification({
    recipient: certificate.student,
    type: 'certificate_issued',
    title: 'Certificate Confirmed & Ready!',
    message: `Your completion certificate for "${certificate.courseTitle}" has been confirmed by admin. You can now view and download it.`,
    link: '/student/certificates',
    metadata: {
      certificateId: certificate.certificateId,
      courseId: certificate.course,
    },
  });

  res.json(
    new ApiResponse(
      200,
      certificate,
      'Certificate request confirmed! Student can now view and download the certificate.'
    )
  );
});

const rejectCertificateRequest = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;
  if (!reason || !reason.trim()) {
    throw new ApiError(400, 'Please provide a reason for declining this certificate request.');
  }

  const certificate = await Certificate.findById(id);
  if (!certificate) {
    throw new ApiError(404, 'Certificate request not found.');
  }

  certificate.status = 'rejected';
  certificate.approvedBy = req.user._id;
  certificate.approvedAt = null;
  certificate.rejectionReason = reason.trim();
  await certificate.save();

  await createNotification({
    recipient: certificate.student,
    type: 'certificate_rejected',
    title: 'Certificate Request Declined',
    message: `Your certificate request for "${certificate.courseTitle}" was declined: ${certificate.rejectionReason}`,
    link: '/student/certificates',
    metadata: {
      certificateRecordId: certificate._id,
      courseId: certificate.course,
    },
  });

  res.json(new ApiResponse(200, certificate, 'Certificate request declined.'));
});

module.exports = {
  getAdminDashboard,
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  toggleUserStatus,
  reviewTrainerApplication,
  getAllCoursesAdmin,
  approveCourse,
  rejectCourse,
  getCertificateRequestsAdmin,
  approveCertificateRequest,
  rejectCertificateRequest,
  getAllEnrollmentsAdmin,
  getAllPaymentsAdmin,
  getAllReviewsAdmin,
  getAdminReports,
  sendBroadcastNotification,
  getSettings,
  updateSettings,
};

