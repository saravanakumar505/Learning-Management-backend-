const mongoose = require('mongoose');
const Course = require('../models/Course');
const Section = require('../models/Section');
const Lesson = require('../models/Lesson');
const Quiz = require('../models/Quiz');
const Assignment = require('../models/Assignment');
const Enrollment = require('../models/Enrollment');
const Review = require('../models/Review');
const User = require('../models/User');
const Category = require('../models/Category');
const PlatformSetting = require('../models/PlatformSetting');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { uploadFile } = require('../services/uploadService');
const { createBulkNotifications } = require('../services/notificationService');

const getCourses = asyncHandler(async (req, res) => {
  const {
    search,
    category,
    level,
    price,
    rating,
    sort = 'popular',
    page = 1,
    limit = 9,
    featured,
    trainer,
  } = req.query;

  const filter = { status: 'published' };

  if (search && search.trim()) {
    const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { title: regex },
      { shortDescription: regex },
      { tags: regex },
    ];
  }

  if (category && category !== 'all') {
    if (mongoose.Types.ObjectId.isValid(category)) {
      filter.category = category;
    } else {
      const catDoc = await Category.findOne({ slug: category.toLowerCase() });
      if (catDoc) filter.category = catDoc._id;
      else filter.category = new mongoose.Types.ObjectId(); // no match
    }
  }

  if (level && level !== 'all') {
    filter.level = level;
  }

  if (price === 'free') {
    filter.price = 0;
  } else if (price === 'paid') {
    filter.price = { $gt: 0 };
  }

  if (rating && Number(rating) > 0) {
    filter.averageRating = { $gte: Number(rating) };
  }

  if (featured === 'true') {
    filter.isFeatured = true;
  }

  if (trainer && mongoose.Types.ObjectId.isValid(trainer)) {
    filter.trainer = trainer;
  }

  let sortOption = { enrollmentCount: -1, averageRating: -1 };
  if (sort === 'latest') sortOption = { publishedAt: -1, createdAt: -1 };
  else if (sort === 'rating') sortOption = { averageRating: -1, reviewCount: -1 };
  else if (sort === 'price_asc') sortOption = { price: 1 };
  else if (sort === 'price_desc') sortOption = { price: -1 };

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 9));
  const skip = (pageNum - 1) * limitNum;

  const [courses, total] = await Promise.all([
    Course.find(filter)
      .populate('category', 'name slug icon')
      .populate('trainer', 'name avatar headline')
      .sort(sortOption)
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

const getPublicStats = asyncHandler(async (_req, res) => {
  const [totalStudents, totalTrainers, totalCourses, totalEnrollments] =
    await Promise.all([
      User.countDocuments({ role: 'student', status: 'active' }),
      User.countDocuments({ role: 'trainer', status: 'active' }),
      Course.countDocuments({ status: 'published' }),
      Enrollment.countDocuments(),
    ]);

  const featuredTrainers = await User.find({
    role: 'trainer',
    status: 'active',
  })
    .select('name avatar headline bio location')
    .limit(4)
    .lean();

  const trainerStats = await Promise.all(
    featuredTrainers.map(async (t) => {
      const courses = await Course.find({
        trainer: t._id,
        status: 'published',
      }).select('enrollmentCount averageRating');
      const totalStudentsCount = courses.reduce(
        (sum, c) => sum + (c.enrollmentCount || 0),
        0
      );
      const avgRating =
        courses.length > 0
          ? Math.round(
              (courses.reduce((sum, c) => sum + (c.averageRating || 0), 0) /
                courses.length) *
                10
            ) / 10
          : 4.8;
      return {
        ...t,
        courseCount: courses.length,
        studentCount: totalStudentsCount,
        rating: avgRating,
      };
    })
  );

  const testimonials = await Review.find({ rating: { $gte: 4 } })
    .populate('student', 'name avatar headline')
    .populate('course', 'title slug')
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();

  res.json(
    new ApiResponse(200, {
      stats: {
        totalStudents,
        totalTrainers,
        totalCourses,
        totalEnrollments,
      },
      featuredTrainers: trainerStats,
      testimonials,
    })
  );
});

const getCourseById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.Types.ObjectId.isValid(id)
    ? { _id: id }
    : { slug: id.toLowerCase() };

  const course = await Course.findOne(query)
    .populate('category', 'name slug icon')
    .populate('trainer', 'name avatar headline bio location socialLinks');

  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const isOwner =
    req.user && course.trainer._id.toString() === req.user._id.toString();
  const isAdmin = req.user && req.user.role === 'admin';

  if (course.status !== 'published' && !isOwner && !isAdmin) {
    throw new ApiError(404, 'Course not found.');
  }

  let enrollment = null;
  if (req.user) {
    enrollment = await Enrollment.findOne({
      student: req.user._id,
      course: course._id,
    });
  }

  const canAccessContent = Boolean(enrollment || isOwner || isAdmin);

  const [sections, lessons, quizzes, reviews] = await Promise.all([
    Section.find({ course: course._id }).sort({ order: 1, createdAt: 1 }).lean(),
    Lesson.find({ course: course._id }).sort({ order: 1, createdAt: 1 }).lean(),
    Quiz.find({ course: course._id, ...(canAccessContent ? {} : { isPublished: true }) })
      .select('title description timeLimit passingPercentage maxAttempts isRequired isPublished section questions')
      .lean(),
    Review.find({ course: course._id })
      .populate('student', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  const sanitizedLessons = lessons.map((lesson) => {
    if (canAccessContent || lesson.isPreview) {
      return lesson;
    }
    return {
      _id: lesson._id,
      course: lesson.course,
      section: lesson.section,
      title: lesson.title,
      type: lesson.type,
      duration: lesson.duration,
      order: lesson.order,
      isPreview: lesson.isPreview,
      locked: true,
    };
  });

  const curriculum = sections.map((sec) => ({
    ...sec,
    lessons: sanitizedLessons.filter(
      (l) => l.section.toString() === sec._id.toString()
    ),
  }));

  const quizSummaries = quizzes.map((q) => ({
    _id: q._id,
    title: q.title,
    description: q.description,
    timeLimit: q.timeLimit,
    passingPercentage: q.passingPercentage,
    maxAttempts: q.maxAttempts,
    isRequired: q.isRequired,
    isPublished: q.isPublished,
    questionCount: q.questions?.length || 0,
  }));

  res.json(
    new ApiResponse(200, {
      course,
      curriculum,
      quizzes: quizSummaries,
      reviews,
      isEnrolled: Boolean(enrollment),
      enrollment,
    })
  );
});

const createCourse = asyncHandler(async (req, res) => {
  const payload = { ...req.body, trainer: req.user._id, status: 'draft' };

  const cat = await Category.findById(payload.category);
  if (!cat) {
    throw new ApiError(400, 'Selected category does not exist.');
  }

  const course = await Course.create(payload);
  await course.populate('category', 'name slug');

  res.status(201).json(new ApiResponse(201, course, 'Course draft created.'));
});

const updateCourse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const course = await Course.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const isOwner = course.trainer.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    throw new ApiError(403, 'You can only edit your own courses.');
  }

  const editableFields = [
    'title',
    'shortDescription',
    'description',
    'category',
    'thumbnail',
    'level',
    'language',
    'price',
    'duration',
    'learningObjectives',
    'prerequisites',
    'requirements',
    'tags',
  ];

  editableFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      course[field] = req.body[field];
    }
  });

  if (req.user.role === 'admin' && req.body.isFeatured !== undefined) {
    course.isFeatured = req.body.isFeatured;
  }

  await course.save();
  await course.populate('category', 'name slug');

  res.json(new ApiResponse(200, course, 'Course updated successfully.'));
});

