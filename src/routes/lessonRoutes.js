const express = require('express');
const router = express.Router();
const lessonController = require('../controllers/lessonController');
const { protect, authorize } = require('../middleware/auth');
const { uploadResource } = require('../middleware/upload');

router.post(
  '/section/:sectionId',
  protect,
  authorize('trainer', 'admin'),
  lessonController.createLesson
);
router.put(
  '/section/:sectionId/reorder',
  protect,
  authorize('trainer', 'admin'),
  lessonController.reorderLessons
);

router.get('/:id', protect, lessonController.getLessonById);
router.put(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  lessonController.updateLesson
);
router.delete(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  lessonController.deleteLesson
);
router.post(
  '/:id/resources',
  protect,
  authorize('trainer', 'admin'),
  uploadResource.single('file'),
  lessonController.uploadLessonResource
);

router.post('/:id/complete', protect, lessonController.completeLesson);
router.put('/:id/progress', protect, lessonController.saveLessonProgress);
router.get('/:id/progress', protect, lessonController.getLessonProgress);

module.exports = router;

