const Certificate = require('../models/Certificate');
const Enrollment = require('../models/Enrollment');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const {
  checkEligibility,
  requestCertificateIfEligible,
  streamCertificatePDF,
} = require('../services/certificateService');

const sanitizeCertificateForStudent = (cert) => {
  const obj = cert.toObject ? cert.toObject() : { ...cert };
  if (obj.status !== 'approved') {
    obj.certificateId = null;
  }
  return obj;
};

const getMyCertificates = asyncHandler(async (req, res) => {
  const certificates = await Certificate.find({ student: req.user._id })
    .populate('course', 'title slug thumbnail level')
    .sort({ createdAt: -1 })
    .lean();

  const safeCertificates = certificates.map(sanitizeCertificateForStudent);
  res.json(new ApiResponse(200, safeCertificates));
});

const getEligibleCourses = asyncHandler(async (req, res) => {
  const enrollments = await Enrollment.find({
    student: req.user._id,
    $or: [{ status: 'completed' }, { progress: 100 }],
  })
    .populate('course', 'title slug thumbnail level trainer')
    .lean();

  const existingCerts = await Certificate.find({ student: req.user._id }).lean();
  const certByCourse = new Map(existingCerts.map((c) => [c.course.toString(), c]));

  const results = [];
  for (const enr of enrollments) {
    if (!enr.course) continue;
    const courseId = enr.course._id.toString();
    const existing = certByCourse.get(courseId);
    if (existing && (existing.status === 'pending' || existing.status === 'approved')) {
      continue;
    }
    const elig = await checkEligibility(req.user._id, enr.course._id);
    results.push({
      course: enr.course,
      completedAt: enr.completedAt || enr.updatedAt,
      eligible: elig.eligible,
      reason: elig.reason || null,
      previousStatus: existing?.status || null,
      rejectionReason: existing?.rejectionReason || '',
    });
  }

  res.json(new ApiResponse(200, results));
});

const requestCertificate = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const result = await requestCertificateIfEligible(req.user._id, courseId);

  if (!result.eligible || !result.certificate) {
    throw new ApiError(
      400,
      result.reason || 'You have not met all certificate requirements yet.'
    );
  }

  const safeCert = sanitizeCertificateForStudent(result.certificate);

  res
    .status(result.requested ? 201 : 200)
    .json(
      new ApiResponse(
        result.requested ? 201 : 200,
        safeCert,
        result.message || 'Certificate request submitted! Waiting for admin confirmation.'
      )
    );
});

const downloadCertificate = asyncHandler(async (req, res) => {
  const { certificateId } = req.params;
  const inline = req.query.mode === 'view';
  const certificate = await Certificate.findOne({ certificateId });
  if (!certificate) {
    throw new ApiError(404, 'Certificate not found.');
  }

  const isOwner = certificate.student.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  const isTrainer = certificate.trainer.toString() === req.user._id.toString();

  if (!isOwner && !isAdmin && !isTrainer) {
    throw new ApiError(403, 'Not authorized to access this certificate.');
  }

  if (certificate.status !== 'approved' && !isAdmin) {
    throw new ApiError(
      403,
      'Certificate is pending admin confirmation. Viewing and downloading are only enabled once approved by an administrator.'
    );
  }

  streamCertificatePDF(certificate, res, { inline });
});

const verifyCertificate = asyncHandler(async (req, res) => {
  const { certificateId } = req.params;
  const certificate = await Certificate.findOne({
    certificateId: certificateId.trim(),
    status: 'approved',
  })
    .populate('course', 'title slug level duration')
    .lean();

  if (!certificate) {
    throw new ApiError(404, 'Certificate ID not found, invalid, or not yet confirmed.');
  }

  // Public verification intentionally omits private student contact details
  res.json(
    new ApiResponse(200, {
      valid: true,
      certificateId: certificate.certificateId,
      studentName: certificate.studentName,
      courseTitle: certificate.courseTitle,
      trainerName: certificate.trainerName,
      completionDate: certificate.completionDate,
      approvedAt: certificate.approvedAt,
      platformName: certificate.platformName,
      courseSlug: certificate.course?.slug || '',
    })
  );
});

module.exports = {
  getMyCertificates,
  getEligibleCourses,
  requestCertificate,
  downloadCertificate,
  verifyCertificate,
};

