/**
 * Optional wishlist image uploads via Cloudinary "signed uploads".
 *
 * The browser uploads the image DIRECTLY to Cloudinary (our server never handles
 * the file), but it needs a signature that only our server can produce because
 * only the server knows CLOUDINARY_API_SECRET. The secret never reaches Angular.
 *
 * If Cloudinary isn't configured, the app falls back to "paste an image URL".
 */
import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export const uploadsEnabled = () =>
  Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

export function createUploadSignature() {
  if (!uploadsEnabled()) {
    throw new AppError(501, 'UPLOADS_NOT_CONFIGURED', 'Image uploads are not configured. Paste an image URL instead.');
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = env.CLOUDINARY_UPLOAD_FOLDER;
  // Cloudinary signature: SHA-1 of the alphabetically-sorted params + the API secret.
  const toSign = `folder=${folder}&timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`;
  const signature = createHash('sha1').update(toSign).digest('hex');
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    folder,
    timestamp,
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
  };
}
