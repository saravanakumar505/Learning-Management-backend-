const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cloudinary, isCloudinaryConfigured } = require('../config/cloudinary');

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

const ensureUploadsDir = (subFolder) => {
  const target = path.join(UPLOADS_DIR, subFolder);
  if (!fs.existsSync(target)) {
    fs.mkdirSync(target, { recursive: true });
  }
  return target;
};

const uploadFile = async (file, folder = 'general') => {
  if (!file) return null;

  if (isCloudinaryConfigured) {
    const resourceType = file.mimetype.startsWith('image/')
      ? 'image'
      : file.mimetype.startsWith('video/')
      ? 'video'
      : 'raw';

    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `learnforge/${folder}`,
          resource_type: resourceType,
        },
        (error, result) => {
          if (error) return reject(error);
          resolve({
            url: result.secure_url,
            publicId: result.public_id,
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
          });
        }
      );
      stream.end(file.buffer);
    });
  }

  // Local disk storage fallback when Cloudinary credentials are not set
  const targetDir = ensureUploadsDir(folder);
  const ext = path.extname(file.originalname || '') || '.bin';
  const safeBase = path
    .basename(file.originalname || 'file', ext)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 40);
  const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeBase}${ext}`;
  const fullPath = path.join(targetDir, filename);
  await fs.promises.writeFile(fullPath, file.buffer);

  return {
    url: `/uploads/${folder}/${filename}`,
    publicId: filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
  };
};

module.exports = { uploadFile, UPLOADS_DIR };

