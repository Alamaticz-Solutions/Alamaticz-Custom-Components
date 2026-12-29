// Based on Pega_Extensions_CameraCapture from the Constellation UI Gallery (Apache-2.0). Modified by Alamaticz.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  FieldValueList,
  FileInput,
  Flex,
  FormField,
  NoValue,
  Progress,
  Text,
  VisuallyHiddenText,
  withConfiguration,
} from '@pega/cosmos-react-core';
import '../shared/create-nonce';
import { getLook, type AppearanceProps } from './appearance';
import {
  LinkError,
  cancelUpload,
  createRequestId,
  getCaseId,
  getPegaLimitMB,
  linkFile,
  removeAttachment,
  toPropertyPath,
  uploadFile,
  writeMetadata,
  type PropertyNames,
} from './attachments';
import { readCode, type ScannedCode } from './barcode';
import { ImageTooLargeError, decodeImage, getLimitBytes, prepareImage, type PreparedImage } from './compress';
import { NO_EDITS, hasEdits, renderImage, type Edits } from './edit';
import { ImageEditor, type EditMode, type Translate } from './ImageEditor';
import { ImagePreview } from './ImagePreview';
import {
  buildFileName,
  buildMetadata,
  describeCameraPhoto,
  detectImageType,
  readExif,
  type ExifInfo,
  type GeoPoint,
  type ImageSource,
} from './metadata';
import { findPlace } from './places';
import { checkQuality, type Quality } from './quality';
import StyledCameraCapture from './styles';

const PREVIEW_SIDE = 1000;
/** The largest copy that the barcode reader looks at */
const CODE_SIDE = 1600;
const LOCATION_TIMEOUT = 10_000;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

type ConfigBoolean = boolean | 'true' | 'false';

/** Button texts. A blank one keeps the standard text. */
type LabelProps = {
  openCameraLabel?: string;
  chooseImageLabel?: string;
  takePhotoLabel?: string;
  switchCameraLabel?: string;
  turnOffCameraLabel?: string;
  useImageLabel?: string;
  chooseAnotherLabel?: string;
  cropLabel?: string;
  rotateLabel?: string;
  hideDetailsLabel?: string;
  drawLabel?: string;
  addTextLabel?: string;
  replaceLabel?: string;
  removeLabel?: string;
};

export type CameraCaptureProps = PropertyNames &
  LabelProps &
  AppearanceProps & {
    getPConnect: any;
    label: string;
    /** File name of the saved image */
    value?: string;
    helperText?: string;
    validatemessage?: string;
    hideLabel?: ConfigBoolean;
    disabled?: ConfigBoolean;
    readOnly?: ConfigBoolean;
    required?: ConfigBoolean;
    displayMode?: string;
    testId?: string;
    /** Lets the user take a photo with the camera */
    allowCamera?: ConfigBoolean;
    /** Lets the user choose an existing image */
    allowUpload?: ConfigBoolean;
    /** Camera to open first on devices with more than one */
    preferredCamera?: 'environment' | 'user';
    /** Largest file to save, in KB. The Pega limit is used if it is lower. */
    maxFileSizeKB?: number | string;
    /** Makes an image smaller when it is over the limit */
    compressImages?: ConfigBoolean;
    /** Asks the user first. When it is off, the image is compressed without asking. */
    askBeforeCompress?: ConfigBoolean;
    allowCrop?: ConfigBoolean;
    allowText?: ConfigBoolean;
    /** Lets the user rotate and flip the image */
    allowRotate?: ConfigBoolean;
    /** Lets the user black out or blur parts of the image */
    allowHide?: ConfigBoolean;
    /** Lets the user draw arrows, boxes and circles */
    allowDraw?: ConfigBoolean;
    /** Shows a button to change cameras on devices with more than one */
    allowCameraSwitch?: ConfigBoolean;
    /** Warns about a blurry or dark image. The user can still save it. */
    warnQuality?: ConfigBoolean;
    /** Reads a QR code or barcode in the image */
    readCodes?: ConfigBoolean;
    maxTextLength?: number | string;
    /** Saves the location. Off by default, because it is personal data. */
    captureLocation?: ConfigBoolean;
    /** Attachment category of the case type */
    attachmentCategory?: string;
  };

