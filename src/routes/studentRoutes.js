const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/dashboard', studentController.getStudentDashboard);
router.get('/history', studentController.getStudentLearningHistory);

module.exports = router;

