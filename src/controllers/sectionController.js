const Course = require('../models/Course');
const Section = require('../models/Section');
const Lesson = require('../models/Lesson');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { syncCourseMetrics } = require('../services/courseStatsService');

const verifyCourseOwnership = async (courseId, user) => {
  const course = await Course.findById(courseId);
  if (!course) throw new ApiError(404, 'Course not found.');
  if (course.trainer.toString() !== user._id.toString() && user.role !== 'admin') {
    throw new ApiError(403, 'You do not have permission to manage this course.');
  }
  return course;
};

const getSectionsByCourse = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const sections = await Section.find({ course: courseId })
    .sort({ order: 1, createdAt: 1 })
    .lean();
  const lessons = await Lesson.find({ course: courseId })
    .sort({ order: 1, createdAt: 1 })
    .lean();

  const data = sections.map((sec) => ({
    ...sec,
    lessons: lessons.filter((l) => l.section.toString() === sec._id.toString()),
  }));

  res.json(new ApiResponse(200, data));
});

const createSection = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  await verifyCourseOwnership(courseId, req.user);

  const { title, description } = req.body;
  if (!title || !title.trim()) {
    throw new ApiError(400, 'Section title is required.');
  }

  const count = await Section.countDocuments({ course: courseId });
  const section = await Section.create({
    course: courseId,
    title: title.trim(),
    description: description || '',
    order: count,
  });

  res.status(201).json(new ApiResponse(201, section, 'Section created.'));
});

const updateSection = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const section = await Section.findById(id);
  if (!section) throw new ApiError(404, 'Section not found.');

  await verifyCourseOwnership(section.course, req.user);

  if (req.body.title !== undefined) section.title = req.body.title;
  if (req.body.description !== undefined) section.description = req.body.description;
  if (req.body.order !== undefined) section.order = Number(req.body.order);

  await section.save();
  res.json(new ApiResponse(200, section, 'Section updated.'));
});

const deleteSection = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const section = await Section.findById(id);
  if (!section) throw new ApiError(404, 'Section not found.');

  await verifyCourseOwnership(section.course, req.user);

  await Lesson.deleteMany({ section: section._id });
  await Section.findByIdAndDelete(section._id);
  await syncCourseMetrics(section.course);

  res.json(new ApiResponse(200, null, 'Section and its lessons deleted.'));
});

const reorderSections = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const { orderedIds } = req.body;
  await verifyCourseOwnership(courseId, req.user);

  if (!Array.isArray(orderedIds)) {
    throw new ApiError(400, 'orderedIds array is required.');
  }

  await Promise.all(
    orderedIds.map((sectionId, index) =>
      Section.findOneAndUpdate(
        { _id: sectionId, course: courseId },
        { order: index }
      )
    )
  );

  res.json(new ApiResponse(200, null, 'Sections reordered.'));
});

module.exports = {
  getSectionsByCourse,
  createSection,
  updateSection,
  deleteSection,
  reorderSections,
};

