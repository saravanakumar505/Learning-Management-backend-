const express = require('express');
const router = express.Router();
const quizController = require('../controllers/quizController');
const { protect, authorize } = require('../middleware/auth');

router.get('/', protect, quizController.getQuizzes);
router.post('/', protect, authorize('trainer', 'admin'), quizController.createQuiz);
router.get('/:id', protect, quizController.getQuizById);
router.put('/:id', protect, authorize('trainer', 'admin'), quizController.updateQuiz);
router.delete('/:id', protect, authorize('trainer', 'admin'), quizController.deleteQuiz);
router.post('/:id/submit', protect, quizController.submitQuiz);
router.get('/:id/results', protect, quizController.getQuizResults);

module.exports = router;

