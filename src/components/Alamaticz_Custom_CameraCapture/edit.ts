/** All positions are fractions from 0 to 1, so edits work at any image size. */
export type Rect = { x: number; y: number; width: number; height: number };
export type TextSize = 'small' | 'medium' | 'large';
export type TextTone = 'light' | 'dark';
export type TextOverlay = { value: string; x: number; y: number; size: TextSize; tone: TextTone };
export type Edits = { crop: Rect | null; text: TextOverlay | null };
export type Drawable = CanvasImageSource & { width: number; height: number };
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

export const NO_EDITS: Edits = { crop: null, text: null };
export const FULL_RECT: Rect = { x: 0, y: 0, width: 1, height: 1 };
export const MIN_CROP = 0.1;
/** Some mobile browsers can't handle a canvas larger than about 16.7 million pixels. */
export const MAX_PIXELS = 16_000_000;

const TEXT_SCALE: Record<TextSize, number> = { small: 0.04, medium: 0.065, large: 0.1 };
const TONES: Record<TextTone, { text: string; background: string }> = {
  light: { text: '#ffffff', background: 'rgba(0, 0, 0, 0.7)' },
  dark: { text: '#000000', background: 'rgba(255, 255, 255, 0.8)' },
};

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export const isFullRect = (rect: Rect) => rect.x < 0.001 && rect.y < 0.001 && rect.width > 0.999 && rect.height > 0.999;

export const hasEdits = (edits: Edits) => !!edits.crop || !!edits.text;

/** Keeps the crop inside the image and above the minimum size. */
export const clampRect = (rect: Rect): Rect => {
  const width = clamp(rect.width, MIN_CROP, 1);
  const height = clamp(rect.height, MIN_CROP, 1);
  return { width, height, x: clamp(rect.x, 0, 1 - width), y: clamp(rect.y, 0, 1 - height) };
};

/** Moves one corner while the opposite corner stays in place. */
export const resizeRect = (rect: Rect, corner: Corner, dx: number, dy: number): Rect => {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const left = corner.endsWith('w') ? clamp(rect.x + dx, 0, right - MIN_CROP) : rect.x;
  const top = corner.startsWith('n') ? clamp(rect.y + dy, 0, bottom - MIN_CROP) : rect.y;
  const newRight = corner.endsWith('e') ? clamp(right + dx, left + MIN_CROP, 1) : right;
  const newBottom = corner.startsWith('s') ? clamp(bottom + dy, top + MIN_CROP, 1) : bottom;
  return { x: left, y: top, width: newRight - left, height: newBottom - top };
};

/** Breaks text into lines that fit, splitting a word only when it is wider than a whole line. */
export const wrapText = (text: string, maxWidth: number, measure: (value: string) => number): string[] => {
  const lines: string[] = [];
  let line = '';
  const pushLongWord = (word: string) => {
    let part = '';
    for (const char of word) {
      if (part && measure(part + char) > maxWidth) {
        lines.push(part);
        part = '';
      }
      part += char;
    }
    return part;
  };
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = pushLongWord(word);
    }
  }
  if (line) lines.push(line);
  return lines;
};

const drawText = (context: CanvasRenderingContext2D, overlay: TextOverlay, width: number, height: number) => {
  const value = overlay.value.trim();
  if (!value) return;
  const measure = (text: string) => context.measureText(text).width;

  let fontSize = Math.max(8, Math.min(width, height) * TEXT_SCALE[overlay.size]);
  let lines: string[] = [];
  let padding = 0;
  // Long text is made smaller until the whole block fits inside the image
  for (let attempt = 0; attempt < 12; attempt += 1) {
    context.font = `600 ${fontSize}px sans-serif`;
    padding = fontSize * 0.4;
    lines = wrapText(value, width * 0.9 - padding * 2, measure);
    if (lines.length * fontSize * 1.25 + padding * 2 <= height || fontSize <= 6) break;
    fontSize *= 0.85;
  }

  const lineHeight = fontSize * 1.25;
  const boxWidth = Math.min(width, Math.max(...lines.map(measure)) + padding * 2);
  const boxHeight = Math.min(height, lines.length * lineHeight + padding * 2);
  const left = clamp(overlay.x * width - boxWidth / 2, 0, width - boxWidth);
  const top = clamp(overlay.y * height - boxHeight / 2, 0, height - boxHeight);

  context.fillStyle = TONES[overlay.tone].background;
  context.fillRect(left, top, boxWidth, boxHeight);
  context.fillStyle = TONES[overlay.tone].text;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  lines.forEach((line, index) => {
    context.fillText(line, left + boxWidth / 2, top + padding + lineHeight * (index + 0.5));
  });
};

/** Draws the original with its edits. The original is never changed, so edits don't lose quality. */
export const renderImage = (source: Drawable, edits: Edits, maxSide = Infinity): HTMLCanvasElement => {
  const crop = edits.crop ?? FULL_RECT;
  const sourceWidth = Math.max(1, crop.width * source.width);
  const sourceHeight = Math.max(1, crop.height * source.height);
  const scale = Math.min(
    1,
    maxSide / Math.max(sourceWidth, sourceHeight),
    Math.sqrt(MAX_PIXELS / (sourceWidth * sourceHeight)),
  );

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.drawImage(
    source,
    crop.x * source.width,
    crop.y * source.height,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  if (edits.text) drawText(context, edits.text, canvas.width, canvas.height);
  return canvas;
};
