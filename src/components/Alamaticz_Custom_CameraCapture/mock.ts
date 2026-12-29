/** Stand-ins for the Pega APIs, used by the demo and the tests. Nothing here is part of the component. */

export type MockAttachment = { ID: string; fileName: string; size: number; category: string };

export type MockOptions = {
  failUpload?: boolean;
  /** Number of times that linking fails before it works */
  linkFailures?: number;
  failDelete?: boolean;
  caseId?: string;
  pegaLimitMB?: string;
  onChange?: (name: string, value: unknown) => void;
};

export const VALUE_PROPERTY = '.PassportImage';

export const METADATA_PROPERTIES = {
  sourceProperty: 'ImageSource',
  fileTypeProperty: 'ImageFileType',
  originalSizeProperty: 'ImageOriginalSizeKB',
  finalSizeProperty: 'ImageFinalSizeKB',
  widthProperty: 'ImageWidth',
  heightProperty: 'ImageHeight',
  editedProperty: 'ImageEdited',
  overlayTextProperty: 'ImageOverlayText',
  takenOnProperty: 'ImageTakenOn',
  latitudeProperty: 'ImageLatitude',
  longitudeProperty: 'ImageLongitude',
  placeProperty: 'ImagePlace',
  locationSourceProperty: 'ImageLocationSource',
  deviceModelProperty: 'ImageDeviceModel',
  codeProperty: 'ImageBarcode',
  codeFormatProperty: 'ImageBarcodeType',
  qualityProperty: 'ImageQuality',
  attachmentIdProperty: 'ImageAttachmentID',
  jsonProperty: 'ImageMetadataJSON',
};

export const createMockPega = (options: MockOptions = {}) => {
  const values: Record<string, unknown> = {};
  const attachments: MockAttachment[] = [];
  const uploads: Record<string, File> = {};
  const cancelled: string[] = [];
  let linkFailures = options.linkFailures ?? 0;
  let counter = 0;

  const setValue = (name: string, value: unknown) => {
    values[name] = value;
    options.onChange?.(name, value);
  };

  const attachmentUtils = {
    uploadAttachment: async (file: File, onProgress: (event: object) => void) => {
      if (options.failUpload) return undefined;
      onProgress({ loaded: file.size, total: file.size });
      counter += 1;
      const ID = `temp-${counter}`;
      uploads[ID] = file;
      return { ID };
    },
    linkAttachmentsToCase: async (_caseId: string, files: { ID: string; name: string; category: string }[]) => {
      if (linkFailures > 0) {
        linkFailures -= 1;
        throw new Error('Link failed');
      }
      files.forEach(({ ID, name, category }) => {
        attachments.push({ ID: `LINK-ATTACHMENT ${ID}`, fileName: name, size: uploads[ID].size, category });
      });
      return {};
    },
    getCaseAttachments: async () => attachments,
    deleteAttachment: async (id: string) => {
      if (options.failDelete) throw new Error('Not allowed');
      attachments.splice(
        attachments.findIndex((item) => item.ID === id),
        1,
      );
    },
    cancelRequest: (id: string) => {
      cancelled.push(id);
    },
  };

  const PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' } }),
    getAttachmentUtils: () => attachmentUtils,
    getEnvironmentInfo: () => ({ getMaxAttachmentSize: () => options.pegaLimitMB }),
  };

  const pConnect = {
    getContextName: () => 'app/primary_1',
    getStateProps: () => ({ value: VALUE_PROPERTY }),
    getValue: (name: string) => (name === 'caseInfo.ID' ? (options.caseId ?? 'DEMO-WORK C-1') : values[name]),
    getLocalizedValue: (text: string) => text,
    clearErrorMessages: () => undefined,
    getActionsApi: () => ({ updateFieldValue: setValue, triggerFieldChange: () => undefined }),
  };

  return { PCore, getPConnect: () => pConnect, values, attachments, uploads, cancelled };
};

