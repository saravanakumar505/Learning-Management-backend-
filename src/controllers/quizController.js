const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../services/notificationService');
const { checkEligibility } = require('../services/certificateService');

const verifyCourseOwner = async (courseId, user) => {
  const course = await Course.findById(courseId);
  if (!course) throw new ApiError(404, 'Course not found.');
  if (course.trainer.toString() !== user._id.toString() && user.role !== 'admin') {
    throw new ApiError(403, 'Not authorized to manage quizzes for this course.');
  }
  return course;
};

const createQuiz = asyncHandler(async (req, res) => {
  const {
    course,
    section,
    title,
    description,
    timeLimit,
    passingPercentage,
    maxAttempts,
    showCorrectAnswers,
    isRequired,
    isPublished,
    questions,
  } = req.body;

  await verifyCourseOwner(course, req.user);

  if (!title || !Array.isArray(questions) || questions.length === 0) {
    throw new ApiError(400, 'Quiz title and at least one question are required.');
  }

  const quiz = await Quiz.create({
    course,
    section: section || null,
    trainer: req.user._id,
    title,
    description: description || '',
    timeLimit: Number(timeLimit) || 15,
    passingPercentage: Number(passingPercentage) || 60,
    maxAttempts: Number(maxAttempts) || 3,
    showCorrectAnswers: showCorrectAnswers !== undefined ? Boolean(showCorrectAnswers) : true,
    isRequired: isRequired !== undefined ? Boolean(isRequired) : true,
    isPublished: isPublished !== undefined ? Boolean(isPublished) : true,
    questions,
  });

  res.status(201).json(new ApiResponse(201, quiz, 'Quiz created successfully.'));
});

const updateQuiz = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const quiz = await Quiz.findById(id);
  if (!quiz) throw new ApiError(404, 'Quiz not found.');

  await verifyCourseOwner(quiz.course, req.user);

  const fields = [
    'title',
    'description',
    'section',
    'timeLimit',
    'passingPercentage',
    'maxAttempts',
    'showCorrectAnswers',
    'isRequired',
    'isPublished',
    'questions',
  ];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) quiz[f] = req.body[f];
  });

  await quiz.save();
  res.json(new ApiResponse(200, quiz, 'Quiz updated successfully.'));
});

const deleteQuiz = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const quiz = await Quiz.findById(id);
  if (!quiz) throw new ApiError(404, 'Quiz not found.');

  await verifyCourseOwner(quiz.course, req.user);

  await QuizAttempt.deleteMany({ quiz: quiz._id });
  await Quiz.findByIdAndDelete(quiz._id);

  res.json(new ApiResponse(200, null, 'Quiz deleted successfully.'));
});

const getQuizzes = asyncHandler(async (req, res) => {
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

    const quizzes = await Quiz.find(filter)
      .populate('course', 'title slug thumbnail')
      .select('-questions.correctAnswers -questions.explanation')
      .sort({ createdAt: -1 })
      .lean();

    const attempts = await QuizAttempt.find({
      student: req.user._id,
      quiz: { $in: quizzes.map((q) => q._id) },
    })
      .sort({ createdAt: -1 })
      .lean();

    const enriched = quizzes.map((q) => {
      const qAttempts = attempts.filter((a) => a.quiz.toString() === q._id.toString());
      const best = qAttempts.reduce(
        (b, c) => (!b || c.percentage > b.percentage ? c : b),
        null
      );
      return {
        ...q,
        questionCount: q.questions?.length || 0,
        attemptsUsed: qAttempts.length,
        bestScore: best ? best.percentage : null,
        passed: qAttempts.some((a) => a.passed),
        lastAttempt: qAttempts[0] || null,
      };
    });

    return res.json(new ApiResponse(200, enriched));
  }

  // Trainer or Admin
  const filter = {};
  if (req.user.role === 'trainer') {
    filter.trainer = req.user._id;
  }
  if (courseId) {
    filter.course = courseId;
  }

  const quizzes = await Quiz.find(filter)
    .populate('course', 'title slug')
    .sort({ createdAt: -1 })
    .lean();

  const attemptStats = await QuizAttempt.aggregate([
    { $match: { quiz: { $in: quizzes.map((q) => q._id) } } },
    {
      $group: {
        _id: '$quiz',
        totalAttempts: { $sum: 1 },
        avgPercentage: { $avg: '$percentage' },
        passCount: { $sum: { $cond: ['$passed', 1, 0] } },
      },
    },
  ]);
  const statsMap = new Map(attemptStats.map((s) => [s._id.toString(), s]));

  const data = quizzes.map((q) => {
    const stat = statsMap.get(q._id.toString());
    return {
      ...q,
      questionCount: q.questions?.length || 0,
      totalAttempts: stat?.totalAttempts || 0,
      avgPercentage: stat ? Math.round(stat.avgPercentage) : 0,
      passRate:
        stat && stat.totalAttempts > 0
          ? Math.round((stat.passCount / stat.totalAttempts) * 100)
          : 0,
    };
  });

  res.json(new ApiResponse(200, data));
});

