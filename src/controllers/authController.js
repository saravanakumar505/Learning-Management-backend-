const crypto = require('crypto');
const User = require('../models/User');
const Course = require('../models/Course');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  getRefreshCookieOptions,
} = require('../utils/jwt');
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
} = require('../services/emailService');
const { uploadFile } = require('../services/uploadService');
const { createBulkNotifications } = require('../services/notificationService');

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const register = asyncHandler(async (req, res) => {
  const { name, email, password, applyAsTrainer, expertise, experienceYears, portfolioUrl } =
    req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const rawVerifyToken = crypto.randomBytes(32).toString('hex');

  const userData = {
    name,
    email: email.toLowerCase(),
    password,
    role: 'student',
    isEmailVerified: false,
    emailVerificationToken: hashToken(rawVerifyToken),
    emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
  };

  if (applyAsTrainer) {
    userData.trainerApplication = {
      status: 'pending',
      expertise: expertise || '',
      experienceYears: experienceYears || 0,
      portfolioUrl: portfolioUrl || '',
      appliedAt: new Date(),
    };
  }

  const user = await User.create(userData);

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  user.refreshTokenHash = hashToken(refreshToken);
  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  await sendVerificationEmail(user, rawVerifyToken);

  if (applyAsTrainer) {
    const admins = await User.find({ role: 'admin', status: 'active' }).select('_id');
    await createBulkNotifications(
      admins.map((a) => a._id),
      {
        type: 'system',
        title: 'New Trainer Application',
        message: `${user.name} applied to become a trainer.`,
        link: '/admin/trainers',
      }
    );
  }

  res.cookie('refreshToken', refreshToken, getRefreshCookieOptions(req));

  res.status(201).json(
    new ApiResponse(
      201,
      {
        user: user.toSafeJSON(),
        accessToken,
        ...(process.env.NODE_ENV !== 'production' ? { verificationToken: rawVerifyToken } : {}),
      },
      'Registration successful. Please verify your email address.'
    )
  );
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select(
    '+password +refreshTokenHash'
  );
  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }
  if (user.status === 'suspended') {
    throw new ApiError(403, 'Your account is suspended. Please contact support.');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  user.refreshTokenHash = hashToken(refreshToken);
  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  res.cookie('refreshToken', refreshToken, getRefreshCookieOptions(req));

  res.json(
    new ApiResponse(
      200,
      { user: user.toSafeJSON(), accessToken },
      'Logged in successfully.'
    )
  );
});

const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) {
    throw new ApiError(401, 'Refresh token missing.');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(token);
  } catch (_err) {
    throw new ApiError(401, 'Invalid or expired refresh token.');
  }

  const user = await User.findById(decoded.id).select('+refreshTokenHash');
  if (!user || user.status === 'suspended') {
    throw new ApiError(401, 'Account unavailable.');
  }

  if (!user.refreshTokenHash || user.refreshTokenHash !== hashToken(token)) {
    throw new ApiError(401, 'Session revoked. Please log in again.');
  }

  const accessToken = generateAccessToken(user);
  const newRefreshToken = generateRefreshToken(user);
  user.refreshTokenHash = hashToken(newRefreshToken);
  await user.save({ validateBeforeSave: false });

  res.cookie('refreshToken', newRefreshToken, getRefreshCookieOptions(req));

  res.json(
    new ApiResponse(
      200,
      { user: user.toSafeJSON(), accessToken },
      'Token refreshed.'
    )
  );
});

const logout = asyncHandler(async (req, res) => {
  if (req.user) {
    await User.findByIdAndUpdate(req.user._id, { $unset: { refreshTokenHash: 1 } });
  }
  res.clearCookie('refreshToken', {
    ...getRefreshCookieOptions(req),
    maxAge: 0,
  });
  res.json(new ApiResponse(200, null, 'Logged out successfully.'));
});

