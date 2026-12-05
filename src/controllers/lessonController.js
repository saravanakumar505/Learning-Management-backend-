const Course = require('../models/Course');
const Section = require('../models/Section');
const Lesson = require('../models/Lesson');
const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { uploadFile } = require('../services/uploadService');
const {
  syncCourseMetrics,
  recalculateEnrollmentProgress,
} = require('../services/courseStatsService');
const { createBulkNotifications } = require('../services/notificationService');

const verifyCourseOwnership = async (courseId, user) => {
  const course = await Course.findById(courseId);
  if (!course) throw new ApiError(404, 'Course not found.');
  if (course.trainer.toString() !== user._id.toString() && user.role !== 'admin') {
    throw new ApiError(403, 'You do not have permission to modify this course.');
  }
  return course;
};

const createLesson = asyncHandler(async (req, res) => {
  const { sectionId } = req.params;
  const section = await Section.findById(sectionId);
  if (!section) throw new ApiError(404, 'Section not found.');

  const course = await verifyCourseOwnership(section.course, req.user);

  const {
    title,
    description,
    type,
    videoUrl,
    content,
    fileUrl,
    resources,
    duration,
    isPreview,
  } = req.body;

  if (!title || !title.trim()) {
    throw new ApiError(400, 'Lesson title is required.');
  }

  const count = await Lesson.countDocuments({ section: section._id });
  const lesson = await Lesson.create({
    course: course._id,
    section: section._id,
    title: title.trim(),
    description: description || '',
    type: type || 'video',
    videoUrl: videoUrl || '',
    content: content || '',
    fileUrl: fileUrl || '',
    resources: Array.isArray(resources) ? resources : [],
    duration: Number(duration) || 10,
    order: count,
    isPreview: Boolean(isPreview),
  });

  await syncCourseMetrics(course._id);

  // Notify enrolled students if course is already published
  if (course.status === 'published') {
    const enrollments = await Enrollment.find({ course: course._id }).select('student');
    if (enrollments.length > 0) {
      await createBulkNotifications(
        enrollments.map((e) => e.student),
        {
          type: 'lesson_published',
          title: 'New Lesson Added',
          message: `A new lesson "${lesson.title}" was published in "${course.title}".`,
          link: `/learn/${course._id}`,
        }
      );
    }
  }

  res.status(201).json(new ApiResponse(201, lesson, 'Lesson created.'));
});

const updateLesson = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const lesson = await Lesson.findById(id);
  if (!lesson) throw new ApiError(404, 'Lesson not found.');

  await verifyCourseOwnership(lesson.course, req.user);

  const fields = [
    'title',
    'description',
    'type',
    'videoUrl',
    'content',
    'fileUrl',
    'resources',
    'duration',
    'order',
    'isPreview',
  ];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) lesson[f] = req.body[f];
  });

  await lesson.save();
  await syncCourseMetrics(lesson.course);

  res.json(new ApiResponse(200, lesson, 'Lesson updated.'));
});

const deleteLesson = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const lesson = await Lesson.findById(id);
  if (!lesson) throw new ApiError(404, 'Lesson not found.');

  await verifyCourseOwnership(lesson.course, req.user);

  const courseId = lesson.course;
  await Lesson.findByIdAndDelete(id);
  await LessonProgress.deleteMany({ lesson: id });
  await syncCourseMetrics(courseId);

  res.json(new ApiResponse(200, null, 'Lesson deleted.'));
});

const reorderLessons = asyncHandler(async (req, res) => {
  const { sectionId } = req.params;
  const { orderedIds } = req.body;
  const section = await Section.findById(sectionId);
  if (!section) throw new ApiError(404, 'Section not found.');

  await verifyCourseOwnership(section.course, req.user);

  if (!Array.isArray(orderedIds)) {
    throw new ApiError(400, 'orderedIds array is required.');
  }

  await Promise.all(
    orderedIds.map((lessonId, index) =>
      Lesson.findOneAndUpdate(
        { _id: lessonId, section: sectionId },
        { order: index }
      )
    )
  );

  res.json(new ApiResponse(200, null, 'Lessons reordered.'));
});

