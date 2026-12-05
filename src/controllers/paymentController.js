const crypto = require('crypto');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Lesson = require('../models/Lesson');
const Payment = require('../models/Payment');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const {
  getRazorpay,
  isRazorpayConfigured,
  getRazorpayKeyId,
  getRazorpaySecret,
  verifyRazorpaySignature,
} = require('../config/razorpay');
const { createNotification } = require('../services/notificationService');

const createOrder = asyncHandler(async (req, res) => {
  const { courseId } = req.body;
  const course = await Course.findById(courseId);

  if (!course || course.status !== 'published') {
    throw new ApiError(404, 'Course is not available for purchase.');
  }

  if (course.trainer.toString() === req.user._id.toString()) {
    throw new ApiError(400, 'You cannot purchase your own course.');
  }

  const existingEnrollment = await Enrollment.findOne({
    student: req.user._id,
    course: course._id,
  });
  if (existingEnrollment) {
    throw new ApiError(409, 'You are already enrolled in this course.');
  }

  if (course.price <= 0) {
    throw new ApiError(400, 'This course is free. Enroll directly without payment.');
  }

  const amountPaise = Math.round(course.price * 100);
  const currency = 'INR';
  let razorpayOrderId;
  let testMode = !isRazorpayConfigured;

  if (isRazorpayConfigured) {
    const razorpay = getRazorpay();
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency,
      receipt: `rcpt_${Date.now()}_${course._id.toString().slice(-4)}`,
      notes: {
        courseId: course._id.toString(),
        studentId: req.user._id.toString(),
      },
    });
    razorpayOrderId = order.id;
  } else {
    razorpayOrderId = `order_test_${crypto.randomBytes(6).toString('hex')}`;
  }

  const payment = await Payment.create({
    student: req.user._id,
    course: course._id,
    trainer: course.trainer,
    amount: course.price,
    currency,
    gateway: 'razorpay',
    razorpayOrderId,
    status: 'created',
  });

  // In test/sandbox mode without live Razorpay credentials, return a test payment helper token
  let demoCheckoutPayload = null;
  if (testMode) {
    const mockPaymentId = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
    const mockSignature = crypto
      .createHmac('sha256', getRazorpaySecret())
      .update(`${razorpayOrderId}|${mockPaymentId}`)
      .digest('hex');
    demoCheckoutPayload = {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: mockPaymentId,
      razorpay_signature: mockSignature,
    };
  }

  res.status(201).json(
    new ApiResponse(
      201,
      {
        orderId: razorpayOrderId,
        amount: amountPaise,
        displayAmount: course.price,
        currency,
        keyId: getRazorpayKeyId(),
        testMode,
        paymentRecordId: payment._id,
        courseTitle: course.title,
        demoCheckoutPayload,
      },
      'Payment order created.'
    )
  );
});

const verifyPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    throw new ApiError(400, 'Missing payment verification parameters.');
  }

  const payment = await Payment.findOne({
    razorpayOrderId: razorpay_order_id,
    student: req.user._id,
  });

  if (!payment) {
    throw new ApiError(404, 'Payment order not found.');
  }

  if (payment.status === 'paid') {
    const existingEnrollment = await Enrollment.findOne({
      student: req.user._id,
      course: payment.course,
    });
    return res.json(
      new ApiResponse(
        200,
        { payment, enrollment: existingEnrollment },
        'Payment already verified.'
      )
    );
  }

  const isValid = verifyRazorpaySignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
  });

  if (!isValid) {
    payment.status = 'failed';
    await payment.save();
    throw new ApiError(400, 'Payment signature verification failed.');
  }

  payment.razorpayPaymentId = razorpay_payment_id;
  payment.razorpaySignature = razorpay_signature;
  payment.status = 'paid';
  payment.paidAt = new Date();
  await payment.save();

  const course = await Course.findById(payment.course).populate('trainer', 'name');
  const totalLessons = await Lesson.countDocuments({ course: payment.course });

  let enrollment = await Enrollment.findOne({
    student: req.user._id,
    course: payment.course,
  });

  if (!enrollment) {
    enrollment = await Enrollment.create({
      student: req.user._id,
      course: payment.course,
      totalLessonsCount: totalLessons,
      payment: payment._id,
      status: 'active',
      progress: 0,
    });
    await Course.findByIdAndUpdate(payment.course, {
      $inc: { enrollmentCount: 1 },
    });
  }

  await Promise.all([
    createNotification({
      recipient: req.user._id,
      type: 'enrollment',
      title: 'Payment Successful & Enrolled',
      message: `Payment received for "${course.title}". You now have full course access!`,
      link: `/learn/${course._id}`,
    }),
    createNotification({
      recipient: course.trainer._id,
      type: 'enrollment',
      title: 'New Paid Enrollment',
      message: `${req.user.name} purchased and enrolled in "${course.title}".`,
      link: '/trainer/earnings',
    }),
  ]);

  res.json(
    new ApiResponse(
      200,
      { payment, enrollment },
      'Payment verified and enrollment activated!'
    )
  );
});

const getMyPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ student: req.user._id })
    .populate('course', 'title slug thumbnail')
    .sort({ createdAt: -1 })
    .lean();

  res.json(new ApiResponse(200, payments));
});

module.exports = {
  createOrder,
  verifyPayment,
  getMyPayments,
};