const getQuizById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const quiz = await Quiz.findById(id).populate('course', 'title trainer');
  if (!quiz) throw new ApiError(404, 'Quiz not found.');

  const isOwner = quiz.trainer.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';

  if (isOwner || isAdmin) {
    return res.json(new ApiResponse(200, quiz));
  }

  // Student must be enrolled and NEVER receive correctAnswers before submitting!
  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: quiz.course._id,
  });
  if (!enrollment) {
    throw new ApiError(403, 'You must be enrolled in this course to take the quiz.');
  }

  const attempts = await QuizAttempt.find({
    quiz: quiz._id,
    student: req.user._id,
  }).sort({ attemptNumber: -1 });

  const safeQuiz = quiz.toObject();
  safeQuiz.questions = safeQuiz.questions.map((q) => ({
    _id: q._id,
    questionText: q.questionText,
    type: q.type,
    options: q.options,
    marks: q.marks,
  }));

  res.json(
    new ApiResponse(200, {
      quiz: safeQuiz,
      attemptsUsed: attempts.length,
      attemptsRemaining: Math.max(0, quiz.maxAttempts - attempts.length),
      previousAttempts: attempts,
    })
  );
});

const submitQuiz = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { answers = [], startedAt, timeTakenSeconds = 0 } = req.body;

  const quiz = await Quiz.findById(id).populate('course', 'title');
  if (!quiz) throw new ApiError(404, 'Quiz not found.');

  const enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: quiz.course._id,
  });
  if (!enrollment) {
    throw new ApiError(403, 'You must be enrolled in this course to submit this quiz.');
  }

  const priorAttempts = await QuizAttempt.countDocuments({
    quiz: quiz._id,
    student: req.user._id,
  });

  if (priorAttempts >= quiz.maxAttempts) {
    throw new ApiError(
      400,
      `Maximum attempts (${quiz.maxAttempts}) reached for this quiz.`
    );
  }

  const answerMap = new Map();
  if (Array.isArray(answers)) {
    answers.forEach((a) => {
      if (a && a.questionId) {
        const selected = Array.isArray(a.selectedOptions)
          ? [...new Set(a.selectedOptions.map(Number))].sort((x, y) => x - y)
          : [];
        answerMap.set(a.questionId.toString(), selected);
      }
    });
  }

  let score = 0;
  let totalMarks = 0;
  const gradedAnswers = [];
  const reviewBreakdown = [];

  for (const q of quiz.questions) {
    const qMarks = q.marks || 1;
    totalMarks += qMarks;

    const selected = answerMap.get(q._id.toString()) || [];
    const expected = [...q.correctAnswers].map(Number).sort((x, y) => x - y);

    const isCorrect =
      selected.length === expected.length &&
      selected.every((val, idx) => val === expected[idx]);

    const marksAwarded = isCorrect ? qMarks : 0;
    score += marksAwarded;

    gradedAnswers.push({
      questionId: q._id,
      selectedOptions: selected,
      isCorrect,
      marksAwarded,
    });

    reviewBreakdown.push({
      questionId: q._id,
      questionText: q.questionText,
      options: q.options,
      selectedOptions: selected,
      isCorrect,
      marksAwarded,
      maxMarks: qMarks,
      ...(quiz.showCorrectAnswers
        ? { correctAnswers: expected, explanation: q.explanation }
        : {}),
    });
  }

  const percentage =
    totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
  const passed = percentage >= quiz.passingPercentage;

  const attempt = await QuizAttempt.create({
    quiz: quiz._id,
    course: quiz.course._id,
    student: req.user._id,
    attemptNumber: priorAttempts + 1,
    answers: gradedAnswers,
    score,
    totalMarks,
    percentage,
    passed,
    startedAt: startedAt ? new Date(startedAt) : new Date(),
    submittedAt: new Date(),
    timeTakenSeconds: Number(timeTakenSeconds) || 0,
  });

  await createNotification({
    recipient: req.user._id,
    type: 'quiz_result',
    title: passed ? 'Quiz Passed!' : 'Quiz Result Available',
    message: `You scored ${percentage}% (${score}/${totalMarks}) on "${quiz.title}".`,
    link: '/student/quizzes',
    metadata: { quizId: quiz._id, attemptId: attempt._id, passed },
  });

  // Check whether passing this quiz makes the student eligible to request a certificate
  let certificateEligible = false;
  if (passed) {
    const elig = await checkEligibility(req.user._id, quiz.course._id);
    certificateEligible = Boolean(elig?.eligible);
  }

  res.status(201).json(
    new ApiResponse(
      201,
      {
        attempt,
        breakdown: reviewBreakdown,
        showCorrectAnswers: quiz.showCorrectAnswers,
        attemptsRemaining: Math.max(0, quiz.maxAttempts - (priorAttempts + 1)),
        certificateEligible,
      },
      passed
        ? `Congratulations! You passed with ${percentage}%.`
        : `You scored ${percentage}%. Passing mark is ${quiz.passingPercentage}%.`
    )
  );
});

const getQuizResults = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const quiz = await Quiz.findById(id).populate('course', 'title trainer');
  if (!quiz) throw new ApiError(404, 'Quiz not found.');

  const isOwner = quiz.trainer.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';

  const filter = { quiz: quiz._id };
  if (!isOwner && !isAdmin) {
    filter.student = req.user._id;
  }

  const attempts = await QuizAttempt.find(filter)
    .populate('student', 'name email avatar')
    .sort({ createdAt: -1 })
    .lean();

  res.json(new ApiResponse(200, { quizTitle: quiz.title, attempts }));
});

module.exports = {
  createQuiz,
  updateQuiz,
  deleteQuiz,
  getQuizzes,
  getQuizById,
  submitQuiz,
  getQuizResults,
};

