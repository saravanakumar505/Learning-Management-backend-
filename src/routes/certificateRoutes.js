const express = require('express');
const router = express.Router();
const certificateController = require('../controllers/certificateController');
const { protect } = require('../middleware/auth');

router.get('/verify/:certificateId', certificateController.verifyCertificate);
router.get('/my', protect, certificateController.getMyCertificates);
router.get('/eligible', protect, certificateController.getEligibleCourses);
router.post('/course/:courseId', protect, certificateController.requestCertificate);
router.get('/:certificateId/download', protect, certificateController.downloadCertificate);

module.exports = router;

