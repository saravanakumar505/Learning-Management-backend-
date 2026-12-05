const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { uploadFile } = require('../services/uploadService');
const {
  createNotification,
  createBulkNotifications,
} = require('../services/notificationService');

const verifyCourseOwner = async (courseId, user) => {
  const course = await Course.findById(courseId);
  if (!course) throw new ApiError(404, 'Course not found.');
  if (course.trainer.toString() !== user._id.toString() && user.role !== 'admin') {
    throw new ApiError(403, 'Not authorized to manage assignments for this course.');
  }
  return course;
};

const createAssignment = asyncHandler(async (req, res) => {
  const { course, title, description, instructions, deadline, maxMarks } = req.body;
  const courseDoc = await verifyCourseOwner(course, req.user);

  if (!title || !description || !deadline) {
    throw new ApiError(400, 'Title, description, and deadline are required.');
  }

  let attachmentUrl = req.body.attachmentUrl || '';
  let attachmentName = req.body.attachmentName || '';
  if (req.file) {
    const uploaded = await uploadFile(req.file, 'assignments');
    attachmentUrl = uploaded.url;
    attachmentName = uploaded.originalName;
  }

  const assignment = await Assignment.create({
    course,
    trainer: req.user._id,
    title: title.trim(),
    description: description.trim(),
    instructions: instructions || '',
    attachmentUrl,
    attachmentName,
    deadline: new Date(deadline),
    maxMarks: Number(maxMarks) || 100,
  });

  const enrollments = await Enrollment.find({ course }).select('student');
  if (enrollments.length > 0) {
    await createBulkNotifications(
      enrollments.map((e) => e.student),
      {
        type: 'assignment_created',
        title: 'New Assignment Posted',
        message: `New assignment "${assignment.title}" in "${courseDoc.title}". Due ${new Date(
          assignment.deadline
        ).toLocaleDateString()}.`,
        link: '/student/assignments',
        metadata: { assignmentId: assignment._id, courseId: course },
      }
    );
  }

  res
    .status(201)
    .json(new ApiResponse(201, assignment, 'Assignment created successfully.'));
});

const updateAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id);
  if (!assignment) throw new ApiError(404, 'Assignment not found.');

  await verifyCourseOwner(assignment.course, req.user);

  const fields = ['title', 'description', 'instructions', 'deadline', 'maxMarks', 'isPublished'];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) assignment[f] = req.body[f];
  });

  if (req.file) {
    const uploaded = await uploadFile(req.file, 'assignments');
    assignment.attachmentUrl = uploaded.url;
    assignment.attachmentName = uploaded.originalName;
  }

  await assignment.save();
  res.json(new ApiResponse(200, assignment, 'Assignment updated.'));
});

const deleteAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id);
  if (!assignment) throw new ApiError(404, 'Assignment not found.');

  await verifyCourseOwner(assignment.course, req.user);

  await AssignmentSubmission.deleteMany({ assignment: id });
  await Assignment.findByIdAndDelete(id);

  res.json(new ApiResponse(200, null, 'Assignment deleted.'));
});

const getAssignments = asyncHandler(async (req, res) => {
  const { courseId } = req.query;

  if (req.user.role === 'student') {
    const enrollments = await Enrollment.find({ student: req.user._id }).select('course');
    const courseIds = enrollments.map((e) => e.course);

    const filter = {
      course: courseId ? courseId : { $in: courseIds },
      isPublished: true,
    };
    if (courseId && !courseIds.some((c) => c.toString() === courseId)) {
      throw new ApiError(403, 'You are not enrolled in this course.');
    }

    const assignments = await Assignment.find(filter)
      .populate('course', 'title slug')
      .populate('trainer', 'name')
      .sort({ deadline: 1 })
      .lean();

    const submissions = await AssignmentSubmission.find({
      student: req.user._id,
      assignment: { $in: assignments.map((a) => a._id) },
    }).lean();
    const subMap = new Map(submissions.map((s) => [s.assignment.toString(), s]));

    const enriched = assignments.map((a) => ({
      ...a,
      submission: subMap.get(a._id.toString()) || null,
    }));

    return res.json(new ApiResponse(200, enriched));
  }

  // Trainer or Admin
  const filter = {};
  if (req.user.role === 'trainer') filter.trainer = req.user._id;
  if (courseId) filter.course = courseId;

  const assignments = await Assignment.find(filter)
    .populate('course', 'title slug')
    .sort({ createdAt: -1 })
    .lean();

  const counts = await AssignmentSubmission.aggregate([
    { $match: { assignment: { $in: assignments.map((a) => a._id) } } },
    {
      $group: {
        _id: '$assignment',
        totalSubmissions: { $sum: 1 },
        evaluatedCount: {
          $sum: { $cond: [{ $eq: ['$status', 'evaluated'] }, 1, 0] },
        },
      },
    },
  ]);
  const countMap = new Map(counts.map((c) => [c._id.toString(), c]));

  const data = assignments.map((a) => {
    const c = countMap.get(a._id.toString());
    return {
      ...a,
      totalSubmissions: c?.totalSubmissions || 0,
      evaluatedCount: c?.evaluatedCount || 0,
    };
  });

  res.json(new ApiResponse(200, data));
});

const submitAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id).populate('course', 'title');
  if (!assignment) throw new ApiError(404, 'Assignment not found.');

  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: assignment.course._id,
  });
  if (!enrollment) {
    throw new ApiError(403, 'You must be enrolled in this course to submit.');
  }

  const { submissionText = '' } = req.body;
  let fileUrl = req.body.fileUrl || '';
  let fileName = req.body.fileName || '';

  if (req.file) {
    const uploaded = await uploadFile(req.file, 'submissions');
    fileUrl = uploaded.url;
    fileName = uploaded.originalName;
  }

  if (!submissionText.trim() && !fileUrl) {
    throw new ApiError(400, 'Please provide submission text or upload a file.');
  }

  const now = new Date();
  const isLate = now > new Date(assignment.deadline);

  const submission = await AssignmentSubmission.findOneAndUpdate(
    { assignment: assignment._id, student: req.user._id },
    {
      assignment: assignment._id,
      course: assignment.course._id,
      student: req.user._id,
      submissionText: submissionText.trim(),
      ...(fileUrl ? { fileUrl, fileName } : {}),
      submittedAt: now,
      isLate,
      status: 'submitted',
    },
    { upsert: true, new: true }
  );

  await createNotification({
    recipient: assignment.trainer,
    type: 'system',
    title: 'New Assignment Submission',
    message: `${req.user.name} submitted "${assignment.title}" in "${assignment.course.title}".`,
    link: '/trainer/assignments',
    metadata: { assignmentId: assignment._id, submissionId: submission._id },
  });

  res
    .status(201)
    .json(new ApiResponse(201, submission, 'Assignment submitted successfully.'));
});

const getAssignmentSubmissions = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id).populate('course', 'title trainer');
  if (!assignment) throw new ApiError(404, 'Assignment not found.');

  await verifyCourseOwner(assignment.course._id, req.user);

  const submissions = await AssignmentSubmission.find({ assignment: id })
    .populate('student', 'name email avatar')
    .sort({ submittedAt: -1 })
    .lean();

  res.json(new ApiResponse(200, { assignment, submissions }));
});

const evaluateSubmission = asyncHandler(async (req, res) => {
  const { id } = req.params; // submission id or assignment id with studentId
  const { marks, feedback = '', submissionId } = req.body;

  const submission = await AssignmentSubmission.findById(submissionId || id)
    .populate('assignment')
    .populate('course', 'title trainer');

  if (!submission) {
    throw new ApiError(404, 'Submission not found.');
  }

  await verifyCourseOwner(submission.course._id, req.user);

  const numericMarks = Number(marks);
  if (
    Number.isNaN(numericMarks) ||
    numericMarks < 0 ||
    numericMarks > submission.assignment.maxMarks
  ) {
    throw new ApiError(
      400,
      `Marks must be between 0 and ${submission.assignment.maxMarks}.`
    );
  }

  submission.marks = numericMarks;
  submission.feedback = feedback.trim();
  submission.status = 'evaluated';
  submission.evaluatedBy = req.user._id;
  submission.evaluatedAt = new Date();
  await submission.save();

  await createNotification({
    recipient: submission.student,
    type: 'assignment_evaluated',
    title: 'Assignment Evaluated',
    message: `Your submission for "${submission.assignment.title}" received ${numericMarks}/${submission.assignment.maxMarks}.`,
    link: '/student/assignments',
    metadata: { assignmentId: submission.assignment._id, marks: numericMarks },
  });

  res.json(new ApiResponse(200, submission, 'Submission evaluated successfully.'));
});

module.exports = {
  createAssignment,
  updateAssignment,
  deleteAssignment,
  getAssignments,
  submitAssignment,
  getAssignmentSubmissions,
  evaluateSubmission,
};

