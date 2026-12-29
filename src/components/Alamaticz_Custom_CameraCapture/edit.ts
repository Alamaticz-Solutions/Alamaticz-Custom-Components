/** All positions are fractions from 0 to 1, so edits work at any image size. */
export type Rect = { x: number; y: number; width: number; height: number };
export type TextSize = 'small' | 'medium' | 'large';
export type TextTone = 'light' | 'dark';
export type TextOverlay = { value: string; x: number; y: number; size: TextSize; tone: TextTone };
export type Point = { x: number; y: number };
export type CoverKind = 'black' | 'blur';
export type ShapeKind = 'arrow' | 'box' | 'circle';
export type MarkKind = CoverKind | ShapeKind;
export type MarkColor = 'red' | 'yellow' | 'blue' | 'white' | 'black';
/** Something placed on the image, described by two points. An arrow points at the end. */
export type Mark = { kind: MarkKind; color: MarkColor; start: Point; end: Point };
export type Turn = 'left' | 'right' | 'flip';
export type Edits = {
  /** Clockwise turn, applied before the mirror */
  rotate: number;
  flip: boolean;
  /** Position on the turned image */
  crop: Rect | null;
  /** Positions on the turned image before cropping, so a mark stays on its subject when the crop changes */
  marks: Mark[];
  /** Position on the cropped image */
  text: TextOverlay | null;
};
export type Drawable = CanvasImageSource & { width: number; height: number };
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

export const NO_EDITS: Edits = { rotate: 0, flip: false, crop: null, marks: [], text: null };
export const FULL_RECT: Rect = { x: 0, y: 0, width: 1, height: 1 };
export const MIN_CROP = 0.1;
/** Some mobile browsers can't handle a canvas larger than about 16.7 million pixels. */
export const MAX_PIXELS = 16_000_000;

const TEXT_SCALE: Record<TextSize, number> = { small: 0.04, medium: 0.065, large: 0.1 };
const TONES: Record<TextTone, { text: string; background: string }> = {
  light: { text: '#ffffff', background: 'rgba(0, 0, 0, 0.7)' },
  dark: { text: '#000000', background: 'rgba(255, 255, 255, 0.8)' },
};

const MARK_COLORS: Record<MarkColor, { line: string; halo: string }> = {
  red: { line: '#d91c1c', halo: '#ffffff' },
  yellow: { line: '#ffd400', halo: '#000000' },
  blue: { line: '#0b5fff', halo: '#ffffff' },
  white: { line: '#ffffff', halo: '#000000' },
  black: { line: '#000000', halo: '#ffffff' },
};
/** Few enough blocks that text and faces can't be read */
const BLUR_BLOCKS = 6;

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export const isFullRect = (rect: Rect) => rect.x < 0.001 && rect.y < 0.001 && rect.width > 0.999 && rect.height > 0.999;

export const hasEdits = (edits: Edits) =>
  edits.rotate !== 0 || edits.flip || !!edits.crop || edits.marks.length > 0 || !!edits.text;

export const isCover = (mark: Mark) => mark.kind === 'black' || mark.kind === 'blur';

/** Finds the box around a mark, whichever way it was drawn. */
export const getBounds = ({ start, end }: Mark): Rect => ({
  x: Math.min(start.x, end.x),
  y: Math.min(start.y, end.y),
  width: Math.abs(end.x - start.x),
  height: Math.abs(end.y - start.y),
});

/** Moves a whole mark and stops at the edges, so its size never changes. */
export const moveMark = (mark: Mark, dx: number, dy: number): Mark => {
  const bounds = getBounds(mark);
  const moveX = clamp(dx, -bounds.x, Math.max(-bounds.x, 1 - bounds.x - bounds.width));
  const moveY = clamp(dy, -bounds.y, Math.max(-bounds.y, 1 - bounds.y - bounds.height));
  const move = (point: Point): Point => ({ x: point.x + moveX, y: point.y + moveY });
  return { ...mark, start: move(mark.start), end: move(mark.end) };
};

/** Converts a mark from the whole image to the cropped view. */
export const toCropView = (mark: Mark, crop: Rect | null): Mark => {
  const view = crop ?? FULL_RECT;
  const convert = ({ x, y }: Point) => ({ x: (x - view.x) / view.width, y: (y - view.y) / view.height });
  return { ...mark, start: convert(mark.start), end: convert(mark.end) };
};

/** Converts a mark from the cropped view back to the whole image. */
export const fromCropView = (mark: Mark, crop: Rect | null): Mark => {
  const view = crop ?? FULL_RECT;
  const convert = ({ x, y }: Point) => ({ x: view.x + x * view.width, y: view.y + y * view.height });
  return { ...mark, start: convert(mark.start), end: convert(mark.end) };
};

const TURNS: Record<Turn, (point: Point) => Point> = {
  right: ({ x, y }) => ({ x: 1 - y, y: x }),
  left: ({ x, y }) => ({ x: y, y: 1 - x }),
  flip: ({ x, y }) => ({ x: 1 - x, y }),
};

/** Turns or mirrors the image together with everything on it. The text moves along but stays readable. */
export const turnEdits = (edits: Edits, turn: Turn): Edits => {
  const move = TURNS[turn];
  // On a mirrored image, a turn to the right undoes a turn to the right of the original
  const step = { right: edits.flip ? 270 : 90, left: edits.flip ? 90 : 270, flip: 0 }[turn];
  const { crop, text } = edits;
  const turnRect = (rect: Rect): Rect => {
    const start = move({ x: rect.x, y: rect.y });
    const end = move({ x: rect.x + rect.width, y: rect.y + rect.height });
    return getBounds({ kind: 'box', color: 'red', start, end });
  };
  return {
    rotate: (edits.rotate + step) % 360,
    flip: turn === 'flip' ? !edits.flip : edits.flip,
    crop: crop && turnRect(crop),
    marks: edits.marks.map((mark) => ({ ...mark, start: move(mark.start), end: move(mark.end) })),
    text: text && { ...text, ...move(text) },
  };
};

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

