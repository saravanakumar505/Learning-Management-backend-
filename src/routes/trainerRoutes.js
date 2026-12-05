const express = require('express');
const router = express.Router();
const trainerController = require('../controllers/trainerController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('trainer', 'admin'));
router.get('/dashboard', trainerController.getTrainerDashboard);
router.get('/courses', trainerController.getTrainerCourses);
router.get('/students', trainerController.getTrainerStudents);
router.get('/reviews', trainerController.getTrainerReviews);
router.get('/earnings', trainerController.getTrainerEarnings);

module.exports = router;

