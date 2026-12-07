const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const Certificate = require('../models/Certificate');
const Enrollment = require('../models/Enrollment');
const Lesson = require('../models/Lesson');
const LessonProgress = require('../models/LessonProgress');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Course = require('../models/Course');
const User = require('../models/User');
const { createNotification, createBulkNotifications } = require('./notificationService');

const generateCertificateCode = () => {
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `LF-${year}-${rand}`;
};

const checkEligibility = async (studentId, courseId) => {
  const enrollment = await Enrollment.findOne({
    student: studentId,
    course: courseId,
  });

  if (!enrollment) {
    return { eligible: false, reason: 'You are not enrolled in this course.' };
  }

  const totalLessons = await Lesson.countDocuments({ course: courseId });
  const completedLessons = await LessonProgress.countDocuments({
    student: studentId,
    course: courseId,
    isCompleted: true,
  });

  if (totalLessons === 0) {
    return { eligible: false, reason: 'Course has no lessons yet.' };
  }

  if (completedLessons < totalLessons) {
    return {
      eligible: false,
      reason: `Complete all lessons first (${completedLessons}/${totalLessons} completed).`,
    };
  }

  const requiredQuizzes = await Quiz.find({
    course: courseId,
    isPublished: true,
    isRequired: true,
  }).select('_id title');

  for (const quiz of requiredQuizzes) {
    const passedAttempt = await QuizAttempt.findOne({
      quiz: quiz._id,
      student: studentId,
      passed: true,
    });
    if (!passedAttempt) {
      return {
        eligible: false,
        reason: `You must pass the required quiz: "${quiz.title}".`,
      };
    }
  }

  return { eligible: true, enrollment };
};

const notifyAdminsOfCertificateRequest = async (studentName, courseTitle, certificateDoc) => {
  const admins = await User.find({ role: 'admin', status: 'active' }).select('_id').lean();
  if (admins.length > 0) {
    await createBulkNotifications(
      admins.map((a) => a._id),
      {
        type: 'certificate_requested',
        title: 'New Certificate Request',
        message: `${studentName} requested a completion certificate for "${courseTitle}".`,
        link: '/admin/certificates',
        metadata: { certificateRecordId: certificateDoc._id, courseId: certificateDoc.course },
      }
    );
  }
};

const requestCertificateIfEligible = async (studentId, courseId) => {
  const existing = await Certificate.findOne({
    student: studentId,
    course: courseId,
  });

  if (existing) {
    if (existing.status === 'approved') {
      return {
        certificate: existing,
        requested: false,
        eligible: true,
        status: 'approved',
        message: 'Your certificate has already been confirmed by admin.',
      };
    }
    if (existing.status === 'pending') {
      return {
        certificate: existing,
        requested: false,
        eligible: true,
        status: 'pending',
        message: 'Certificate request is already pending admin confirmation.',
      };
    }

    // Rejected previously — allow student to re-request if eligible
    const recheck = await checkEligibility(studentId, courseId);
    if (!recheck.eligible) {
      return { certificate: null, requested: false, eligible: false, reason: recheck.reason };
    }

    existing.status = 'pending';
    existing.requestedAt = new Date();
    existing.rejectionReason = '';
    existing.approvedBy = null;
    existing.approvedAt = null;
    await existing.save();

    await Promise.all([
      notifyAdminsOfCertificateRequest(existing.studentName, existing.courseTitle, existing),
      createNotification({
        recipient: studentId,
        type: 'certificate_requested',
        title: 'Certificate Request Resubmitted',
        message: `Your certificate request for "${existing.courseTitle}" has been resubmitted for admin confirmation.`,
        link: '/student/certificates',
        metadata: { certificateRecordId: existing._id, courseId },
      }),
    ]);

    return {
      certificate: existing,
      requested: true,
      eligible: true,
      status: 'pending',
      message: 'Certificate request resubmitted for admin confirmation.',
    };
  }

  const check = await checkEligibility(studentId, courseId);
  if (!check.eligible) {
    return { certificate: null, requested: false, eligible: false, reason: check.reason };
  }

  const [student, course] = await Promise.all([
    User.findById(studentId).select('name'),
    Course.findById(courseId).populate('trainer', 'name'),
  ]);

  if (!student || !course) {
    return { certificate: null, requested: false, eligible: false, reason: 'Course or student not found.' };
  }

  if (check.enrollment.status !== 'completed') {
    check.enrollment.status = 'completed';
    check.enrollment.progress = 100;
    check.enrollment.completedAt = check.enrollment.completedAt || new Date();
    await check.enrollment.save();
  }

  const certificate = await Certificate.create({
    certificateId: generateCertificateCode(),
    student: studentId,
    course: courseId,
    trainer: course.trainer._id,
    studentName: student.name,
    courseTitle: course.title,
    trainerName: course.trainer.name,
    completionDate: check.enrollment.completedAt || new Date(),
    platformName: process.env.PLATFORM_NAME || 'LearnForge',
    status: 'pending',
    requestedAt: new Date(),
  });

  await Promise.all([
    notifyAdminsOfCertificateRequest(student.name, course.title, certificate),
    createNotification({
      recipient: studentId,
      type: 'certificate_requested',
      title: 'Certificate Request Submitted',
      message: `Your certificate request for "${course.title}" is pending admin confirmation. You will be notified once approved.`,
      link: '/student/certificates',
      metadata: { certificateRecordId: certificate._id, courseId },
    }),
  ]);

  return {
    certificate,
    requested: true,
    eligible: true,
    status: 'pending',
    message: 'Certificate request submitted! Waiting for admin confirmation.',
  };
};