type Phase = 'idle' | 'camera' | 'working' | 'review' | 'edit' | 'saving';
type LoadedImage = {
  file: Blob;
  name: string;
  type: string;
  source: ImageSource;
  info: ExifInfo;
  bitmap: ImageBitmap;
  quality: Quality | null;
};
type PendingLink = { error: LinkError; fileName: string; prepared: PreparedImage };

const toBoolean = (value: unknown, fallback: boolean) => {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return fallback;
};

const toPositive = (value: unknown, fallback: number) => {
  const number = Number(value);
  return number > 0 ? number : fallback;
};

const getLocation = (): Promise<GeoPoint | null> =>
  new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => resolve(null),
      { timeout: LOCATION_TIMEOUT, enableHighAccuracy: true },
    );
  });

/** Lets the browser show the progress message before work that blocks the page. */
const nextPaint = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 30);
  });

/** Runs an optional check. A failure in it must never stop the user from saving the image. */
const tryCheck = <T,>(check: () => T): T | null => {
  try {
    return check();
  } catch {
    return null;
  }
};

const VIDEO_SIZE = { width: { ideal: 1920 }, height: { ideal: 1080 } };

/** Describes the camera to open next: the other side of a phone, or the next camera of a computer. */
const getOtherCamera = async (stream: MediaStream | null): Promise<MediaTrackConstraints | null> => {
  const settings = stream?.getVideoTracks()[0]?.getSettings();
  if (settings?.facingMode === 'environment') return { facingMode: { ideal: 'user' } };
  if (settings?.facingMode === 'user') return { facingMode: { ideal: 'environment' } };
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput');
  const position = cameras.findIndex((camera) => camera.deviceId === settings?.deviceId);
  const next = cameras[(position + 1) % cameras.length];
  return next?.deviceId ? { deviceId: { exact: next.deviceId } } : null;
};

