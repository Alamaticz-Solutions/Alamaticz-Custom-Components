import { MAX_PIXELS, hasEdits, renderImage, type Drawable, type Edits } from './edit';

/** Below this length, document text becomes hard to read, so the image is not made smaller. */
export const MIN_LONG_SIDE = 1000;
const BEST_QUALITY = 0.9;
const LOWEST_QUALITY = 0.5;
/** For a file over the limit, so the result stays as close to the limit as possible */
const HIGHEST_QUALITY = 0.98;
const QUALITY_STEPS = 5;
/** Uses about 400 MB of memory, which computers can handle and most phones can't */
const MAX_PIXELS_COMPUTER = 100_000_000;

export type PreparedImage = { blob: Blob; type: string; width: number; height: number };
export type PrepareOptions = { limitBytes: number; compress: boolean };

export class ImageTooLargeError extends Error {}

/** Decodes the image the right way up. Throws when the browser can't open the format. */
export const decodeImage = (file: Blob): Promise<ImageBitmap> =>
  createImageBitmap(file, { imageOrientation: 'from-image' });

/** Uses the lower of the configured limit and the Pega limit. Pega reports its limit in MB, as text or nothing. */
export const getLimitBytes = (maxFileSizeKB: number, pegaLimitMB: string | number | undefined): number => {
  const pegaLimit = Number(pegaLimitMB);
  const configured = maxFileSizeKB > 0 ? maxFileSizeKB * 1024 : Infinity;
  return Math.min(configured, pegaLimit > 0 ? pegaLimit * 1024 * 1024 : Infinity);
};

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), type, quality);
  });

/** Copies to a white background, because JPEG has no transparency. */
const flatten = (canvas: HTMLCanvasElement, scale: number): HTMLCanvasElement => {
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(canvas.width * scale));
  output.height = Math.max(1, Math.round(canvas.height * scale));
  const context = output.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, output.width, output.height);
  context.drawImage(canvas, 0, 0, output.width, output.height);
  return output;
};

const toPrepared = (blob: Blob, canvas: HTMLCanvasElement): PreparedImage => ({
  blob,
  type: blob.type,
  width: canvas.width,
  height: canvas.height,
});

/** Puts white behind the image without making a second copy, which matters for very large images. */
const whiten = (canvas: HTMLCanvasElement): HTMLCanvasElement => {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.save();
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.restore();
  return canvas;
};

/** Some browsers return an empty canvas instead of an error when it is too large. */
const canDraw = (width: number, height: number): boolean => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d');
    context?.fillRect(width - 1, height - 1, 1, 1);
    return context?.getImageData(width - 1, height - 1, 1, 1).data[3] === 255;
  } catch {
    return false;
  } finally {
    // Frees the memory at once
    canvas.width = 0;
    canvas.height = 0;
  }
};

/** A high limit has room for more pixels. Phones, and browsers that can't draw that many, keep the safe size. */
const getMaxPixels = (image: Drawable, limitBytes: number): number => {
  const pixels = Math.min(image.width * image.height, limitBytes * 4, MAX_PIXELS_COMPUTER);
  if (pixels <= MAX_PIXELS || window.matchMedia?.('(pointer: coarse)').matches) return MAX_PIXELS;
  const scale = Math.sqrt(pixels / (image.width * image.height));
  return canDraw(Math.round(image.width * scale), Math.round(image.height * scale)) ? pixels : MAX_PIXELS;
};

/** Lowers quality first, then dimensions, and stops at the readable minimum. */
export const compressCanvas = async (
  canvas: HTMLCanvasElement,
  limitBytes: number,
  bestQuality = BEST_QUALITY,
): Promise<PreparedImage> => {
  const longSide = Math.max(canvas.width, canvas.height);
  const minScale = Math.min(1, MIN_LONG_SIDE / longSide);
  let scale = 1;

  for (;;) {
    const output = scale === 1 ? whiten(canvas) : flatten(canvas, scale);
    const best = await encode(output, 'image/jpeg', bestQuality);
    if (best.size <= limitBytes) return toPrepared(best, output);

    let result = await encode(output, 'image/jpeg', LOWEST_QUALITY);
    if (result.size <= limitBytes) {
      let low = LOWEST_QUALITY;
      let high = bestQuality;
      // Halves the range each time to find the best quality that still fits
      for (let step = 0; step < QUALITY_STEPS; step += 1) {
        const quality = (low + high) / 2;
        const blob = await encode(output, 'image/jpeg', quality);
        if (blob.size <= limitBytes) {
          low = quality;
          result = blob;
        } else {
          high = quality;
        }
      }
      return toPrepared(result, output);
    }
    if (scale <= minScale) throw new ImageTooLargeError();
    // File size follows the number of pixels, so this lands close to the limit in one or two steps
    const estimate = scale * Math.sqrt(limitBytes / result.size) * 0.95;
    scale = Math.max(minScale, Math.min(estimate, scale * 0.9));
  }
};

/** Produces the file to save. An unedited image within the limit is returned unchanged. */
export const prepareImage = async (
  file: Blob,
  type: string,
  image: Drawable,
  edits: Edits,
  { limitBytes, compress }: PrepareOptions,
): Promise<PreparedImage> => {
  const edited = hasEdits(edits);
  if (!edited && file.size <= limitBytes) return { blob: file, type, width: image.width, height: image.height };
  if (!edited && !compress) throw new ImageTooLargeError();

  const canvas = renderImage(image, edits, Infinity, getMaxPixels(image, limitBytes));
  if (edited && type === 'image/png') {
    const png = await encode(canvas, 'image/png');
    if (png.size <= limitBytes) return toPrepared(png, canvas);
  }
  if (!compress) {
    const output = whiten(canvas);
    const jpeg = await encode(output, 'image/jpeg', BEST_QUALITY);
    if (jpeg.size <= limitBytes) return toPrepared(jpeg, output);
    throw new ImageTooLargeError();
  }
  return compressCanvas(canvas, limitBytes, file.size > limitBytes ? HIGHEST_QUALITY : BEST_QUALITY);
};
