const express = require('express');
const router = express.Router();
const assignmentController = require('../controllers/assignmentController');
const { protect, authorize } = require('../middleware/auth');
const { uploadResource } = require('../middleware/upload');

router.get('/', protect, assignmentController.getAssignments);
router.post(
  '/',
  protect,
  authorize('trainer', 'admin'),
  uploadResource.single('attachment'),
  assignmentController.createAssignment
);
router.put(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  uploadResource.single('attachment'),
  assignmentController.updateAssignment
);
router.delete(
  '/:id',
  protect,
  authorize('trainer', 'admin'),
  assignmentController.deleteAssignment
);
router.post(
  '/:id/submit',
  protect,
  uploadResource.single('file'),
  assignmentController.submitAssignment
);
router.get(
  '/:id/submissions',
  protect,
  authorize('trainer', 'admin'),
  assignmentController.getAssignmentSubmissions
);
router.put(
  '/:id/evaluate',
  protect,
  authorize('trainer', 'admin'),
  assignmentController.evaluateSubmission
);

module.exports = router;

