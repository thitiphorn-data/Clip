// Gets a photo from the phone ready: right way up, reasonable size, JPEG.

import { AppError } from './errors.js';

export async function readPicture(blob) {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new AppError('image-format');
  }
}

/** @returns {Promise<Blob>} JPEG no larger than `maxSide` on its long edge */
export async function preparePhoto(blob, maxSide = 1600, quality = 0.92) {
  const picture = await readPicture(blob);
  const scale = Math.min(1, maxSide / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = '#fff'; // cut-out product pictures are usually transparent PNGs
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const result = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  canvas.width = canvas.height = 0;
  if (!result) throw new AppError('image-format');
  return result;
}

export const isVideo = (file) => file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name ?? '');
