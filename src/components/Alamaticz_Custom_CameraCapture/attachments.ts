import type { ImageMetadata } from './metadata';
import { toPegaDateTime } from './metadata';

/** Names of the case properties to fill. A blank name means the value is not saved. */
export type PropertyNames = {
  sourceProperty?: string;
  fileTypeProperty?: string;
  originalSizeProperty?: string;
  finalSizeProperty?: string;
  widthProperty?: string;
  heightProperty?: string;
  editedProperty?: string;
  overlayTextProperty?: string;
  takenOnProperty?: string;
  latitudeProperty?: string;
  longitudeProperty?: string;
  placeProperty?: string;
  locationSourceProperty?: string;
  deviceModelProperty?: string;
  codeProperty?: string;
  codeFormatProperty?: string;
  qualityProperty?: string;
  attachmentIdProperty?: string;
  jsonProperty?: string;
};

type UploadedFile = { id: string; name: string };

/** The file reached Pega but was not added to the case, so only that last step needs repeating. */
export class LinkError extends Error {
  uploaded: UploadedFile;

  constructor(uploaded: UploadedFile) {
    super('Linking failed');
    this.uploaded = uploaded;
  }
}

const getPCore = () => (window as any).PCore;
const getUtils = () => getPCore().getAttachmentUtils();

export const getCaseId = (pConn: any): string => pConn.getValue(getPCore().getConstants().CASE_INFO.CASE_INFO_ID) || '';

export const getPegaLimitMB = (): string | number | undefined =>
  getPCore()?.getEnvironmentInfo?.()?.getMaxAttachmentSize?.();

/** Accepts names with or without the leading dot. Returns nothing for a blank or invalid name. */
export const toPropertyPath = (name?: string): string | null => {
  const trimmed = name?.trim().replace(/^\./, '') ?? '';
  return /^[A-Za-z]\w*(\.[A-Za-z]\w*)*$/.test(trimmed) ? `.${trimmed}` : null;
};

/** randomUUID exists only on HTTPS pages, but uploading also works without it. */
export const createRequestId = (): string => crypto.randomUUID?.() ?? `image-${Date.now()}`;

export const uploadFile = async (
  blob: Blob,
  name: string,
  requestId: string,
  context: string,
  onProgress: (percent: number) => void,
): Promise<UploadedFile> => {
  const file: any = new File([blob], name, { type: blob.type });
  file.ID = requestId;
  const response = await getUtils().uploadAttachment(
    file,
    (event: { loaded?: number; total?: number }) => {
      if (event?.loaded && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
    },
    // Pega calls this for a failed request. A missing ID below reports the failure.
    () => () => undefined,
    context,
  );
  if (!response?.ID) throw new Error('Upload failed');
  return { id: response.ID, name };
};

const listAttachments = (response: any): any[] => {
  if (Array.isArray(response)) return response;
  return response?.attachments ?? response?.data?.attachments ?? [];
};

/**
 * Finds the ID of the saved attachment. The upload ID is temporary and can't be used to delete it later.
 * File names are unique, so the name is a safe key. Returns an empty string if it can't be found.
 */
const findAttachmentId = async (caseId: string, name: string, context: string): Promise<string> => {
  try {
    const items = listAttachments(await getUtils().getCaseAttachments(caseId, context));
    const baseName = name.replace(/\.[^.]*$/, '');
    const match = items.find((item) =>
      [item.fileName, item.FileName, item.pyFileName, item.name, item.Name, item.pyAttachName].some(
        (value) => value === name || value === baseName,
      ),
    );
    return match?.ID ?? match?.pzInsKey ?? '';
  } catch {
    return '';
  }
};

/** Adds an uploaded file to the case and returns the ID of the saved attachment. */
export const linkFile = async (
  uploaded: UploadedFile,
  caseId: string,
  category: string,
  context: string,
): Promise<string> => {
  try {
    await getUtils().linkAttachmentsToCase(
      caseId,
      [{ type: 'File', category, ID: uploaded.id, name: uploaded.name }],
      'File',
      context,
    );
  } catch {
    throw new LinkError(uploaded);
  }
  return findAttachmentId(caseId, uploaded.name, context);
};

export const cancelUpload = (requestId: string) => {
  try {
    getUtils().cancelRequest(requestId);
  } catch {
    // Nothing to cancel
  }
};

/** Returns false when the attachment could not be removed, for example without delete rights. */
export const removeAttachment = async (attachmentId: string, context: string): Promise<boolean> => {
  if (!attachmentId) return false;
  try {
    await getUtils().deleteAttachment(attachmentId, context);
    return true;
  } catch {
    return false;
  }
};

/** Fills the separate properties and the JSON property from the same data. Pass null to clear them. */
export const writeMetadata = (actions: any, names: PropertyNames, metadata: ImageMetadata | null) => {
  const values: [string | undefined, unknown][] = [
    [names.sourceProperty, metadata?.source],
    [names.fileTypeProperty, metadata?.fileType],
    [names.originalSizeProperty, metadata?.originalSizeKB],
    [names.finalSizeProperty, metadata?.finalSizeKB],
    [names.widthProperty, metadata?.width],
    [names.heightProperty, metadata?.height],
    [names.editedProperty, metadata?.edited ?? false],
    [names.overlayTextProperty, metadata?.overlayText],
    [names.takenOnProperty, metadata ? toPegaDateTime(metadata.takenOn, metadata.takenOnOffset) : ''],
    [names.latitudeProperty, metadata?.location.latitude],
    [names.longitudeProperty, metadata?.location.longitude],
    [names.placeProperty, metadata?.location.place],
    [names.locationSourceProperty, metadata?.location.source],
    [names.deviceModelProperty, metadata?.device.model],
    [names.codeProperty, metadata?.code.value],
    [names.codeFormatProperty, metadata?.code.format],
    [names.qualityProperty, metadata?.quality],
    [names.attachmentIdProperty, metadata?.attachmentId],
    [names.jsonProperty, metadata ? JSON.stringify(metadata) : ''],
  ];
  values.forEach(([name, value]) => {
    const path = toPropertyPath(name);
    if (path) actions.updateFieldValue(path, value ?? '');
  });
};
