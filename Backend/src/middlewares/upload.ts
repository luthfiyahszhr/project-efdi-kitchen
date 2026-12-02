import multer from 'multer';
import path from 'path';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

const storage = multer.memoryStorage();

const imageFileFilter: multer.Options['fileFilter'] = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const ok = (['.jpg', '.jpeg'].includes(ext) && ['image/jpeg', 'image/jpg'].includes(file.mimetype)) ||
    (ext === '.png' && file.mimetype === 'image/png');
  if (!ok) return cb(new AppError('ERR-VAL-05', 422, 'File harus JPG/JPEG/PNG'));
  cb(null, true);
};

export const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: { fileSize: Math.min(env.upload.maxSize, 5 * 1024 * 1024) },
});

export const uploadProduct = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: { fileSize: 2 * 1024 * 1024 },
});
