import QRCodeWriter from '@zxing/library/cjs/core/qrcode/QRCodeWriter';
import BarcodeFormat from '@zxing/library/cjs/core/BarcodeFormat';
import { getContrast, getLook, toHex } from './appearance';
import { toPropertyPath, writeMetadata } from './attachments';
import { readCode } from './barcode';
import { ImageTooLargeError, MIN_LONG_SIDE, compressCanvas, getLimitBytes, prepareImage } from './compress';
import {
  MIN_CROP,
  NO_EDITS,
  clampRect,
  fromCropView,
  hasEdits,
  moveMark,
  renderImage,
  resizeRect,
  toCropView,
  turnEdits,
  wrapText,
  type Edits,
  type Mark,
} from './edit';
import {
  buildFileName,
  buildMetadata,
  describeCameraPhoto,
  detectImageType,
  parseExifDate,
  readExif,
  toPegaDateTime,
  type MetadataInput,
} from './metadata';
import { METADATA_PROPERTIES, addExif } from './mock';
import { findPlace } from './places';
import type { GrayImage } from './pixels';
import { measureBrightness, measureSharpness } from './quality';

const BLANK_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const bytes = (...parts: (number | string)[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : [part])))
    .buffer;

const metadataInput = async (jpeg: Uint8Array<ArrayBuffer>, change: Partial<MetadataInput> = {}) =>
  buildMetadata({
    source: 'Upload',
    info: await readExif(jpeg.buffer),
    fileName: 'a.jpg',
    fileType: 'image/jpeg',
    originalBytes: 4096,
    finalBytes: 2048,
    width: 40,
    height: 30,
    edited: false,
    overlayText: null,
    code: null,
    quality: null,
    attachmentId: 'LINK-1',
    includeLocation: true,
    ...change,
  });

const FULL_EXIF = addExif(BLANK_JPEG, {
  takenOn: '2026:12:20 14:05:00',
  offset: '+05:30',
  make: 'Example',
  model: 'Phone 1',
  orientation: 6,
  latitude: [12, 30, 0, 'S'],
  longitude: [77, 15, 0, 'E'],
});

/** Pretends that file size depends on pixels and quality, as it does for JPEG. */
const mockEncoder = (bytesPerPixel: number) =>
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
    type,
    quality = 1,
  ) {
    const size = Math.round(this.width * this.height * bytesPerPixel * quality);
    callback(new Blob([new Uint8Array(size)], { type }));
  });

const makeCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

afterEach(() => jest.restoreAllMocks());

