const express = require('express');
const router = express.Router();
const sectionController = require('../controllers/sectionController');
const { protect, authorize } = require('../middleware/auth');

router.get('/course/:courseId', protect, sectionController.getSectionsByCourse);
router.post(
  '/course/:courseId',
  protect,
  authorize('trainer', 'admin'),
  sectionController.createSection
);
router.put(
  '/course/:courseId/reorder',
  protect,
  authorize('trainer', 'admin'),
  sectionController.reorderSections
);
router.put(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  sectionController.updateSection
);
router.delete(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  sectionController.deleteSection
);

module.exports = router;