const hasSeveralCameras = async () => {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === 'videoinput').length > 1;
  } catch {
    return false;
  }
};

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`;

const stopStream = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop());

type Tool = { mode: EditMode; allowed: boolean; label: string };

const ToolButtons = ({ tools, onOpen }: { tools: Tool[]; onOpen: (mode: EditMode) => void }) => (
  <>
    {tools
      .filter((tool) => tool.allowed)
      .map(({ mode, label }) => (
        <Button key={mode} onClick={() => onOpen(mode)}>
          {label}
        </Button>
      ))}
  </>
);

export const AlamaticzCustomCameraCapture = (props: CameraCaptureProps) => {
  const {
    getPConnect,
    label,
    value = '',
    helperText,
    validatemessage,
    displayMode,
    testId,
    preferredCamera = 'environment',
    attachmentCategory,
  } = props;

  const pConn = getPConnect();
  const context = pConn.getContextName();
  const hideLabel = toBoolean(props.hideLabel, false);
  const disabled = toBoolean(props.disabled, false);
  const readOnly = toBoolean(props.readOnly, false);
  const required = toBoolean(props.required, false);
  const allowCamera = toBoolean(props.allowCamera, true);
  const allowUpload = toBoolean(props.allowUpload, true);
  const allowCrop = toBoolean(props.allowCrop, true);
  const allowText = toBoolean(props.allowText, true);
  const allowRotate = toBoolean(props.allowRotate, true);
  const allowHide = toBoolean(props.allowHide, true);
  const allowDraw = toBoolean(props.allowDraw, true);
  const allowCameraSwitch = toBoolean(props.allowCameraSwitch, true);
  const warnQuality = toBoolean(props.warnQuality, true);
  const readCodes = toBoolean(props.readCodes, false);
  const compress = toBoolean(props.compressImages, true);
  const askBeforeCompress = toBoolean(props.askBeforeCompress, true);
  const captureLocation = toBoolean(props.captureLocation, false);
  const maxFileSizeKB = toPositive(props.maxFileSizeKB, 2048);
  const maxTextLength = toPositive(props.maxTextLength, 100);

  const t: Translate = (text, ...values) =>
    values.reduce<string>(
      (result, item, index) => result.split(`{${index}}`).join(String(item)),
      pConn.getLocalizedValue(text) ?? text,
    );

  const labelOr = (custom: string | undefined, standard: string) => custom?.trim() || standard;
  const look = getLook(props);

  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [history, setHistory] = useState<Edits[]>([NO_EDITS]);
  const [prepared, setPrepared] = useState<PreparedImage | null>(null);
  const [code, setCode] = useState<ScannedCode | null>(null);
  /** The limit in bytes while the user is asked to compress, otherwise null */
  const [askLimit, setAskLimit] = useState<number | null>(null);
  const [canSwitch, setCanSwitch] = useState(false);
  // Changes with every camera that is opened, so the video shows the new one
  const [cameraNumber, setCameraNumber] = useState(0);
  const [editMode, setEditMode] = useState<EditMode>('crop');
  const [progress, setProgress] = useState(0);
  const [replacing, setReplacing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pendingLink, setPendingLink] = useState<PendingLink | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const moveFocusRef = useRef(false);
  const uploadIdRef = useRef('');
  // Each new action gets a number, so a slow result from an earlier action is ignored
  const jobRef = useRef(0);
  // The answer counts for this image and its later edits
  const compressAgreedRef = useRef(false);

  const edits = history[history.length - 1];
  const showSaved = phase === 'idle' && !!value && !replacing;

  const startJob = useCallback(() => {
    jobRef.current += 1;
    const job = jobRef.current;
    return () => job === jobRef.current;
  }, []);

  const goTo = (next: Phase, status = '') => {
    moveFocusRef.current = true;
    setPhase(next);
    setMessage(status);
  };

  const closeCamera = useCallback(() => {
    stopStream(streamRef.current);
    streamRef.current = null;
  }, []);

  useEffect(
    () => () => {
      jobRef.current += 1;
      closeCamera();
      if (uploadIdRef.current) cancelUpload(uploadIdRef.current);
    },
    [closeCamera],
  );

  // Frees the memory of the previous picture
  useEffect(() => () => image?.bitmap.close?.(), [image]);

  useEffect(() => {
    if (phase === 'camera' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play()?.catch(() => undefined);
    }
    // The control that was used is gone, so focus goes to the panel that replaced it
    if (moveFocusRef.current && phase !== 'working') {
      moveFocusRef.current = false;
      panelRef.current?.focus();
    }
  }, [phase, replacing, showSaved, cameraNumber]);

  const place = useMemo(
    () => (captureLocation ? findPlace(image?.info.location ?? null) : null),
    [captureLocation, image],
  );

  const preview = useMemo(
    () => (image && phase === 'review' ? renderImage(image.bitmap, edits, PREVIEW_SIDE) : null),
    [image, edits, phase],
  );

  const reset = () => {
    startJob();
    closeCamera();
    setImage(null);
    setHistory([NO_EDITS]);
    setPrepared(null);
    setCode(null);
    setPendingLink(null);
    setAskLimit(null);
    setError('');
  };

  const fail = (text: string, next: Phase = 'idle') => {
    setError(text);
    goTo(next);
  };

  const prepare = async (source: LoadedImage, nextEdits: Edits, isCurrent: () => boolean) => {
    const limitBytes = getLimitBytes(maxFileSizeKB, getPegaLimitMB());
    const mustAsk = compress && askBeforeCompress && !compressAgreedRef.current;
    setAskLimit(null);
    setPrepared(null);
    setCode(null);
    setError('');
    goTo('working', t('Preparing the image'));
    try {
      // Compressing a large image blocks the page for a moment, so the message has to be visible first
      await nextPaint();
      if (!isCurrent()) return;
      const result = await prepareImage(source.file, source.type, source.bitmap, nextEdits, {
        limitBytes,
        compress: compress && !mustAsk,
      });
      if (!isCurrent()) return;
      if (readCodes) {
        setMessage(t('Looking for a barcode'));
        await nextPaint();
        if (!isCurrent()) return;
        // Reads the edited image, so a code that the user hid or cropped away is not saved
        setCode(tryCheck(() => readCode(renderImage(source.bitmap, nextEdits, CODE_SIDE))));
      }
      setPrepared(result);
      const warned = source.quality?.blurry || source.quality?.dark;
      goTo(
        'review',
        warned ? t('Image ready, but it may be hard to read. Check it.') : t('Image ready. Check it, then use it.'),
      );
    } catch (reason) {
      if (!isCurrent()) return;
      if (mustAsk && reason instanceof ImageTooLargeError) {
        setAskLimit(limitBytes);
        goTo('review', t('This image is over the limit. You can compress it.'));
        return;
      }
      fail(
        reason instanceof ImageTooLargeError
          ? t('This image is over the {0} limit. Crop it or choose a smaller one.', formatSize(limitBytes))
          : t('This image could not be processed. Choose another one.'),
        'review',
      );
    }
  };

  const loadImage = async (file: Blob, name: string, source: ImageSource, cameraInfo?: ExifInfo) => {
    const isCurrent = startJob();
    setError('');
    goTo('working', t('Reading the image'));
    try {
      const buffer = await file.arrayBuffer();
      const type = detectImageType(buffer);
      if (!type) {
        if (isCurrent()) fail(t('This file is not a supported image. Use a JPEG, PNG, WebP or HEIC image.'));
        return;
      }
      // Metadata is read before anything else, because editing and compression remove it from the file
      const info = cameraInfo ?? (await readExif(buffer));
      const bitmap = await decodeImage(new Blob([buffer], { type }));
      if (!isCurrent()) {
        bitmap.close?.();
        return;
      }
      // Keeps the user's file as it is, but with the type found in its content
      const loaded: LoadedImage = {
        file: new Blob([buffer], { type }),
        name,
        type,
        source,
        info,
        bitmap,
        quality: warnQuality ? tryCheck(() => checkQuality(bitmap)) : null,
      };
      compressAgreedRef.current = false;
      setImage(loaded);
      setHistory([NO_EDITS]);
      await prepare(loaded, NO_EDITS, isCurrent);
    } catch {
      if (isCurrent()) fail(t('This browser cannot open the image. Use a JPEG or PNG image.'));
    }
  };

  const openCamera = async () => {
    const isCurrent = startJob();
    setError('');
    setMessage(t('Starting the camera'));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: preferredCamera }, ...VIDEO_SIZE },
      });
      if (!isCurrent()) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      setCameraNumber((number) => number + 1);
      goTo('camera', t('The camera is on'));
      // Browsers list the cameras only after the user has allowed one
      const several = allowCameraSwitch && (await hasSeveralCameras());
      if (isCurrent()) setCanSwitch(several);
    } catch {
      if (!isCurrent()) return;
      fail(
        allowUpload
          ? t('The camera is blocked or not available. You can choose an image instead.')
          : t('The camera is blocked or not available. Allow the camera in your browser and try again.'),
      );
    }
  };

  const switchCamera = async () => {
    const isCurrent = startJob();
    const previous = streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const open = (camera: MediaTrackConstraints) =>
      navigator.mediaDevices.getUserMedia({ video: { ...camera, ...VIDEO_SIZE } });
    setError('');
    setMessage(t('Switching the camera'));
    try {
      const next = await getOtherCamera(streamRef.current);
      if (!isCurrent()) return;
      // Many phones can't open a second camera while the first one is on
      closeCamera();
      let failed = !next;
      const stream = await open(next ?? { facingMode: { ideal: preferredCamera } }).catch(() => {
        failed = true;
        return open(previous ? { deviceId: { exact: previous } } : { facingMode: { ideal: preferredCamera } });
      });
      if (!isCurrent()) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      setCameraNumber((number) => number + 1);
      setMessage(failed ? '' : t('The camera is switched'));
      if (failed) setError(t('The other camera is not available.'));
    } catch {
      if (!isCurrent()) return;
      closeCamera();
      fail(t('The camera is blocked or not available. Allow the camera in your browser and try again.'));
    }
  };

  const takePhoto = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) {
      setError(t('The camera is still starting. Try again in a moment.'));
      return;
    }
    const isCurrent = startJob();
    const takenAt = new Date();
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    closeCamera();
    setError('');
    goTo('working', captureLocation ? t('Getting your location') : t('Reading the image'));

    const [blob, location] = await Promise.all([
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.95);
      }),
      captureLocation ? getLocation() : null,
    ]);
    if (!isCurrent()) return;
    if (!blob) {
      fail(t('This image could not be processed. Choose another one.'));
      return;
    }
    await loadImage(blob, 'photo', 'Camera', describeCameraPhoto(takenAt, location));
  };

  const applyEdits = (nextEdits: Edits) => {
    if (!image) return;
    setHistory((current) => [...current, nextEdits]);
    prepare(image, nextEdits, startJob());
  };

  const agreeToCompress = () => {
    if (!image) return;
    compressAgreedRef.current = true;
    prepare(image, edits, startJob());
  };

  const undo = () => {
    if (!image || history.length < 2) return;
    const nextHistory = history.slice(0, -1);
    setHistory(nextHistory);
    prepare(image, nextHistory[nextHistory.length - 1], startJob());
  };

  const resetEdits = () => {
    if (!image) return;
    setHistory([NO_EDITS]);
    prepare(image, NO_EDITS, startJob());
  };

  const setFieldValue = (nextValue: string) => {
    const actions = pConn.getActionsApi();
    const propName = pConn.getStateProps().value;
    pConn.clearErrorMessages?.({ property: propName });
    actions.updateFieldValue(propName, nextValue);
    actions.triggerFieldChange(propName, nextValue);
  };

  const getSavedAttachmentId = (): string => {
    const path = toPropertyPath(props.attachmentIdProperty);
    return (path && pConn.getValue(path)) || '';
  };

  const save = async (retry: PendingLink | null) => {
    const isCurrent = startJob();
    const caseId = getCaseId(pConn);
    const result = retry?.prepared ?? prepared;
    if (!image || !result) return;
    if (!caseId) {
      setError(t('The case does not exist yet. Save the image after the case is created.'));
      return;
    }

    const previousId = getSavedAttachmentId();
    const fileName = retry?.fileName ?? buildFileName(image.name, result.type, new Date());
    setError('');
    setProgress(0);
    goTo('saving', t('Saving the image'));

    try {
      let uploaded = retry?.error.uploaded;
      if (!uploaded) {
        uploadIdRef.current = createRequestId();
        uploaded = await uploadFile(result.blob, fileName, uploadIdRef.current, context, (percent) => {
          if (isCurrent()) setProgress(percent);
        });
        uploadIdRef.current = '';
        if (!isCurrent()) return;
      }
      const attachmentId = await linkFile(uploaded, caseId, attachmentCategory?.trim() || 'File', context);
      if (!isCurrent()) return;

      const metadata = buildMetadata({
        source: image.source,
        info: image.info,
        fileName,
        fileType: result.type,
        originalBytes: image.file.size,
        finalBytes: result.blob.size,
        width: result.width,
        height: result.height,
        edited: hasEdits(edits),
        overlayText: edits.text?.value ?? null,
        code,
        quality: image.quality,
        attachmentId: attachmentId || null,
        includeLocation: captureLocation,
      });
      writeMetadata(pConn.getActionsApi(), props, metadata);
      setFieldValue(fileName);

      // The new image is safe, so the old one can go
      const oldImageStays = !!value && !(await removeAttachment(previousId, context));
      if (!isCurrent()) return;
      reset();
      setReplacing(false);
      goTo('idle', t('The image is saved'));
      if (oldImageStays) setError(t('The new image is saved, but the old one is still attached to the case.'));
    } catch (reason) {
      uploadIdRef.current = '';
      if (!isCurrent()) return;
      const linkError = reason instanceof LinkError ? reason : null;
      setPendingLink(linkError ? { error: linkError, fileName, prepared: result } : null);
      fail(
        linkError
          ? t('The image was uploaded but not added to the case. Try again.')
          : t('The image could not be uploaded. Check your connection and try again.'),
        'review',
      );
    }
  };

  const remove = async () => {
    const isCurrent = startJob();
    setConfirmRemove(false);
    setError('');
    goTo('saving', t('Removing the image'));
    const removed = await removeAttachment(getSavedAttachmentId(), context);
    if (!isCurrent()) return;
    writeMetadata(pConn.getActionsApi(), props, null);
    setFieldValue('');
    goTo('idle', t('The image is removed'));
    if (!removed) setError(t('The field is empty now, but the image is still attached to the case.'));
  };

  const startOver = () => {
    reset();
    goTo('idle');
  };

  if (displayMode === 'DISPLAY_ONLY' || readOnly) {
    const content = value ? <Text>{value}</Text> : <NoValue />;
    if (displayMode === 'DISPLAY_ONLY') return content;
    return <FieldValueList variant='stacked' fields={[{ name: hideLabel ? '' : label, value: content }]} />;
  }

  const qualityWarning = (() => {
    const { blurry, dark } = image?.quality ?? { blurry: false, dark: false };
    if (blurry && dark) return t('This image looks blurry and dark. Consider another one if the details matter.');
    if (blurry) return t('This image looks blurry. Consider another one if the details matter.');
    return dark ? t('This image looks dark. Consider another one if the details matter.') : '';
  })();

  const openEditor = (mode: EditMode) => {
    setEditMode(mode);
    goTo('edit');
  };

  const tools: Tool[] = [
    { mode: 'crop', allowed: allowCrop, label: labelOr(props.cropLabel, t('Crop')) },
    { mode: 'turn', allowed: allowRotate, label: labelOr(props.rotateLabel, t('Rotate')) },
    { mode: 'hide', allowed: allowHide, label: labelOr(props.hideDetailsLabel, t('Hide details')) },
    { mode: 'draw', allowed: allowDraw, label: labelOr(props.drawLabel, t('Draw')) },
    {
      mode: 'text',
      allowed: allowText,
      label: edits.text ? t('Change text') : labelOr(props.addTextLabel, t('Add text')),
    },
  ];

  const details =
    image && prepared
      ? [
          { name: t('Type'), value: prepared.type.replace('image/', '').toUpperCase() },
          {
            name: t('Size'),
            value:
              prepared.blob.size === image.file.size
                ? formatSize(prepared.blob.size)
                : t('{0}, was {1}', formatSize(prepared.blob.size), formatSize(image.file.size)),
          },
          { name: t('Dimensions'), value: `${prepared.width} × ${prepared.height}` },
          { name: t('Taken on'), value: image.info.takenOn?.replace('T', ' ') ?? t('Not available') },
          ...(captureLocation
            ? [
                {
                  name: t('Location'),
                  value: image.info.location
                    ? `${image.info.location.latitude.toFixed(5)}, ${image.info.location.longitude.toFixed(5)}`
                    : t('Not available'),
                },
                { name: t('Nearest place'), value: place ?? t('Not available') },
              ]
            : []),
          ...(readCodes
            ? [
                {
                  name: t('Barcode'), // Text on its own would turn a web address into a link, and a scanned address can't be trusted
                  value: <Text>{code ? `${code.value} (${code.format})` : t('None found')}</Text>,
                },
              ]
            : []),
        ]
      : [];

  return (
    <StyledCameraCapture $look={look}>
      <FormField
        as='fieldset'
        labelAs='legend'
        label={label}
        labelHidden={hideLabel}
        required={required}
        disabled={disabled}
        status={error || validatemessage ? 'error' : undefined}
        info={error || validatemessage || helperText}
        testId={testId}
      >
        <div className='frame'>
          <VisuallyHiddenText role='status' aria-live='polite'>
            {message}
          </VisuallyHiddenText>
          <div ref={panelRef} className='panel' tabIndex={-1}>
            {showSaved && (
              <Flex container={{ direction: 'column', gap: 1 }}>
                <Text>{t('Saved image: {0}', value)}</Text>
                {confirmRemove ? (
                  <div className='buttons'>
                    <Text>{t('Remove this image from the case?')}</Text>
                    <Button variant='primary' data-look='main' onClick={remove} disabled={disabled}>
                      {t('Yes, remove it')}
                    </Button>
                    <Button onClick={() => setConfirmRemove(false)}>{t('Keep it')}</Button>
                  </div>
                ) : (
                  <div className='buttons'>
                    <Button
                      disabled={disabled}
                      onClick={() => {
                        setError('');
                        setReplacing(true);
                        goTo('idle');
                      }}
                    >
                      {labelOr(props.replaceLabel, t('Replace'))}
                    </Button>
                    <Button disabled={disabled} onClick={() => setConfirmRemove(true)}>
                      {labelOr(props.removeLabel, t('Remove'))}
                    </Button>
                  </div>
                )}
              </Flex>
            )}

            {phase === 'idle' && !showSaved && (
              <Flex container={{ direction: 'column', gap: 1 }}>
                <div className='buttons'>
                  {allowCamera && (
                    <Button variant='primary' data-look='main' onClick={openCamera} disabled={disabled}>
                      {labelOr(props.openCameraLabel, t('Open camera'))}
                    </Button>
                  )}
                  {replacing && (
                    <Button
                      onClick={() => {
                        reset();
                        setReplacing(false);
                        goTo('idle');
                      }}
                    >
                      {t('Keep the saved image')}
                    </Button>
                  )}
                </div>
                {allowUpload && (
                  <FileInput
                    label={labelOr(props.chooseImageLabel, t('Choose an image'))}
                    accept={ACCEPT}
                    disabled={disabled}
                    onFilesAdded={(files) => {
                      if (files[0]) loadImage(files[0], files[0].name, 'Upload');
                    }}
                  />
                )}
              </Flex>
            )}

            {phase === 'camera' && (
              <Flex container={{ direction: 'column', gap: 1 }}>
                <video
                  ref={videoRef}
                  className='camera-video'
                  autoPlay
                  playsInline
                  muted
                  aria-label={t('Camera view')}
                />
                <div className='buttons'>
                  <Button variant='primary' data-look='main' onClick={takePhoto}>
                    {labelOr(props.takePhotoLabel, t('Take photo'))}
                  </Button>
                  {canSwitch && (
                    <Button onClick={switchCamera}>{labelOr(props.switchCameraLabel, t('Switch camera'))}</Button>
                  )}
                  <Button onClick={startOver}>{labelOr(props.turnOffCameraLabel, t('Turn off camera'))}</Button>
                </div>
              </Flex>
            )}

            {(phase === 'working' || phase === 'saving') && (
              <Flex container={{ gap: 1, alignItems: 'center' }} aria-busy='true'>
                <Progress placement='inline' variant='ring' />
                <Text>{progress > 0 && phase === 'saving' ? t('{0} ({1}%)', message, progress) : message}</Text>
              </Flex>
            )}

            {phase === 'edit' && image && (
              <ImageEditor
                mode={editMode}
                image={image.bitmap}
                edits={edits}
                maxTextLength={maxTextLength}
                t={t}
                onApply={applyEdits}
                onCancel={() => goTo('review')}
              />
            )}

            {phase === 'review' && image && preview && (
              <Flex container={{ direction: 'column', gap: 1 }}>
                <ImagePreview
                  image={preview}
                  label={edits.text ? t('Image with the text: {0}', edits.text.value) : t('Image to save')}
                />
                {qualityWarning && (
                  <div className='notice'>
                    <Text>{qualityWarning}</Text>
                  </div>
                )}
                {askLimit !== null && (
                  <div className='notice'>
                    <Text as='p'>
                      {image.file.size > askLimit
                        ? t('This image is {0}. The limit is {1}.', formatSize(image.file.size), formatSize(askLimit))
                        : t('With your changes, this image is over the {0} limit.', formatSize(askLimit))}
                    </Text>
                    <div className='buttons'>
                      <Button variant='primary' data-look='main' disabled={disabled} onClick={agreeToCompress}>
                        {t('Compress to {0}', formatSize(askLimit))}
                      </Button>
                    </div>
                  </div>
                )}
                {details.length > 0 && <FieldValueList fields={details} />}
                <div className='buttons'>
                  <Button
                    variant={askLimit === null ? 'primary' : 'secondary'}
                    data-look={askLimit === null ? 'main' : undefined}
                    disabled={!prepared || disabled}
                    onClick={() => {
                      save(pendingLink);
                    }}
                  >
                    {pendingLink ? t('Try again') : labelOr(props.useImageLabel, t('Use this image'))}
                  </Button>
                  {!pendingLink && <ToolButtons tools={tools} onOpen={openEditor} />}
                  {history.length > 1 && !pendingLink && <Button onClick={undo}>{t('Undo')}</Button>}
                  {hasEdits(edits) && !pendingLink && <Button onClick={resetEdits}>{t('Reset')}</Button>}
                  <Button onClick={startOver}>{labelOr(props.chooseAnotherLabel, t('Choose another'))}</Button>
                </div>
              </Flex>
            )}
          </div>
        </div>
      </FormField>
    </StyledCameraCapture>
  );
};

export default withConfiguration(AlamaticzCustomCameraCapture);