describe('metadata', () => {
  it('detects the type from the content', () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(detectImageType(bytes(0x89, 'PNG'))).toBe('image/png');
    expect(detectImageType(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe('image/webp');
    expect(detectImageType(bytes(0, 0, 0, 24, 'ftypheic'))).toBe('image/heic');
    expect(detectImageType(bytes('%PDF-1.7'))).toBeNull();
    expect(detectImageType(bytes('<svg xmlns='))).toBeNull();
    expect(detectImageType(new ArrayBuffer(0))).toBeNull();
  });

  it('reads date, location and device from EXIF', async () => {
    const info = await readExif(FULL_EXIF.buffer);
    expect(info).toMatchObject({
      takenOn: '2026-12-20T14:05:00',
      takenOnOffset: '+05:30',
      make: 'Example',
      model: 'Phone 1',
      orientation: 6,
      iso: 200,
      exposureTime: 0.01,
    });
    expect(info.location?.latitude).toBeCloseTo(-12.5);
    expect(info.location?.longitude).toBeCloseTo(77.25);
  });

  it('gives empty values for missing or damaged EXIF', async () => {
    const empty = { takenOn: null, location: null, model: null };
    expect(await readExif(BLANK_JPEG.buffer)).toMatchObject(empty);
    expect(await readExif(bytes(0x89, 'PNG'))).toMatchObject(empty);
    expect(await readExif(FULL_EXIF.slice(0, 40).buffer)).toMatchObject(empty);
  });

  it('ignores an unset camera clock', () => {
    expect(parseExifDate('0000:00:00 00:00:00')).toBeNull();
    expect(parseExifDate(undefined)).toBeNull();
  });

  it('keeps the JSON layout and leaves location out when it is off', async () => {
    const on = await metadataInput(FULL_EXIF);
    const off = await metadataInput(FULL_EXIF, { includeLocation: false });
    const none = await metadataInput(BLANK_JPEG);
    expect(on.location.source).toBe('EXIF');
    expect(off.location).toEqual({ latitude: null, longitude: null, place: null, source: 'None' });
    expect(Object.keys(none)).toEqual(Object.keys(on));
    expect(on).toMatchObject({ originalSizeKB: 4, finalSizeKB: 2 });
  });

  it('describes a camera photo with the device clock', () => {
    const now = new Date(2026, 11, 28, 9, 5, 3);
    const info = describeCameraPhoto(now, { latitude: 1, longitude: 2 });
    expect(info.takenOn).toBe('2026-12-28T09:05:03');
    expect(toPegaDateTime(info.takenOn, info.takenOnOffset)).toBe(now.toISOString());
  });

  it('converts to UTC for Pega', () => {
    expect(toPegaDateTime('2026-12-20T14:05:00', '+05:30')).toBe('2026-12-20T08:35:00.000Z');
    expect(toPegaDateTime('2026-12-20T14:05:00', null)).toBe(new Date(2026, 11, 20, 14, 5).toISOString());
    expect(toPegaDateTime(null, null)).toBe('');
  });

  it('builds safe and unique file names', () => {
    const now = new Date('2026-12-28T10:15:00.123Z');
    expect(buildFileName('my "scan"<1>.PNG', 'image/jpeg', now)).toBe('my scan1_20261228101500123.jpg');
    expect(buildFileName('../../..', 'image/png', now)).toBe('image_20261228101500123.png');
  });
});

describe('place names', () => {
  it.each([
    [13.0827, 80.2707, 'Chennai, India'],
    [12.9716, 77.5946, 'Bengaluru, India'],
    [51.5007, -0.1246, 'London, United Kingdom'],
    [40.7484, -73.9857, 'New York City, United States'],
    [-33.8568, 151.2153, 'Sydney, Australia'],
    [1.2834, 103.8607, 'Singapore'],
  ])('names the city at %d, %d', (latitude, longitude, expected) => {
    expect(findPlace({ latitude, longitude })).toBe(expected);
  });

  it('gives no name at sea, near the poles or without a location', () => {
    expect(findPlace({ latitude: 0, longitude: -30 })).toBeNull();
    expect(findPlace({ latitude: 89, longitude: 0 })).toBeNull();
    expect(findPlace(null)).toBeNull();
  });

  it('works across the date line', () => {
    expect(findPlace({ latitude: -18.14, longitude: 178.44 })).toBe('Suva, Fiji');
  });
});

describe('case properties', () => {
  it('accepts names with or without a dot and rejects invalid ones', () => {
    expect(toPropertyPath('ImageWidth')).toBe('.ImageWidth');
    expect(toPropertyPath(' .Passport.ImageWidth ')).toBe('.Passport.ImageWidth');
    expect(toPropertyPath('')).toBeNull();
    expect(toPropertyPath('Image Width')).toBeNull();
  });

  it('fills the separate properties and the JSON with the same values, and clears both', async () => {
    const values: Record<string, unknown> = {};
    const actions = {
      updateFieldValue: (name: string, value: unknown) => {
        values[name] = value;
      },
    };
    writeMetadata(actions, METADATA_PROPERTIES, await metadataInput(FULL_EXIF));
    const json = JSON.parse(values['.ImageMetadataJSON'] as string);
    expect(values['.ImageWidth']).toBe(json.width);
    expect(values['.ImageLatitude']).toBe(json.location.latitude);
    expect(values['.ImageDeviceModel']).toBe(json.device.model);
    expect(values['.ImagePlace']).toBe(json.location.place ?? '');
    expect(values['.ImageAttachmentID']).toBe(json.attachmentId);
    expect(values['.ImageTakenOn']).toBe('2026-12-20T08:35:00.000Z');

    writeMetadata(actions, METADATA_PROPERTIES, null);
    expect(values['.ImageEdited']).toBe(false);
    delete values['.ImageEdited'];
    expect(new Set(Object.values(values))).toEqual(new Set(['']));
  });

  it('skips blank names', async () => {
    const updateFieldValue = jest.fn();
    writeMetadata({ updateFieldValue }, { widthProperty: 'ImageWidth' }, await metadataInput(BLANK_JPEG));
    expect(updateFieldValue).toHaveBeenCalledTimes(1);
  });
});

describe('compression', () => {
  it('uses the lower limit and copes with a missing Pega limit', () => {
    expect(getLimitBytes(2048, undefined)).toBe(2048 * 1024);
    expect(getLimitBytes(2048, '1')).toBe(1024 * 1024);
    expect(getLimitBytes(2048, 'x')).toBe(2048 * 1024);
  });

  it('returns an unedited file unchanged when it is exactly at the limit', async () => {
    const file = new Blob([new Uint8Array(1000)]);
    const options = { limitBytes: 1000, compress: true };
    const result = await prepareImage(file, 'image/jpeg', makeCanvas(10, 10), NO_EDITS, options);
    expect(result.blob).toBe(file);
  });

  it('compresses a file that is one byte over', async () => {
    mockEncoder(1);
    const file = new Blob([new Uint8Array(1001)]);
    const options = { limitBytes: 1000, compress: true };
    const result = await prepareImage(file, 'image/png', makeCanvas(20, 20), NO_EDITS, options);
    expect(result.blob.size).toBeLessThanOrEqual(1000);
    expect(result.type).toBe('image/jpeg');
  });

  it('lands close to the limit instead of far below it', async () => {
    mockEncoder(1);
    const file = new Blob([new Uint8Array(200_000)]);
    const options = { limitBytes: 100_000, compress: true };
    const result = await prepareImage(file, 'image/jpeg', makeCanvas(400, 300), NO_EDITS, options);
    expect(result.blob.size).toBeLessThanOrEqual(100_000);
    expect(result.blob.size).toBeGreaterThan(97_000);
    expect(result.width).toBe(400);
  });

  it('keeps more pixels when the limit is high, but not on a phone', async () => {
    mockEncoder(0.1);
    const file = new Blob([new Uint8Array(20_000_000)]);
    const options = { limitBytes: 10_000_000, compress: true };
    const image = { width: 8000, height: 5000 } as unknown as HTMLCanvasElement;
    jest.spyOn(CanvasRenderingContext2D.prototype, 'drawImage').mockImplementation(() => undefined);
    jest
      .spyOn(CanvasRenderingContext2D.prototype, 'getImageData')
      .mockReturnValue({ data: Uint8ClampedArray.from([0, 0, 0, 255]) } as unknown as ImageData);
    expect((await prepareImage(file, 'image/jpeg', image, NO_EDITS, options)).width).toBe(8000);
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    expect((await prepareImage(file, 'image/jpeg', image, NO_EDITS, options)).width).toBeLessThan(5100);
  });

  it('lowers quality before dimensions', async () => {
    mockEncoder(1);
    const result = await compressCanvas(makeCanvas(2000, 1000), 1_300_000);
    expect(result.width).toBe(2000);
    expect(result.blob.size).toBeLessThanOrEqual(1_300_000);
  });

  it('reduces dimensions for a much larger image and keeps the shape', async () => {
    mockEncoder(1);
    const result = await compressCanvas(makeCanvas(4000, 2000), 600_000);
    expect(result.blob.size).toBeLessThanOrEqual(600_000);
    expect(result.width / result.height).toBeCloseTo(2, 1);
    expect(result.width).toBeGreaterThanOrEqual(MIN_LONG_SIDE);
  });

  it('refuses when the image would become unreadable', async () => {
    mockEncoder(1);
    await expect(compressCanvas(makeCanvas(4000, 2000), 10_000)).rejects.toBeInstanceOf(ImageTooLargeError);
  });

  it('refuses a large file when compression is off', async () => {
    const file = new Blob([new Uint8Array(2000)]);
    const options = { limitBytes: 1000, compress: false };
    await expect(prepareImage(file, 'image/jpeg', makeCanvas(9, 9), NO_EDITS, options)).rejects.toBeInstanceOf(
      ImageTooLargeError,
    );
  });
});

describe('editing', () => {
  it('keeps the crop inside the image', () => {
    expect(clampRect({ x: 0.9, y: -1, width: 0.5, height: 0 })).toEqual({ x: 0.5, y: 0, width: 0.5, height: MIN_CROP });
  });

  it('resizes from a corner without moving the opposite corner', () => {
    const rect = resizeRect({ x: 0.2, y: 0.2, width: 0.6, height: 0.6 }, 'nw', 5, 5);
    expect(rect.x + rect.width).toBeCloseTo(0.8);
    expect(rect.width).toBeCloseTo(MIN_CROP);
  });

  it('wraps text and splits long words', () => {
    const measure = (text: string) => text.length;
    expect(wrapText('one two three', 7, measure)).toEqual(['one two', 'three']);
    expect(wrapText('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij']);
  });

  it('sizes the result from the crop', () => {
    const crop = { x: 0.25, y: 0, width: 0.5, height: 1 };
    const canvas = renderImage(makeCanvas(400, 200), { ...NO_EDITS, crop });
    expect([canvas.width, canvas.height]).toEqual([200, 200]);
  });

  it('limits very large images', () => {
    const canvas = renderImage(makeCanvas(12000, 9000), NO_EDITS);
    expect(canvas.width * canvas.height).toBeLessThan(16_100_000);
  });
});

describe('turning', () => {
  const edits: Edits = {
    rotate: 0,
    flip: false,
    crop: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
    marks: [{ kind: 'arrow', color: 'red', start: { x: 0.1, y: 0.2 }, end: { x: 0.4, y: 0.6 } }],
    text: { value: 'A', x: 0.2, y: 0.9, size: 'small', tone: 'light' },
  };
  /** Rounds away tiny calculation differences */
  const round = (value: Edits) =>
    JSON.parse(JSON.stringify(value), (_key, item) => (typeof item === 'number' ? Math.round(item * 1e6) / 1e6 : item));

  it('returns to the start after four turns, two flips, or a turn back', () => {
    expect(round((['right', 'right', 'right', 'right'] as const).reduce(turnEdits, edits))).toEqual(round(edits));
    expect(round((['flip', 'flip'] as const).reduce(turnEdits, edits))).toEqual(round(edits));
    expect(round((['flip', 'right', 'left', 'flip'] as const).reduce(turnEdits, edits))).toEqual(round(edits));
    // Mirroring reverses the direction of a turn
    expect(round((['right', 'flip', 'right', 'flip'] as const).reduce(turnEdits, edits))).toEqual(round(edits));
  });

  it('moves the crop and marks with the image', () => {
    const turned = turnEdits(edits, 'right');
    expect(turned.crop?.x).toBeCloseTo(0.4);
    expect(turned.crop?.y).toBeCloseTo(0.1);
    expect(turned.crop?.width).toBeCloseTo(0.4);
    expect(turned.marks[0].start).toEqual({ x: 0.8, y: 0.1 });
  });

  it('swaps width and height, and counts as an edit', () => {
    const turned = turnEdits(NO_EDITS, 'left');
    const canvas = renderImage(makeCanvas(400, 200), turned);
    expect([canvas.width, canvas.height]).toEqual([200, 400]);
    expect(hasEdits(turned)).toBe(true);
    expect(hasEdits(turnEdits(turned, 'right'))).toBe(false);
  });
});

describe('marks', () => {
  const mark: Mark = { kind: 'black', color: 'red', start: { x: 0.6, y: 0.6 }, end: { x: 0.2, y: 0.3 } };

  it('stops at the edges without changing size', () => {
    const moved = moveMark(mark, 5, -5);
    expect(moved.start.x).toBeCloseTo(1);
    expect(moved.end.x).toBeCloseTo(0.6);
    expect(moved.end.y).toBeCloseTo(0);
    expect(moved.start.y).toBeCloseTo(0.3);
  });

  it('keeps its place when converted to the crop and back', () => {
    const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.5 };
    const back = fromCropView(toCropView(mark, crop), crop);
    expect(back.start.x).toBeCloseTo(0.6);
    expect(back.end.y).toBeCloseTo(0.3);
  });

  it('covers whole pixels, so no edge of the original shows', () => {
    const canvas = renderImage(makeCanvas(101, 101), {
      ...NO_EDITS,
      marks: [{ ...mark, start: { x: 0.105, y: 0.105 }, end: { x: 0.505, y: 0.505 } }],
    });
    const { fillRect } = canvas.getContext('2d') as unknown as { fillRect: jest.Mock };
    expect(fillRect).toHaveBeenCalledWith(10, 10, 42, 42);
  });
});

