import type { Drawable } from './edit';

/** One brightness value from 0 (black) to 255 (white) for each pixel */
export type GrayImage = { data: Uint8ClampedArray; width: number; height: number };

/** Makes a small grey copy for analysis. Transparent areas count as white, as they do when saved as JPEG. */
export const toGray = (image: Drawable, maxSide: number): GrayImage => {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is not available');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);

  const pixels = context.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i += 1) {
    const at = i * 4;
    const alpha = pixels[at + 3] / 255;
    const brightness = 0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2];
    data[i] = brightness * alpha + 255 * (1 - alpha);
  }
  return { data, width, height };
};