const uploadLessonResource = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const lesson = await Lesson.findById(id);
  if (!lesson) throw new ApiError(404, 'Lesson not found.');

  await verifyCourseOwnership(lesson.course, req.user);

  if (!req.file) {
    throw new ApiError(400, 'Please select a file to upload.');
  }

  const uploaded = await uploadFile(req.file, 'resources');
  const title = req.body.title || req.file.originalname;

  if (req.body.asMainFile === 'true') {
    lesson.fileUrl = uploaded.url;
  } else {
    lesson.resources.push({
      title,
      url: uploaded.url,
      fileType: req.file.mimetype,
    });
  }

  await lesson.save();
  res.json(
    new ApiResponse(200, { uploaded, lesson }, 'Resource uploaded to lesson.')
  );
});

const getLessonById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const lesson = await Lesson.findById(id).populate('course', 'title trainer status');
  if (!lesson) throw new ApiError(404, 'Lesson not found.');

  const isOwner = lesson.course.trainer.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: lesson.course._id,
  });

  if (!enrollment && !isOwner && !isAdmin && !lesson.isPreview) {
    throw new ApiError(403, 'You must enroll in this course to access this lesson.');
  }

  let progress = null;
  if (enrollment) {
    progress = await LessonProgress.findOne({
      student: req.user._id,
      lesson: lesson._id,
    });
    enrollment.lastAccessedLesson = lesson._id;
    await enrollment.save();
  }

  res.json(new ApiResponse(200, { lesson, progress }));
});

const completeLesson = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const lesson = await Lesson.findById(id);
  if (!lesson) throw new ApiError(404, 'Lesson not found.');

  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: lesson.course,
  });
  if (!enrollment) {
    throw new ApiError(403, 'You are not enrolled in this course.');
  }

  const completed = req.body.completed !== undefined ? Boolean(req.body.completed) : true;

  const progress = await LessonProgress.findOneAndUpdate(
    { student: req.user._id, lesson: lesson._id },
    {
      student: req.user._id,
      course: lesson.course,
      lesson: lesson._id,
      isCompleted: completed,
      completedAt: completed ? new Date() : null,
      lastAccessedAt: new Date(),
    },
    { upsert: true, new: true }
  );

  const updatedEnrollment = await recalculateEnrollmentProgress(
    req.user._id,
    lesson.course,
    lesson._id
  );

  res.json(
    new ApiResponse(
      200,
      { lessonProgress: progress, enrollment: updatedEnrollment },
      completed ? 'Lesson marked as completed.' : 'Lesson marked as incomplete.'
    )
  );
});

const saveLessonProgress = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { watchedSeconds } = req.body;
  const lesson = await Lesson.findById(id);
  if (!lesson) throw new ApiError(404, 'Lesson not found.');

  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: lesson.course,
  });
  if (!enrollment) {
    throw new ApiError(403, 'You are not enrolled in this course.');
  }

  const progress = await LessonProgress.findOneAndUpdate(
    { student: req.user._id, lesson: lesson._id },
    {
      student: req.user._id,
      course: lesson.course,
      lesson: lesson._id,
      watchedSeconds: Math.max(0, Number(watchedSeconds) || 0),
      lastAccessedAt: new Date(),
    },
    { upsert: true, new: true }
  );

  enrollment.lastAccessedLesson = lesson._id;
  await enrollment.save();

  res.json(new ApiResponse(200, progress, 'Progress saved.'));
});

const getLessonProgress = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const progress = await LessonProgress.findOne({
    student: req.user._id,
    lesson: id,
  });
  res.json(new ApiResponse(200, progress || { isCompleted: false, watchedSeconds: 0 }));
});

module.exports = {
  createLesson,
  updateLesson,
  deleteLesson,
  reorderLessons,
  uploadLessonResource,
  getLessonById,
  completeLesson,
  saveLessonProgress,
  getLessonProgress,
};