describe('photo checks', () => {
  const makeGray = (value: (x: number, y: number) => number, width = 160, height = 160): GrayImage => ({
    data: Uint8ClampedArray.from({ length: width * height }, (_item, at) => value(at % width, Math.floor(at / width))),
    width,
    height,
  });

  /** Makes the canvas return these pixels, because jsdom can't draw */
  const mockPixels = ({ data }: GrayImage) =>
    jest
      .spyOn(CanvasRenderingContext2D.prototype, 'getImageData')
      .mockImplementation(
        () => ({ data: Uint8ClampedArray.from([...data].flatMap((value) => [value, value, value, 255])) }) as ImageData,
      );

  it('scores sharp edges above soft ones', () => {
    const sharp = measureSharpness(makeGray((x) => (Math.floor(x / 5) % 2 ? 220 : 40))) ?? 0;
    const soft = measureSharpness(makeGray((x) => 130 + 90 * Math.sin(x / 5))) ?? 1;
    expect(sharp).toBeGreaterThan(0.2);
    expect(soft).toBeLessThan(0.01);
  });

  it('does not judge the focus of a plain image', () => {
    expect(measureSharpness(makeGray(() => 200))).toBeNull();
    expect(measureBrightness(makeGray(() => 20))).toBe(20);
  });

  it('reads a QR code and ignores a plain image', () => {
    const matrix = new QRCodeWriter().encode('ASSET-00042', BarcodeFormat.QR_CODE, 200, 200, new Map());
    const pixels = mockPixels(makeGray((x, y) => (matrix.get(x, y) ? 0 : 255), 200, 200));
    expect(readCode(makeCanvas(200, 200))).toEqual({ value: 'ASSET-00042', format: 'QR code' });
    pixels.mockRestore();
    mockPixels(makeGray(() => 255, 200, 200));
    expect(readCode(makeCanvas(200, 200))).toBeNull();
  });
});

