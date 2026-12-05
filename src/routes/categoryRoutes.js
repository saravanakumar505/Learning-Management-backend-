const express = require('express');
const router = express.Router();
const categoryController = require('../controllers/categoryController');
const { protect, optionalAuth, authorize } = require('../middleware/auth');

router.get('/', optionalAuth, categoryController.getCategories);
router.post('/', protect, authorize('admin'), categoryController.createCategory);
router.put('/:id', protect, authorize('admin'), categoryController.updateCategory);
router.delete('/:id', protect, authorize('admin'), categoryController.deleteCategory);

module.exports = router;