const verifyEmail = asyncHandler(async (req, res) => {
  const token = req.body.token || req.query.token;
  if (!token) {
    throw new ApiError(400, 'Verification token is required.');
  }

  const user = await User.findOne({
    emailVerificationToken: hashToken(token),
    emailVerificationExpires: { $gt: new Date() },
  }).select('+emailVerificationToken +emailVerificationExpires');

  if (!user) {
    throw new ApiError(400, 'Verification link is invalid or has expired.');
  }

  user.isEmailVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;
  await user.save({ validateBeforeSave: false });

  res.json(new ApiResponse(200, { verified: true }, 'Email verified successfully.'));
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });

  let rawResetToken;
  if (user) {
    rawResetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = hashToken(rawResetToken);
    user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save({ validateBeforeSave: false });
    await sendPasswordResetEmail(user, rawResetToken);
  }

  res.json(
    new ApiResponse(
      200,
      process.env.NODE_ENV !== 'production' && rawResetToken
        ? { resetToken: rawResetToken }
        : null,
      'If an account exists for that email, a password reset link has been sent.'
    )
  );
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;

  const user = await User.findOne({
    resetPasswordToken: hashToken(token),
    resetPasswordExpires: { $gt: new Date() },
  }).select('+resetPasswordToken +resetPasswordExpires +password');

  if (!user) {
    throw new ApiError(400, 'Password reset token is invalid or has expired.');
  }

  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  user.refreshTokenHash = undefined;
  await user.save();

  res.json(
    new ApiResponse(200, null, 'Password reset successfully. You can now log in.')
  );
});

const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate(
    'wishlist',
    'title slug thumbnail price averageRating level trainer'
  );
  res.json(new ApiResponse(200, user.toSafeJSON()));
});

const updateProfile = asyncHandler(async (req, res) => {
  const allowedFields = [
    'name',
    'headline',
    'bio',
    'phone',
    'location',
    'socialLinks',
    'notificationPreferences',
  ];

  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });

  res.json(new ApiResponse(200, user.toSafeJSON(), 'Profile updated successfully.'));
});

const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'Please upload an image file.');
  }
  const uploaded = await uploadFile(req.file, 'avatars');
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { avatar: uploaded.url },
    { new: true }
  );
  res.json(
    new ApiResponse(200, { avatar: uploaded.url, user: user.toSafeJSON() }, 'Avatar updated.')
  );
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+password');

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw new ApiError(400, 'Current password is incorrect.');
  }

  user.password = newPassword;
  await user.save();

  res.json(new ApiResponse(200, null, 'Password changed successfully.'));
});

const toggleWishlist = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const course = await Course.findById(courseId);
  if (!course) {
    throw new ApiError(404, 'Course not found.');
  }

  const user = await User.findById(req.user._id);
  const exists = user.wishlist.some((id) => id.toString() === courseId);

  if (exists) {
    user.wishlist = user.wishlist.filter((id) => id.toString() !== courseId);
  } else {
    user.wishlist.push(courseId);
  }
  await user.save({ validateBeforeSave: false });

  res.json(
    new ApiResponse(
      200,
      { wishlisted: !exists, wishlist: user.wishlist },
      exists ? 'Removed from wishlist.' : 'Added to wishlist.'
    )
  );
});

const getWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate({
    path: 'wishlist',
    match: { status: 'published' },
    populate: [
      { path: 'trainer', select: 'name avatar headline' },
      { path: 'category', select: 'name slug' },
    ],
  });
  res.json(new ApiResponse(200, user.wishlist || []));
});

const applyTrainer = asyncHandler(async (req, res) => {
  if (req.user.role === 'trainer' || req.user.role === 'admin') {
    throw new ApiError(400, 'You already have trainer or admin privileges.');
  }
  const { expertise, experienceYears, portfolioUrl, bio } = req.body;

  const user = await User.findByIdAndUpdate(
    req.user._id,
    {
      ...(bio ? { bio } : {}),
      trainerApplication: {
        status: 'pending',
        expertise: expertise || '',
        experienceYears: Number(experienceYears) || 0,
        portfolioUrl: portfolioUrl || '',
        rejectionReason: '',
        appliedAt: new Date(),
      },
    },
    { new: true }
  );

  const admins = await User.find({ role: 'admin', status: 'active' }).select('_id');
  await createBulkNotifications(
    admins.map((a) => a._id),
    {
      type: 'system',
      title: 'Trainer Application Submitted',
      message: `${user.name} submitted a trainer application for review.`,
      link: '/admin/trainers',
    }
  );

  res.json(
    new ApiResponse(200, user.toSafeJSON(), 'Trainer application submitted for review.')
  );
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  verifyEmail,
  forgotPassword,
  resetPassword,
  getMe,
  updateProfile,
  uploadAvatar,
  changePassword,
  toggleWishlist,
  getWishlist,
  applyTrainer,
};