describe('appearance', () => {
  it('accepts only hex codes', () => {
    expect(toHex(' #0B5FFF ')).toBe('#0b5fff');
    expect(toHex('abc')).toBe('#aabbcc');
    ['red', '#12', '#000; } body { display: none', 'url(//example.com)', '', undefined].forEach((value) => {
      expect(toHex(value)).toBeNull();
    });
  });

  it('keeps the Pega theme when nothing is set', () => {
    expect(getLook({ buttonColor: 'nonsense', customFont: 'x"; color: red' })).toEqual({
      main: null,
      other: null,
      buttonRadius: null,
      buttonLayout: 'start',
      font: null,
      fontSize: null,
      textColor: null,
      border: null,
      radius: 8,
      background: null,
    });
  });

  it('picks readable text, also while hovering', () => {
    ['#ffd400', '#0b5fff', '#777777', '#000000', '#ffffff'].forEach((buttonColor) => {
      const { main } = getLook({ buttonColor });
      expect(getContrast(main?.background as string, main?.text as string)).toBeGreaterThan(4.5);
      expect(getContrast(main?.hover as string, main?.text as string)).toBeGreaterThan(4.5);
    });
    expect(getLook({ backgroundColor: '#102030' }).textColor).toBe('#ffffff');
  });

  it('limits sizes', () => {
    const look = getLook({ borderStyle: 'solid', borderWidth: '900', cornerRadius: -4 });
    expect(look.border?.width).toBe(20);
    expect(look.radius).toBe(8);
  });
});
