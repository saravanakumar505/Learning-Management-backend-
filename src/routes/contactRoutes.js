const express = require('express');
const router = express.Router();
const contactController = require('../controllers/contactController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { contactSchema } = require('../validators/authValidators');

router.post('/', validate(contactSchema), contactController.submitContactMessage);
router.get('/', protect, authorize('admin'), contactController.getContactMessages);
router.put('/:id', protect, authorize('admin'), contactController.updateContactMessageStatus);

module.exports = router;

