import exifr from 'exifr/dist/lite.umd.js';
import type { ScannedCode } from './barcode';
import { findPlace } from './places';
import type { Quality } from './quality';

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic';
export type ImageSource = 'Camera' | 'Upload';

export type GeoPoint = { latitude: number; longitude: number };

export type ExifInfo = {
  /** Local date and time without a zone, such as 2026-12-20T14:05:00 */
  takenOn: string | null;
  /** Offset recorded by the camera, such as +05:30. Many cameras leave it out. */
  takenOnOffset: string | null;
  location: GeoPoint | null;
  make: string | null;
  model: string | null;
  orientation: number | null;
  iso: number | null;
  exposureTime: number | null;
};

/** The layout of the JSON property. Missing values are null, so the layout never changes. */
export type ImageMetadata = {
  schemaVersion: 2;
  source: ImageSource;
  fileName: string;
  fileType: string;
  originalSizeKB: number;
  finalSizeKB: number;
  width: number;
  height: number;
  edited: boolean;
  overlayText: string | null;
  takenOn: string | null;
  takenOnOffset: string | null;
  location: {
    latitude: number | null;
    longitude: number | null;
    /** Nearest city and country, such as Chennai, India */
    place: string | null;
    source: 'Device' | 'EXIF' | 'None';
  };
  device: { make: string | null; model: string | null };
  camera: { orientation: number | null; iso: number | null; exposureTime: number | null };
  /** The first QR code or barcode in the saved image */
  code: { value: string | null; format: string | null };
  /** Good, Blurry, Dark, or Blurry and dark. Null when the check is off. */
  quality: string | null;
  attachmentId: string | null;
};

const EMPTY_EXIF: ExifInfo = {
  takenOn: null,
  takenOnOffset: null,
  location: null,
  make: null,
  model: null,
  orientation: null,
  iso: null,
  exposureTime: null,
};

const EXTENSIONS: Record<ImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'];

/** Identifies the image from its content, because a file name or browser type can be wrong. */
export const detectImageType = (buffer: ArrayBuffer): ImageType | null => {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 12));
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && HEIC_BRANDS.includes(ascii(8, 12))) return 'image/heic';
  return null;
};

const toNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const toText = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  // Some cameras pad text with null characters
  const text = value.split('\0').join('').trim();
  return text || null;
};

/** Converts the EXIF form 2026:12:20 14:05:00 to 2026-12-20T14:05:00. */
export const parseExifDate = (value: unknown): string | null => {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(toText(value) ?? '');
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const local = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  // Cameras with an unset clock write 0000:00:00 00:00:00
  return Number.isNaN(Date.parse(local)) ? null : local;
};

const parseLocation = (latitude: unknown, longitude: unknown): GeoPoint | null => {
  const lat = toNumber(latitude);
  const lng = toNumber(longitude);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
};

/** Reads EXIF data. A missing or damaged block gives empty values, never an error. */
export const readExif = async (buffer: ArrayBuffer): Promise<ExifInfo> => {
  try {
    const tags = await exifr.parse(buffer, { reviveValues: false, translateValues: false });
    if (!tags) return EMPTY_EXIF;
    const offset = toText(tags.OffsetTimeOriginal ?? tags.OffsetTimeDigitized ?? tags.OffsetTime);
    return {
      takenOn: parseExifDate(tags.DateTimeOriginal) ?? parseExifDate(tags.CreateDate),
      takenOnOffset: offset && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : null,
      location: parseLocation(tags.latitude, tags.longitude),
      make: toText(tags.Make),
      model: toText(tags.Model),
      orientation: toNumber(tags.Orientation),
      iso: toNumber(tags.ISO),
      exposureTime: toNumber(tags.ExposureTime),
    };
  } catch {
    return EMPTY_EXIF;
  }
};

const pad = (value: number) => String(Math.trunc(Math.abs(value))).padStart(2, '0');

/** Describes a live camera photo, using the clock of the device. */
export const describeCameraPhoto = (now: Date, location: GeoPoint | null): ExifInfo => {
  const offset = -now.getTimezoneOffset();
  return {
    ...EMPTY_EXIF,
    takenOn:
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
      `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
    takenOnOffset: `${offset < 0 ? '-' : '+'}${pad(offset / 60)}:${pad(offset % 60)}`,
    location,
  };
};

/** Makes a file name that is unique on the case, so the saved attachment can be found again. */
export const buildFileName = (originalName: string, type: string, now: Date): string => {
  const base = originalName
    .replace(/\.[^.]*$/, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 60);
  const stamp = now.toISOString().replace(/\D/g, '');
  return `${base || 'image'}_${stamp}.${EXTENSIONS[type as ImageType] ?? 'jpg'}`;
};

const toKB = (bytes: number) => Math.round((bytes / 1024) * 100) / 100;

export type MetadataInput = {
  source: ImageSource;
  info: ExifInfo;
  fileName: string;
  fileType: string;
  originalBytes: number;
  finalBytes: number;
  width: number;
  height: number;
  edited: boolean;
  overlayText: string | null;
  code: ScannedCode | null;
  quality: Quality | null;
  attachmentId: string | null;
  /** When false, location is left out for uploads as well as camera photos. */
  includeLocation: boolean;
};

const describeQuality = ({ blurry, dark }: Quality) => {
  if (blurry && dark) return 'Blurry and dark';
  if (blurry) return 'Blurry';
  return dark ? 'Dark' : 'Good';
};

export const buildMetadata = (input: MetadataInput): ImageMetadata => {
  const { info, source } = input;
  const location = input.includeLocation ? info.location : null;
  const locationSource = source === 'Camera' ? 'Device' : 'EXIF';
  return {
    schemaVersion: 2,
    source,
    fileName: input.fileName,
    fileType: input.fileType,
    originalSizeKB: toKB(input.originalBytes),
    finalSizeKB: toKB(input.finalBytes),
    width: input.width,
    height: input.height,
    edited: input.edited,
    overlayText: input.overlayText,
    takenOn: info.takenOn,
    takenOnOffset: info.takenOnOffset,
    location: {
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      place: findPlace(location),
      source: location ? locationSource : 'None',
    },
    device: { make: info.make, model: info.model },
    camera: { orientation: info.orientation, iso: info.iso, exposureTime: info.exposureTime },
    code: { value: input.code?.value ?? null, format: input.code?.format ?? null },
    quality: input.quality && describeQuality(input.quality),
    attachmentId: input.attachmentId,
  };
};

/**
 * Pega DateTime values are in UTC. If the photo has no offset, the time zone of this device is assumed,
 * so the user sees the same clock time that the camera recorded.
 */
export const toPegaDateTime = (takenOn: string | null, offset: string | null): string => {
  if (!takenOn) return '';
  const date = new Date(`${takenOn}${offset ?? ''}`);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};