/** Creates the stand-ins and makes PCore available on the page, as Pega does. */
export const installMockPega = (options: MockOptions = {}) => {
  const pega = createMockPega(options);
  (window as any).PCore = pega.PCore;
  return pega;
};

type ExifOptions = {
  takenOn?: string;
  offset?: string;
  make?: string;
  model?: string;
  orientation?: number;
  /** Degrees, minutes and seconds with a hemisphere letter */
  latitude?: [number, number, number, 'N' | 'S'];
  longitude?: [number, number, number, 'E' | 'W'];
};

type Entry = { tag: number; type: 2 | 3 | 4 | 5; values: number[] };

const ascii = (tag: number, text: string): Entry => ({
  tag,
  type: 2,
  values: [...text].map((char) => char.charCodeAt(0)).concat(0),
});

const TYPE_SIZE = { 2: 1, 3: 2, 4: 4, 5: 4 };

/** Writes one block of EXIF entries that starts at the given offset. */
const writeBlock = (entries: Entry[], offset: number): number[] => {
  const little = (value: number, size: number) => Array.from({ length: size }, (_, i) => (value >> (8 * i)) & 0xff);
  const head = little(entries.length, 2);
  const data: number[] = [];
  const dataStart = offset + 2 + entries.length * 12 + 4;
  entries.forEach(({ tag, type, values }) => {
    const bytes = values.flatMap((value) => little(value, TYPE_SIZE[type]));
    head.push(...little(tag, 2), ...little(type, 2), ...little(type === 5 ? values.length / 2 : values.length, 4));
    if (bytes.length <= 4) {
      head.push(...bytes, ...Array(4 - bytes.length).fill(0));
    } else {
      head.push(...little(dataStart + data.length, 4));
      data.push(...bytes, ...Array(bytes.length % 2).fill(0));
    }
  });
  return [...head, 0, 0, 0, 0, ...data];
};

/** Adds EXIF data to a JPEG. All values are made up. */
export const addExif = (jpeg: Uint8Array, options: ExifOptions): Uint8Array<ArrayBuffer> => {
  const exif: Entry[] = [
    { tag: 0x829a, type: 5, values: [1, 100] },
    { tag: 0x8827, type: 3, values: [200] },
  ];
  if (options.takenOn) exif.push(ascii(0x9003, options.takenOn));
  if (options.offset) exif.push(ascii(0x9011, options.offset));

  const gps: Entry[] = [];
  if (options.latitude && options.longitude) {
    const [latD, latM, latS, latRef] = options.latitude;
    const [lngD, lngM, lngS, lngRef] = options.longitude;
    gps.push(ascii(1, latRef), { tag: 2, type: 5, values: [latD, 1, latM, 1, latS, 1] }, ascii(3, lngRef), {
      tag: 4,
      type: 5,
      values: [lngD, 1, lngM, 1, lngS, 1],
    });
  }

  const main = (exifOffset: number, gpsOffset: number): Entry[] => [
    ...(options.make ? [ascii(0x010f, options.make)] : []),
    ...(options.model ? [ascii(0x0110, options.model)] : []),
    ...(options.orientation ? [{ tag: 0x0112, type: 3, values: [options.orientation] } as Entry] : []),
    { tag: 0x8769, type: 4, values: [exifOffset] },
    ...(gps.length ? [{ tag: 0x8825, type: 4, values: [gpsOffset] } as Entry] : []),
  ];

  const exifOffset = 8 + writeBlock(main(0, 0), 8).length;
  const exifBlock = writeBlock(exif, exifOffset);
  const gpsOffset = exifOffset + exifBlock.length;
  const tiff = [
    ...[0x49, 0x49, 42, 0, 8, 0, 0, 0],
    ...writeBlock(main(exifOffset, gpsOffset), 8),
    ...exifBlock,
    ...(gps.length ? writeBlock(gps, gpsOffset) : []),
  ];
  const payload = [...'Exif'].map((char) => char.charCodeAt(0)).concat(0, 0, tiff);
  const length = payload.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff, ...payload, ...jpeg.slice(2)]);
};
