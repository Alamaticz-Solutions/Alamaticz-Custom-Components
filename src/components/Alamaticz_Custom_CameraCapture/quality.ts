import type { Drawable } from './edit';
import { toGray, type GrayImage } from './pixels';

export type Quality = { blurry: boolean; dark: boolean };

const ANALYSIS_SIDE = 800;
const TILES = 8;
/** An area with less contrast than this is plain, so it says nothing about focus. */
const MIN_CONTRAST = 100;
export const DARK_BELOW = 50;
export const BLURRY_BELOW = 0.05;

const variance = (sum: number, squares: number, count: number) => squares / count - (sum / count) ** 2;

/**
 * Compares fine detail with overall contrast in each tile and returns a high value among them, so a photo with a
 * soft background still counts as sharp. Returns null for an image that is too plain to judge.
 */
export const measureSharpness = ({ data, width, height }: GrayImage): number | null => {
  const scores: number[] = [];
  const tileWidth = Math.floor(width / TILES);
  const tileHeight = Math.floor(height / TILES);
  if (tileWidth < 8 || tileHeight < 8) return null;

  for (let tile = 0; tile < TILES * TILES; tile += 1) {
    const left = (tile % TILES) * tileWidth;
    const top = Math.floor(tile / TILES) * tileHeight;
    let sum = 0;
    let squares = 0;
    let edgeSum = 0;
    let edgeSquares = 0;
    let count = 0;
    for (let y = Math.max(1, top); y < Math.min(height - 1, top + tileHeight); y += 1) {
      for (let x = Math.max(1, left); x < Math.min(width - 1, left + tileWidth); x += 1) {
        const at = y * width + x;
        const value = data[at];
        const edge = data[at - 1] + data[at + 1] + data[at - width] + data[at + width] - 4 * value;
        sum += value;
        squares += value * value;
        edgeSum += edge;
        edgeSquares += edge * edge;
        count += 1;
      }
    }
    const contrast = variance(sum, squares, count);
    if (contrast >= MIN_CONTRAST) scores.push(variance(edgeSum, edgeSquares, count) / contrast);
  }
  if (!scores.length) return null;
  scores.sort((a, b) => a - b);
  return scores[Math.floor((scores.length - 1) * 0.9)];
};

export const measureBrightness = ({ data }: GrayImage): number =>
  data.reduce((sum, value) => sum + value, 0) / data.length;

/** A hint for the user, not a guarantee: a photo that passes can still be hard to read. */
export const checkQuality = (image: Drawable): Quality => {
  const gray = toGray(image, ANALYSIS_SIDE);
  const sharpness = measureSharpness(gray);
  return {
    blurry: sharpness !== null && sharpness < BLURRY_BELOW,
    dark: measureBrightness(gray) < DARK_BELOW,
  };
};
