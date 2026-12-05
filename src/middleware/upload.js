const multer = require('multer');
const path = require('path');
const ApiError = require('../utils/ApiError');

const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

const ALLOWED_DOC_MIMES = [
  ...ALLOWED_IMAGE_MIMES,
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/markdown',
  'video/mp4',
  'video/webm',
];

const storage = multer.memoryStorage();

const createUploader = ({ allowedMimes, maxSizeMB }) =>
  multer({
    storage,
    limits: { fileSize: maxSizeMB * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (allowedMimes.includes(file.mimetype)) {
        return cb(null, true);
      }
      cb(
        new ApiError(
          400,
          `Unsupported file type (${file.mimetype || ext}). Please upload a valid file.`
        )
      );
    },
  });

const uploadImage = createUploader({
  allowedMimes: ALLOWED_IMAGE_MIMES,
  maxSizeMB: 5,
});

const uploadResource = createUploader({
  allowedMimes: ALLOWED_DOC_MIMES,
  maxSizeMB: 25,
});

module.exports = { uploadImage, uploadResource };

