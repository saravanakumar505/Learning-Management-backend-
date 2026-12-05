const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { uploadImage } = require('../middleware/upload');
const validate = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} = require('../validators/authValidators');

router.post('/register', authLimiter, validate(registerSchema), authController.register);
router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', protect, authController.logout);
router.post('/verify-email', authController.verifyEmail);
router.get('/verify-email', authController.verifyEmail);
router.post(
  '/forgot-password',
  authLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.post(
  '/reset-password',
  authLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword
);

router.get('/me', protect, authController.getMe);
router.put('/profile', protect, authController.updateProfile);
router.post('/avatar', protect, uploadImage.single('avatar'), authController.uploadAvatar);
router.put(
  '/change-password',
  protect,
  validate(changePasswordSchema),
  authController.changePassword
);
router.get('/wishlist', protect, authController.getWishlist);
router.post('/wishlist/:courseId', protect, authController.toggleWishlist);
router.post('/apply-trainer', protect, authController.applyTrainer);

module.exports = router;

