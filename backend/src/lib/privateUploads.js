import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PRIVATE_UPLOADS_DIR =
  process.env.PRIVATE_UPLOADS_DIR ||
  (process.env.VERCEL
    ? path.join(os.tmpdir(), 'financepro_private_uploads')
    : path.resolve(__dirname, '../../private_uploads'));

export const MAX_PROOF_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function makeUploadError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export const proofUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PROOF_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file?.mimetype || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      return cb(makeUploadError('Only JPEG, PNG, and WebP proof images are allowed', 400));
    }
    return cb(null, true);
  },
});

export function withSingleProofUpload(req, res, next) {
  proofUpload.single('proof')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Proof image must be 2 MB or smaller' });
      }
      return res.status(400).json({ error: err.message || 'Invalid file upload' });
    }
    return res.status(err.status || 400).json({ error: err.message || 'Invalid proof file' });
  });
}

export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mimeType: 'image/jpeg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: '.png', mimeType: 'image/png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mimeType: 'image/webp' };
  }
  return null;
}

export function resolveProofPath(fileName) {
  if (typeof fileName !== 'string' || !fileName || fileName.includes('\0') || path.basename(fileName) !== fileName) {
    throw makeUploadError('Invalid proof filename', 400);
  }
  const resolved = path.resolve(PRIVATE_UPLOADS_DIR, fileName);
  if (!resolved.startsWith(PRIVATE_UPLOADS_DIR + path.sep)) {
    throw makeUploadError('Invalid proof file path', 400);
  }
  return resolved;
}

export async function saveProofFile(buffer, claimedMimeType = null) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw makeUploadError('Proof file is empty', 400);
  }
  if (buffer.length > MAX_PROOF_BYTES) {
    throw makeUploadError('Proof image must be 2 MB or smaller', 400);
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    throw makeUploadError('Invalid proof image content. Only JPEG, PNG, and WebP are allowed.', 400);
  }

  if (claimedMimeType) {
    const normClaim = String(claimedMimeType).toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(claimedMimeType).toLowerCase();
    if (normClaim !== detected.mimeType) {
      throw makeUploadError('Proof image MIME type does not match file content', 400);
    }
  }

  fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });
  const fileName = `${crypto.randomUUID()}${detected.ext}`;
  const fullPath = resolveProofPath(fileName);
  await fs.promises.writeFile(fullPath, buffer, { flag: 'wx' });
  return { fileName, mimeType: detected.mimeType };
}

export async function deleteProofFile(fileName) {
  if (!fileName) return;
  try {
    const fullPath = resolveProofPath(fileName);
    await fs.promises.unlink(fullPath);
  } catch {
    // Best-effort cleanup
  }
}