const streamCertificatePDF = (certificate, res, { inline = false } = {}) => {
  const doc = new PDFDocument({
    layout: 'landscape',
    size: 'A4',
    margin: 40,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${certificate.certificateId}.pdf"`
  );

  doc.pipe(res);

  const width = doc.page.width;
  const height = doc.page.height;

  // Clean border frame
  doc.rect(24, 24, width - 48, height - 48).lineWidth(3).stroke('#4f46e5');
  doc.rect(34, 34, width - 68, height - 68).lineWidth(1).stroke('#c7d2fe');

  // Header brand
  doc
    .fillColor('#4f46e5')
    .font('Helvetica-Bold')
    .fontSize(22)
    .text(certificate.platformName.toUpperCase(), 0, 72, {
      align: 'center',
      characterSpacing: 3,
    });

  doc
    .fillColor('#64748b')
    .font('Helvetica')
    .fontSize(12)
    .text('OFFICIAL CERTIFICATE OF COMPLETION', 0, 106, {
      align: 'center',
      characterSpacing: 2,
    });

  // Divider line
  doc
    .moveTo(width / 2 - 80, 134)
    .lineTo(width / 2 + 80, 134)
    .lineWidth(2)
    .stroke('#4f46e5');

  // Recipient
  doc
    .fillColor('#475569')
    .font('Helvetica')
    .fontSize(14)
    .text('This certifies that', 0, 165, { align: 'center' });

  doc
    .fillColor('#0f172a')
    .font('Helvetica-Bold')
    .fontSize(36)
    .text(certificate.studentName, 60, 198, { align: 'center', width: width - 120 });

  doc
    .fillColor('#475569')
    .font('Helvetica')
    .fontSize(14)
    .text('has successfully completed all coursework and assessments for', 0, 255, {
      align: 'center',
    });

  doc
    .fillColor('#1e1b4b')
    .font('Helvetica-Bold')
    .fontSize(24)
    .text(certificate.courseTitle, 70, 290, {
      align: 'center',
      width: width - 140,
    });

  // Completion date
  const formattedDate = new Date(certificate.completionDate).toLocaleDateString(
    'en-US',
    { year: 'numeric', month: 'long', day: 'numeric' }
  );

  doc
    .fillColor('#64748b')
    .font('Helvetica')
    .fontSize(12)
    .text(`Completed on ${formattedDate}`, 0, 355, { align: 'center' });

  // Signatures block
  const sigY = height - 140;
  doc.moveTo(110, sigY).lineTo(310, sigY).lineWidth(1).stroke('#94a3b8');
  doc
    .fillColor('#0f172a')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text(certificate.trainerName, 110, sigY + 8, { width: 200, align: 'center' });
  doc
    .fillColor('#64748b')
    .font('Helvetica')
    .fontSize(10)
    .text('Course Instructor', 110, sigY + 26, { width: 200, align: 'center' });

  doc
    .moveTo(width - 310, sigY)
    .lineTo(width - 110, sigY)
    .lineWidth(1)
    .stroke('#94a3b8');
  doc
    .fillColor('#0f172a')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text(certificate.platformName, width - 310, sigY + 8, {
      width: 200,
      align: 'center',
    });
  doc
    .fillColor('#64748b')
    .font('Helvetica')
    .fontSize(10)
    .text('Academic Verification Board', width - 310, sigY + 26, {
      width: 200,
      align: 'center',
    });

  // Verification footer
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
  const verifyUrl = `${clientUrl}/verify-certificate/${certificate.certificateId}`;

  doc
    .fillColor('#64748b')
    .font('Helvetica')
    .fontSize(9.5)
    .text(
      `Certificate ID: ${certificate.certificateId}   |   Verify at: ${verifyUrl}`,
      0,
      height - 68,
      { align: 'center' }
    );

  doc.end();
};

module.exports = {
  checkEligibility,
  requestCertificateIfEligible,
  streamCertificatePDF,
  generateCertificateCode,
};