const uploadCourseThumbnail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const course = await Course.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }
  const isOwner = course.trainer.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    throw new ApiError(403, 'Not authorized to update this course.');
  }
  if (!req.file) {
    throw new ApiError(400, 'Please upload a thumbnail image.');
  }

  const uploaded = await uploadFile(req.file, 'thumbnails');
  course.thumbnail = uploaded.url;
  await course.save();

  res.json(
    new ApiResponse(200, { thumbnail: uploaded.url, course }, 'Thumbnail uploaded.')
  );
});

const submitCourseForApproval = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const course = await Course.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }
  if (course.trainer.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'You can only submit your own courses.');
  }

  const lessonCount = await Lesson.countDocuments({ course: course._id });
  if (lessonCount === 0) {
    throw new ApiError(
      400,
      'Please add at least one section and one lesson before submitting for approval.'
    );
  }

  const settings = await PlatformSetting.findOne({ key: 'default' });
  if (settings && settings.requireCourseApproval === false) {
    course.status = 'published';
    course.publishedAt = new Date();
  } else {
    course.status = 'pending';
    course.rejectionReason = '';
  }

  await course.save();

  if (course.status === 'pending') {
    const admins = await User.find({ role: 'admin', status: 'active' }).select('_id');
    await createBulkNotifications(
      admins.map((a) => a._id),
      {
        type: 'system',
        title: 'Course Awaiting Approval',
        message: `"${course.title}" by ${req.user.name} was submitted for review.`,
        link: '/admin/approvals',
        metadata: { courseId: course._id },
      }
    );
  }

  res.json(
    new ApiResponse(
      200,
      course,
      course.status === 'published'
        ? 'Course published!'
        : 'Course submitted for admin approval.'
    )
  );
});

const publishCourse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const course = await Course.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }
  const isOwner = course.trainer.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    throw new ApiError(403, 'Not authorized.');
  }
  if (course.status !== 'approved' && req.user.role !== 'admin') {
    throw new ApiError(
      400,
      'Course must be approved by an administrator before publishing.'
    );
  }

  course.status = 'published';
  course.publishedAt = course.publishedAt || new Date();
  await course.save();

  res.json(new ApiResponse(200, course, 'Course is now live and published!'));
});

const deleteCourse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const course = await Course.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const isOwner = course.trainer.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, 'You can only delete your own courses.');
  }
  if (!isAdmin && !['draft', 'rejected'].includes(course.status)) {
    throw new ApiError(
      400,
      'Trainers can only delete draft or rejected courses. Contact admin to archive published courses.'
    );
  }

  await Promise.all([
    Section.deleteMany({ course: course._id }),
    Lesson.deleteMany({ course: course._id }),
    Quiz.deleteMany({ course: course._id }),
    Assignment.deleteMany({ course: course._id }),
    Course.findByIdAndDelete(course._id),
  ]);

  res.json(new ApiResponse(200, null, 'Course deleted successfully.'));
});

module.exports = {
  getCourses,
  getPublicStats,
  getCourseById,
  createCourse,
  updateCourse,
  uploadCourseThumbnail,
  submitCourseForApproval,
  publishCourse,
  deleteCourse,
};

