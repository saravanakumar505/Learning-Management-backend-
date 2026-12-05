const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const QuizAttempt = require('../models/QuizAttempt');
const Certificate = require('../models/Certificate');
const Course = require('../models/Course');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const getStudentDashboard = asyncHandler(async (req, res) => {
  const studentId = req.user._id;

  const enrollments = await Enrollment.find({ student: studentId })
    .populate({
      path: 'course',
      populate: [
        { path: 'trainer', select: 'name avatar' },
        { path: 'category', select: 'name slug' },
      ],
    })
    .sort({ updatedAt: -1 })
    .lean();

  const validEnrollments = enrollments.filter((e) => Boolean(e.course));
  const enrolledCourseIds = validEnrollments.map((e) => e.course._id);

  const [
    completedProgress,
    upcomingAssignments,
    submissions,
    recentQuizAttempts,
    certificatesCount,
    recommendedCourses,
  ] = await Promise.all([
    LessonProgress.find({ student: studentId, isCompleted: true })
      .populate('lesson', 'duration title')
      .populate('course', 'title')
      .sort({ completedAt: -1 })
      .lean(),
    Assignment.find({
      course: { $in: enrolledCourseIds },
      isPublished: true,
      deadline: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    })
      .populate('course', 'title')
      .sort({ deadline: 1 })
      .limit(6)
      .lean(),
    AssignmentSubmission.find({ student: studentId }).lean(),
    QuizAttempt.find({ student: studentId })
      .populate('quiz', 'title')
      .populate('course', 'title')
      .sort({ submittedAt: -1 })
      .limit(5)
      .lean(),
    Certificate.countDocuments({ student: studentId, status: 'approved' }),
    Course.find({
      status: 'published',
      _id: { $nin: enrolledCourseIds },
    })
      .populate('trainer', 'name avatar')
      .populate('category', 'name slug')
      .sort({ averageRating: -1, enrollmentCount: -1 })
      .limit(4)
      .lean(),
  ]);

  const totalMinutes = completedProgress.reduce(
    (sum, p) => sum + (p.lesson?.duration || 0),
    0
  );
  const totalLearningHours = Math.round((totalMinutes / 60) * 10) / 10;

  const completedCourses = validEnrollments.filter(
    (e) => e.status === 'completed' || e.progress === 100
  ).length;
  const inProgressCourses = validEnrollments.length - completedCourses;

  const subMap = new Map(submissions.map((s) => [s.assignment.toString(), s]));
  const formattedAssignments = upcomingAssignments.map((a) => ({
    ...a,
    submitted: subMap.has(a._id.toString()),
    submission: subMap.get(a._id.toString()) || null,
  }));

  const progressChart = validEnrollments.slice(0, 6).map((e) => ({
    name:
      e.course.title.length > 22
        ? `${e.course.title.slice(0, 22)}...`
        : e.course.title,
    progress: e.progress || 0,
    completedLessons: e.completedLessonsCount || 0,
    totalLessons: e.totalLessonsCount || e.course.totalLessons || 0,
  }));

  const recentActivity = [
    ...completedProgress.slice(0, 5).map((p) => ({
      type: 'lesson',
      title: `Completed "${p.lesson?.title || 'Lesson'}"`,
      subtitle: p.course?.title || '',
      date: p.completedAt || p.updatedAt,
    })),
    ...recentQuizAttempts.slice(0, 5).map((q) => ({
      type: 'quiz',
      title: `${q.passed ? 'Passed' : 'Attempted'} "${q.quiz?.title || 'Quiz'}" (${q.percentage}%)`,
      subtitle: q.course?.title || '',
      date: q.submittedAt,
    })),
  ]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 8);

  res.json(
    new ApiResponse(200, {
      stats: {
        totalEnrolled: validEnrollments.length,
        inProgress: inProgressCourses,
        completed: completedCourses,
        totalLearningHours,
        certificatesCount,
      },
      enrollments: validEnrollments,
      upcomingAssignments: formattedAssignments,
      progressChart,
      recentActivity,
      recommendedCourses,
    })
  );
});

const getStudentLearningHistory = asyncHandler(async (req, res) => {
  const studentId = req.user._id;
  const [lessonLogs, quizLogs, submissionLogs] = await Promise.all([
    LessonProgress.find({ student: studentId, isCompleted: true })
      .populate('lesson', 'title duration type')
      .populate('course', 'title slug')
      .sort({ completedAt: -1 })
      .limit(50)
      .lean(),
    QuizAttempt.find({ student: studentId })
      .populate('quiz', 'title passingPercentage')
      .populate('course', 'title slug')
      .sort({ submittedAt: -1 })
      .limit(30)
      .lean(),
    AssignmentSubmission.find({ student: studentId })
      .populate('assignment', 'title maxMarks')
      .populate('course', 'title slug')
      .sort({ submittedAt: -1 })
      .limit(30)
      .lean(),
  ]);

  res.json(
    new ApiResponse(200, {
      lessonLogs,
      quizLogs,
      submissionLogs,
    })
  );
});

module.exports = {
  getStudentDashboard,
  getStudentLearningHistory,
};