const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  return { canvas, context };
};

/** Hides an area for good: the pixels below it are replaced, not covered by a layer. */
const drawCover = (context: CanvasRenderingContext2D, kind: MarkKind, bounds: Rect) => {
  const { width: fullWidth, height: fullHeight } = context.canvas;
  // Whole pixels, rounded outwards, so no thin line of the original stays visible at an edge
  const left = clamp(Math.floor(bounds.x * fullWidth), 0, fullWidth);
  const top = clamp(Math.floor(bounds.y * fullHeight), 0, fullHeight);
  const width = clamp(Math.ceil((bounds.x + bounds.width) * fullWidth), 0, fullWidth) - left;
  const height = clamp(Math.ceil((bounds.y + bounds.height) * fullHeight), 0, fullHeight) - top;
  if (width <= 0 || height <= 0) return;

  if (kind === 'black') {
    context.fillStyle = '#000000';
    context.fillRect(left, top, width, height);
    return;
  }

  const longSide = Math.max(width, height);
  const targetWidth = Math.max(1, Math.round((BLUR_BLOCKS * width) / longSide));
  const targetHeight = Math.max(1, Math.round((BLUR_BLOCKS * height) / longSide));
  let current = createCanvas(width, height);
  current.context.drawImage(context.canvas, left, top, width, height, 0, 0, width, height);
  // Halving step by step averages every pixel. One big step would keep some original pixels.
  while (current.canvas.width > targetWidth || current.canvas.height > targetHeight) {
    const next = createCanvas(
      Math.max(targetWidth, Math.ceil(current.canvas.width / 2)),
      Math.max(targetHeight, Math.ceil(current.canvas.height / 2)),
    );
    next.context.drawImage(current.canvas, 0, 0, next.canvas.width, next.canvas.height);
    current = next;
  }
  context.imageSmoothingEnabled = true;
  context.drawImage(current.canvas, left, top, width, height);
};

const drawShape = (context: CanvasRenderingContext2D, mark: Mark) => {
  const { width, height } = context.canvas;
  const lineWidth = Math.max(2, Math.min(width, height) * 0.01);
  const start = { x: mark.start.x * width, y: mark.start.y * height };
  const end = { x: mark.end.x * width, y: mark.end.y * height };
  const path = new Path2D();

  if (mark.kind === 'arrow') {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const head = Math.min(lineWidth * 5, Math.max(length * 0.5, lineWidth * 2));
    path.moveTo(start.x, start.y);
    path.lineTo(end.x, end.y);
    [-1, 1].forEach((side) => {
      const wing = angle + side * (Math.PI - Math.PI / 6);
      path.moveTo(end.x, end.y);
      path.lineTo(end.x + head * Math.cos(wing), end.y + head * Math.sin(wing));
    });
  } else {
    const left = Math.min(start.x, end.x);
    const top = Math.min(start.y, end.y);
    const shapeWidth = Math.abs(end.x - start.x);
    const shapeHeight = Math.abs(end.y - start.y);
    if (mark.kind === 'box') path.rect(left, top, shapeWidth, shapeHeight);
    else {
      path.ellipse(left + shapeWidth / 2, top + shapeHeight / 2, shapeWidth / 2, shapeHeight / 2, 0, 0, Math.PI * 2);
    }
  }

  // The outline keeps the shape visible on any background
  const { line, halo } = MARK_COLORS[mark.color];
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = halo;
  context.lineWidth = lineWidth * 1.8;
  context.stroke(path);
  context.strokeStyle = line;
  context.lineWidth = lineWidth;
  context.stroke(path);
};

/** Draws the original with its edits. The original is never changed, so edits don't lose quality. */
export const renderImage = (
  source: Drawable,
  edits: Edits,
  maxSide = Infinity,
  maxPixels = MAX_PIXELS,
): HTMLCanvasElement => {
  const crop = edits.crop ?? FULL_RECT;
  const sideways = edits.rotate % 180 !== 0;
  const turnedWidth = sideways ? source.height : source.width;
  const turnedHeight = sideways ? source.width : source.height;
  const cropWidth = Math.max(1, crop.width * turnedWidth);
  const cropHeight = Math.max(1, crop.height * turnedHeight);
  const scale = Math.min(1, maxSide / Math.max(cropWidth, cropHeight), Math.sqrt(maxPixels / (cropWidth * cropHeight)));

  const { canvas, context } = createCanvas(cropWidth * scale, cropHeight * scale);
  context.save();
  context.scale(canvas.width / cropWidth, canvas.height / cropHeight);
  context.translate(turnedWidth / 2 - crop.x * turnedWidth, turnedHeight / 2 - crop.y * turnedHeight);
  if (edits.flip) context.scale(-1, 1);
  context.rotate((edits.rotate * Math.PI) / 180);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  context.restore();

  const marks = edits.marks.map((mark) => toCropView(mark, edits.crop));
  marks.filter(isCover).forEach((mark) => drawCover(context, mark.kind, getBounds(mark)));
  marks.filter((mark) => !isCover(mark)).forEach((mark) => drawShape(context, mark));
  if (edits.text) drawText(context, edits.text, canvas.width, canvas.height);
  return canvas;
};
