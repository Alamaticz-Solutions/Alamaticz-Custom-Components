import { hasEdits, renderImage, type Drawable, type Edits } from './edit';

/** Below this length, document text becomes hard to read, so the image is not made smaller. */
export const MIN_LONG_SIDE = 1000;
const BEST_QUALITY = 0.9;
const LOWEST_QUALITY = 0.5;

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

/** Lowers quality first, then dimensions, and stops at the readable minimum. */
export const compressCanvas = async (canvas: HTMLCanvasElement, limitBytes: number): Promise<PreparedImage> => {
  const longSide = Math.max(canvas.width, canvas.height);
  const minScale = Math.min(1, MIN_LONG_SIDE / longSide);
  let scale = 1;

  for (;;) {
    const output = flatten(canvas, scale);
    const best = await encode(output, 'image/jpeg', BEST_QUALITY);
    if (best.size <= limitBytes) return toPrepared(best, output);

    const smallest = await encode(output, 'image/jpeg', LOWEST_QUALITY);
    if (smallest.size <= limitBytes) {
      for (const quality of [0.8, 0.7, 0.6]) {
        const blob = await encode(output, 'image/jpeg', quality);
        if (blob.size <= limitBytes) return toPrepared(blob, output);
      }
      return toPrepared(smallest, output);
    }
    if (scale <= minScale) throw new ImageTooLargeError();
    // File size follows the number of pixels, so this lands close to the limit in one or two steps
    const estimate = scale * Math.sqrt(limitBytes / smallest.size) * 0.95;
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

  const canvas = renderImage(image, edits);
  if (edited && type === 'image/png') {
    const png = await encode(canvas, 'image/png');
    if (png.size <= limitBytes) return toPrepared(png, canvas);
  }
  if (!compress) {
    const output = flatten(canvas, 1);
    const jpeg = await encode(output, 'image/jpeg', BEST_QUALITY);
    if (jpeg.size <= limitBytes) return toPrepared(jpeg, output);
    throw new ImageTooLargeError();
  }
  return compressCanvas(canvas, limitBytes);
};
