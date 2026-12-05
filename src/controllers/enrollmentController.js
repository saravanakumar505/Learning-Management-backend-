const Course = require('../models/Course');
const Section = require('../models/Section');
const Lesson = require('../models/Lesson');
const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Certificate = require('../models/Certificate');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../services/notificationService');

const enrollInCourse = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const course = await Course.findById(courseId).populate('trainer', 'name');

  if (!course || course.status !== 'published') {
    throw new ApiError(404, 'Course is not available for enrollment.');
  }

  if (course.trainer._id.toString() === req.user._id.toString()) {
    throw new ApiError(400, 'Trainers cannot enroll in their own course.');
  }

  const existing = await Enrollment.findOne({
    student: req.user._id,
    course: course._id,
  });
  if (existing) {
    throw new ApiError(409, 'You are already enrolled in this course.');
  }

  if (course.price > 0) {
    throw new ApiError(
      402,
      'This is a paid course. Please complete payment to enroll.'
    );
  }

  const totalLessons = await Lesson.countDocuments({ course: course._id });

  const enrollment = await Enrollment.create({
    student: req.user._id,
    course: course._id,
    totalLessonsCount: totalLessons,
    status: 'active',
    progress: 0,
  });

  await Course.findByIdAndUpdate(course._id, { $inc: { enrollmentCount: 1 } });

  await Promise.all([
    createNotification({
      recipient: req.user._id,
      type: 'enrollment',
      title: 'Enrollment Confirmed',
      message: `You are now enrolled in "${course.title}". Start learning today!`,
      link: `/learn/${course._id}`,
      metadata: { courseId: course._id },
    }),
    createNotification({
      recipient: course.trainer._id,
      type: 'enrollment',
      title: 'New Student Enrolled',
      message: `${req.user.name} enrolled in your course "${course.title}".`,
      link: '/trainer/students',
      metadata: { courseId: course._id, studentId: req.user._id },
    }),
  ]);

  res.status(201).json(new ApiResponse(201, enrollment, 'Enrolled successfully!'));
});

const getMyCourses = asyncHandler(async (req, res) => {
  const { status = 'all' } = req.query;
  const filter = { student: req.user._id };
  if (status === 'in_progress') {
    filter.status = 'active';
  } else if (status === 'completed') {
    filter.status = 'completed';
  }

  const enrollments = await Enrollment.find(filter)
    .populate({
      path: 'course',
      populate: [
        { path: 'trainer', select: 'name avatar headline' },
        { path: 'category', select: 'name slug' },
      ],
    })
    .populate('lastAccessedLesson', 'title')
    .sort({ updatedAt: -1 })
    .lean();

  const valid = enrollments.filter((e) => Boolean(e.course));
  res.json(new ApiResponse(200, valid));
});

const getCourseEnrollment = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const course = await Course.findById(courseId)
    .populate('trainer', 'name avatar headline')
    .populate('category', 'name slug')
    .lean();

  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: courseId,
  }).lean();

  const isOwner = course.trainer._id.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';

  if (!enrollment && !isOwner && !isAdmin) {
    throw new ApiError(403, 'You must be enrolled to access course learning materials.');
  }

  const [sections, lessons, progressDocs, quizzes, quizAttempts, assignments, submissions, certificate] =
    await Promise.all([
      Section.find({ course: courseId }).sort({ order: 1, createdAt: 1 }).lean(),
      Lesson.find({ course: courseId }).sort({ order: 1, createdAt: 1 }).lean(),
      LessonProgress.find({ student: req.user._id, course: courseId }).lean(),
      Quiz.find({ course: courseId, isPublished: true })
        .select('title description timeLimit passingPercentage maxAttempts isRequired questions._id')
        .lean(),
      QuizAttempt.find({ student: req.user._id, course: courseId })
        .sort({ createdAt: -1 })
        .lean(),
      Assignment.find({ course: courseId, isPublished: true }).sort({ deadline: 1 }).lean(),
      AssignmentSubmission.find({ student: req.user._id, course: courseId }).lean(),
      Certificate.findOne({ student: req.user._id, course: courseId }).lean(),
    ]);

  const progressMap = {};
  progressDocs.forEach((p) => {
    progressMap[p.lesson.toString()] = p;
  });

  const curriculum = sections.map((sec) => ({
    ...sec,
    lessons: lessons
      .filter((l) => l.section.toString() === sec._id.toString())
      .map((l) => ({
        ...l,
        isCompleted: Boolean(progressMap[l._id.toString()]?.isCompleted),
        watchedSeconds: progressMap[l._id.toString()]?.watchedSeconds || 0,
      })),
  }));

  const quizList = quizzes.map((q) => {
    const attempts = quizAttempts.filter((a) => a.quiz.toString() === q._id.toString());
    const bestAttempt = attempts.reduce(
      (best, cur) => (!best || cur.percentage > best.percentage ? cur : best),
      null
    );
    return {
      _id: q._id,
      title: q.title,
      description: q.description,
      timeLimit: q.timeLimit,
      passingPercentage: q.passingPercentage,
      maxAttempts: q.maxAttempts,
      isRequired: q.isRequired,
      questionCount: q.questions?.length || 0,
      attemptsUsed: attempts.length,
      bestPercentage: bestAttempt ? bestAttempt.percentage : null,
      passed: attempts.some((a) => a.passed),
    };
  });

  const submissionMap = new Map(
    submissions.map((s) => [s.assignment.toString(), s])
  );
  const assignmentList = assignments.map((a) => ({
    ...a,
    submission: submissionMap.get(a._id.toString()) || null,
  }));

  const safeCertificate = certificate
    ? {
        ...certificate,
        certificateId: certificate.status === 'approved' ? certificate.certificateId : null,
      }
    : null;

  res.json(
    new ApiResponse(200, {
      course,
      enrollment,
      curriculum,
      quizzes: quizList,
      assignments: assignmentList,
      certificate: safeCertificate,
    })
  );
});

module.exports = {
  enrollInCourse,
  getMyCourses,
  getCourseEnrollment,
};

