import fs from 'fs';
import path from 'path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { composeStories } from '@storybook/react';
import * as DemoStories from './demo.stories';
import * as barcode from './barcode';
import config from './config.json';
import localizations from './localizations.json';
import { AlamaticzCustomCameraCapture } from './index';
import * as quality from './quality';
import { METADATA_PROPERTIES, VALUE_PROPERTY, addExif, createMockPega, type MockOptions } from './mock';

const { Default, IdentityDocument, UploadOnly, Saved, ReadOnly, Disabled, ValidationError } =
  composeStories(DemoStories);

const JPEG = addExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
  takenOn: '2026:12:20 14:05:00',
  model: 'Phone 1',
  latitude: [13, 5, 0, 'N'],
  longitude: [80, 16, 30, 'E'],
});

const makeFile = (data: BlobPart, name: string) => new File([data], name);

const renderField = (props: object = {}, options: MockOptions = {}) => {
  const pega = createMockPega(options);
  (window as any).PCore = pega.PCore;
  const element = (extra: object = {}) => (
    <AlamaticzCustomCameraCapture
      label='Photo'
      {...METADATA_PROPERTIES}
      getPConnect={pega.getPConnect}
      {...props}
      {...extra}
    />
  );
  const view = render(element());
  const sync = () => view.rerender(element({ value: String(pega.values[VALUE_PROPERTY] ?? '') }));
  return { pega, sync, ...view };
};

const chooseFile = (container: HTMLElement, file: File) => {
  const input = container.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
};

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const click = async (name: string | RegExp) => fireEvent.click(await button(name));

const track = { stop: jest.fn(), getSettings: jest.fn((): MediaTrackSettings => ({ deviceId: 'cam-1' })) };
const enumerateDevices = jest.fn();
const getUserMedia = jest.fn();

beforeEach(() => {
  (globalThis as any).createImageBitmap = jest.fn(async () => {
    const canvas: any = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    canvas.close = jest.fn();
    return canvas;
  });
  if (!globalThis.crypto.randomUUID) {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: () => 'request-1' });
  }
  track.stop.mockClear();
  track.getSettings.mockReset().mockReturnValue({ deviceId: 'cam-1' });
  enumerateDevices.mockReset().mockResolvedValue([{ kind: 'videoinput', deviceId: 'cam-1' }]);
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices } });
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('states', () => {
  it('offers the camera and upload', async () => {
    render(<Default />);
    expect(await button('Open camera')).toBeEnabled();
    expect(screen.getByRole('group', { name: 'Passport photo page' })).toBeVisible();
  });

  it('hides the camera when it is not allowed', () => {
    render(<UploadOnly />);
    expect(screen.queryByRole('button', { name: 'Open camera' })).toBeNull();
  });

  it('shows a saved image with its actions', async () => {
    render(<Saved />);
    expect(await button('Replace')).toBeVisible();
    expect(screen.getByText(/Saved image: photo_/)).toBeVisible();
  });

  it('shows only the file name when it is read-only', () => {
    render(<ReadOnly />);
    expect(screen.getByText(/photo_/)).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('disables the actions', async () => {
    render(<Disabled />);
    expect(await button('Open camera')).toBeDisabled();
  });

  it('shows the validation message', () => {
    render(<ValidationError />);
    expect(screen.getByText('Add an image to continue.')).toBeVisible();
  });
});

describe('upload', () => {
  it('saves the image, the separate properties and the JSON', async () => {
    const { pega, container, sync } = renderField({ captureLocation: 'true' });
    chooseFile(container, makeFile(JPEG, 'receipt.jpg'));
    await click('Use this image');
    await waitFor(() => expect(pega.values[VALUE_PROPERTY]).toMatch(/^receipt_\d+\.jpg$/));

    expect(pega.attachments).toHaveLength(1);
    expect(pega.uploads['temp-1'].size).toBe(JPEG.length);
    const json = JSON.parse(pega.values['.ImageMetadataJSON'] as string);
    expect(json).toMatchObject({
      source: 'Upload',
      takenOn: '2026-12-20T14:05:00',
      edited: false,
      attachmentId: 'LINK-ATTACHMENT temp-1',
      location: { longitude: 80.275, place: 'Chennai, India', source: 'EXIF' },
    });
    expect(pega.values['.ImageLatitude']).toBeCloseTo(13.083);
    expect(pega.values['.ImagePlace']).toBe('Chennai, India');
    sync();
    expect(await button('Replace')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('The image is saved');
  });

  it('leaves location out by default', async () => {
    const { pega, container } = renderField();
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageMetadataJSON']).toBeTruthy());
    expect(pega.values['.ImageLatitude']).toBe('');
    expect(pega.values['.ImagePlace']).toBe('');
    expect(JSON.parse(pega.values['.ImageMetadataJSON'] as string).location.source).toBe('None');
  });

  it('rejects a file that is not an image, whatever its name', async () => {
    const { pega, container } = renderField();
    chooseFile(container, makeFile('%PDF-1.7 not an image', 'fake.jpg'));
    expect(await screen.findByText(/not a supported image/)).toBeVisible();
    expect(pega.attachments).toHaveLength(0);
  });

  it('explains an image that the browser cannot open', async () => {
    (globalThis as any).createImageBitmap = jest.fn().mockRejectedValue(new Error('no decoder'));
    const { container } = renderField();
    chooseFile(container, makeFile(JPEG, 'a.heic'));
    expect(await screen.findByText(/browser cannot open the image/)).toBeVisible();
  });

  it('blocks a large image when compression is off', async () => {
    const { container } = renderField({ maxFileSizeKB: '0.1', compressImages: false });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    expect(await screen.findByText(/over the .* limit/)).toBeVisible();
    expect(await button('Use this image')).toBeDisabled();
  });

  describe('over the limit', () => {
    const LIMIT = 1024;
    const LARGE = new Uint8Array(2048);
    LARGE.set(JPEG);

    /** The first try is too large, so a lower quality is needed */
    const mockEncoder = () =>
      jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type, level = 1) => {
        callback(new Blob([new Uint8Array(Math.round(LIMIT * 1.5 * level))], { type }));
      });

    it('asks first, then compresses to the limit', async () => {
      mockEncoder();
      const { pega, container } = renderField({ maxFileSizeKB: 1 });
      chooseFile(container, makeFile(LARGE, 'a.jpg'));
      expect(await screen.findByText('This image is 2 KB. The limit is 1 KB.')).toBeVisible();
      expect(await button('Use this image')).toBeDisabled();
      await click('Compress to 1 KB');
      await waitFor(async () => expect(await button('Use this image')).toBeEnabled());
      expect(screen.queryByText(/The limit is/)).toBeNull();
      await click('Use this image');
      await waitFor(() => expect(pega.values[VALUE_PROPERTY]).toBeTruthy());
      expect(pega.uploads['temp-1'].size).toBeLessThanOrEqual(LIMIT);
    });

    it('does not ask when asking is off', async () => {
      mockEncoder();
      const { container } = renderField({ maxFileSizeKB: 1, askBeforeCompress: 'false' });
      chooseFile(container, makeFile(LARGE, 'a.jpg'));
      await waitFor(async () => expect(await button('Use this image')).toBeEnabled());
      expect(screen.queryByRole('button', { name: /^Compress/ })).toBeNull();
    });

    it('keeps the answer for later edits, and asks again for the next image', async () => {
      mockEncoder();
      const { container } = renderField({ maxFileSizeKB: 1 });
      chooseFile(container, makeFile(LARGE, 'a.jpg'));
      await click('Compress to 1 KB');
      await waitFor(async () => expect(await button('Use this image')).toBeEnabled());
      await click('Rotate');
      await click('Rotate right');
      await click('Apply');
      await waitFor(async () => expect(await button('Use this image')).toBeEnabled());
      await click('Choose another');
      chooseFile(container, makeFile(LARGE, 'b.jpg'));
      expect(await button('Compress to 1 KB')).toBeVisible();
    });
  });

  it('ignores a slow result after the field is gone', async () => {
    const { container, unmount, pega } = renderField();
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    unmount();
    await act(async () => {});
    expect(pega.values).toEqual({});
  });
});

describe('failures', () => {
  it('reports a failed upload and keeps the image', async () => {
    const { pega, container } = renderField({}, { failUpload: true });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    await click('Use this image');
    expect(await screen.findByText(/could not be uploaded/)).toBeVisible();
    expect(await button('Use this image')).toBeEnabled();
    expect(pega.values[VALUE_PROPERTY]).toBeUndefined();
  });

  it('repeats only the last step when linking fails', async () => {
    const { pega, container } = renderField({}, { linkFailures: 1 });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    await click('Use this image');
    await click('Try again');
    await waitFor(() => expect(pega.attachments).toHaveLength(1));
    expect(Object.keys(pega.uploads)).toHaveLength(1);
  });

  it('does not save before the case exists', async () => {
    const { pega, container } = renderField({}, { caseId: '' });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    await click('Use this image');
    expect(await screen.findByText(/case does not exist yet/)).toBeVisible();
    expect(pega.uploads).toEqual({});
  });
});

describe('replace and remove', () => {
  const saveFirst = async (options: MockOptions = {}) => {
    const field = renderField({}, options);
    chooseFile(field.container, makeFile(JPEG, 'first.jpg'));
    await click('Use this image');
    await waitFor(() => expect(field.pega.values[VALUE_PROPERTY]).toMatch(/^first/));
    field.sync();
    return field;
  };

  it('removes the old attachment after the new one is saved', async () => {
    const { pega, container } = await saveFirst();
    await click('Replace');
    chooseFile(container, makeFile(JPEG, 'second.jpg'));
    await click('Use this image');
    await waitFor(() => expect(pega.attachments.map((item) => item.fileName.split('_')[0])).toEqual(['second']));
    expect(pega.values['.ImageAttachmentID']).toBe('LINK-ATTACHMENT temp-2');
  });

  it('says so when the old attachment has to stay', async () => {
    const { pega, container } = await saveFirst({ failDelete: true });
    await click('Replace');
    chooseFile(container, makeFile(JPEG, 'second.jpg'));
    await click('Use this image');
    expect(await screen.findByText(/old one is still attached/)).toBeVisible();
    expect(pega.values[VALUE_PROPERTY]).toMatch(/^second/);
  });

  it('asks before removing, then clears everything', async () => {
    const { pega } = await saveFirst();
    await click('Remove');
    expect(pega.attachments).toHaveLength(1);
    await click('Yes, remove it');
    await waitFor(() => expect(pega.values[VALUE_PROPERTY]).toBe(''));
    expect(pega.attachments).toHaveLength(0);
    expect(pega.values['.ImageMetadataJSON']).toBe('');
  });
});

describe('editing', () => {
  const openReview = async (props: object = {}) => {
    const field = renderField(props);
    chooseFile(field.container, makeFile(JPEG, 'a.jpg'));
    await button('Use this image');
    return field;
  };

  it('crops with the keyboard and records the edit', async () => {
    const { pega } = await openReview();
    await click('Crop');
    const box = screen.getByRole('group', { name: 'Crop area' });
    for (let i = 0; i < 25; i += 1) fireEvent.keyDown(box, { key: 'ArrowLeft', shiftKey: true });
    await click('Apply crop');
    await waitFor(() => expect(screen.getByText('200 × 300')).toBeVisible());
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageEdited']).toBe(true));
    expect(pega.values['.ImageWidth']).toBe(200);
  });

  it('crops with the sliders', async () => {
    await openReview();
    await click('Crop');
    fireEvent.change(screen.getByRole('slider', { name: 'Crop height' }), { target: { value: '50' } });
    await click('Apply crop');
    await waitFor(() => expect(screen.getByText('400 × 150')).toBeVisible());
  });

  it('adds text, then undoes it', async () => {
    const { pega } = await openReview();
    await click('Add text');
    fireEvent.change(screen.getByRole('textbox', { name: 'Text on the image' }), { target: { value: ' Received ' } });
    await click('Apply text');
    expect(await screen.findByRole('img', { name: 'Image with the text: Received' })).toBeVisible();
    await click('Undo');
    await screen.findByRole('img', { name: 'Image to save' });
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageEdited']).toBe(false));
  });

  it('saves the text and resets both edits', async () => {
    const { pega } = await openReview();
    await click('Add text');
    fireEvent.change(screen.getByRole('textbox', { name: 'Text on the image' }), { target: { value: 'مرحبا' } });
    await click('Apply text');
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageOverlayText']).toBe('مرحبا'));
  });

  it('hides editing for identity documents', async () => {
    const { container } = render(<IdentityDocument />);
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    await button('Use this image');
    expect(screen.queryByRole('button', { name: 'Crop' })).toBeNull();
    ['Add text', 'Rotate', 'Hide details', 'Draw'].forEach((name) => {
      expect(screen.queryByRole('button', { name })).toBeNull();
    });
  });

  it('rotates and flips, then undoes both in one step', async () => {
    const { pega } = await openReview();
    await click('Rotate');
    expect(await button('Apply')).toBeDisabled();
    await click('Rotate right');
    await click('Flip');
    await click('Apply');
    expect(await screen.findByText('300 × 400')).toBeVisible();
    await click('Undo');
    expect(await screen.findByText('400 × 300')).toBeVisible();
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageEdited']).toBe(false));
  });

  it('hides an area with the keyboard and can remove it again', async () => {
    const { pega } = await openReview();
    await click('Hide details');
    await click('Add area');
    const area = screen.getByRole('group', { name: 'Black out 1' });
    const before = area.style.left;
    fireEvent.keyDown(area, { key: 'ArrowRight' });
    expect(area.style.left).not.toBe(before);
    fireEvent.keyDown(area, { key: 'ArrowRight', shiftKey: true });
    fireEvent.change(screen.getByRole('slider', { name: 'End, down' }), { target: { value: '90' } });
    await click('Apply');
    await click('Hide details');
    fireEvent.keyDown(screen.getByRole('group', { name: 'Black out 1' }), { key: 'Delete' });
    expect(screen.queryByRole('group', { name: 'Black out 1' })).toBeNull();
    await click('Cancel');
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageEdited']).toBe(true));
  });

  it('keeps hidden areas and drawings apart', async () => {
    await openReview();
    await click('Hide details');
    await click('Add area');
    await click('Apply');
    await click('Draw');
    expect(screen.queryByRole('group', { name: 'Black out 1' })).toBeNull();
    await click('Add shape');
    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'circle' } });
    expect(screen.getByRole('group', { name: 'Circle 1' })).toBeVisible();
    await click('Apply');
    await click('Hide details');
    expect(screen.getByRole('group', { name: 'Black out 1' })).toBeVisible();
  });
});

describe('photo checks', () => {
  afterEach(() => {
    jest.spyOn(quality, 'checkQuality').mockRestore();
    jest.spyOn(barcode, 'readCode').mockRestore();
  });

  it('warns about a blurry image but still saves it', async () => {
    jest.spyOn(quality, 'checkQuality').mockReturnValue({ blurry: true, dark: false });
    const { pega, container } = renderField();
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    expect(await screen.findByText(/looks blurry/)).toBeVisible();
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageQuality']).toBe('Blurry'));
  });

  it('does not check quality when the warning is off', async () => {
    const check = jest.spyOn(quality, 'checkQuality');
    const { pega, container } = renderField({ warnQuality: 'false' });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageMetadataJSON']).toBeTruthy());
    expect(check).not.toHaveBeenCalled();
    expect(pega.values['.ImageQuality']).toBe('');
  });

  it('shows and saves a barcode', async () => {
    jest.spyOn(barcode, 'readCode').mockReturnValue({ value: '4006381333931', format: 'EAN-13' });
    const { pega, container } = renderField({ readCodes: true });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    expect(await screen.findByText('4006381333931 (EAN-13)')).toBeVisible();
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageBarcode']).toBe('4006381333931'));
    expect(pega.values['.ImageBarcodeType']).toBe('EAN-13');
  });

  it('never turns a scanned web address into a link', async () => {
    jest.spyOn(barcode, 'readCode').mockReturnValue({ value: 'https://example.com/a', format: 'QR code' });
    const { container } = renderField({ readCodes: true });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    expect(await screen.findByText('https://example.com/a (QR code)')).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('still allows saving when a check fails', async () => {
    jest.spyOn(quality, 'checkQuality').mockImplementation(() => {
      throw new Error('no pixels');
    });
    jest.spyOn(barcode, 'readCode').mockImplementation(() => {
      throw new Error('no pixels');
    });
    const { pega, container } = renderField({ readCodes: true });
    chooseFile(container, makeFile(JPEG, 'a.jpg'));
    expect(await screen.findByText('None found')).toBeVisible();
    await click('Use this image');
    await waitFor(() => expect(pega.values[VALUE_PROPERTY]).toBeTruthy());
  });
});

describe('look', () => {
  it('uses custom button labels and ignores blank ones', async () => {
    renderField({ openCameraLabel: 'Scan the tag', chooseImageLabel: '  ' });
    expect(await button('Scan the tag')).toBeVisible();
    expect(screen.getByText('Choose an image')).toBeVisible();
  });

  it('applies the button color', async () => {
    renderField({ buttonColor: '#0F6B4F' });
    expect(await button('Open camera')).toHaveStyle({
      backgroundColor: 'rgb(15, 107, 79)',
      color: 'rgb(255, 255, 255)',
    });
  });
});

describe('camera', () => {
  const setVideoSize = () => {
    jest.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    jest.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
  };

  const mockPhoto = () =>
    jest
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((callback) => callback(new Blob([JPEG], { type: 'image/jpeg' })));

  const setLocation = (getCurrentPosition: jest.Mock) =>
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });

  it('takes a photo with the rear camera, saves it and turns the camera off', async () => {
    setVideoSize();
    mockPhoto();
    setLocation(jest.fn((success) => success({ coords: { latitude: 1.5, longitude: 2.5 } })));
    const { pega } = renderField({ captureLocation: true });
    await click('Open camera');
    await click('Take photo');
    expect(getUserMedia.mock.calls[0][0].video.facingMode).toEqual({ ideal: 'environment' });
    expect(track.stop).toHaveBeenCalled();
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageSource']).toBe('Camera'));
    expect(pega.values['.ImageLatitude']).toBe(1.5);
    expect(pega.values['.ImageLocationSource']).toBe('Device');
  });

  it('still saves the photo when location is refused or times out', async () => {
    setVideoSize();
    mockPhoto();
    setLocation(jest.fn((_success, failure) => failure({ code: 3 })));
    const { pega } = renderField({ captureLocation: true });
    await click('Open camera');
    await click('Take photo');
    await click('Use this image');
    await waitFor(() => expect(pega.values['.ImageLocationSource']).toBe('None'));
  });

  it('does not ask for location when it is off', async () => {
    setVideoSize();
    mockPhoto();
    const getCurrentPosition = jest.fn();
    setLocation(getCurrentPosition);
    renderField();
    await click('Open camera');
    await click('Take photo');
    await button('Use this image');
    expect(screen.queryByText('Nearest place')).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('keeps upload available when the camera is refused', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    const { container } = renderField();
    await click('Open camera');
    expect(await screen.findByText(/You can choose an image instead/)).toBeVisible();
    expect(container.querySelector('input[type=file]')).toBeEnabled();
  });

  it('turns the camera off when the user leaves', async () => {
    const { unmount } = renderField();
    await click('Open camera');
    await button('Take photo');
    unmount();
    expect(track.stop).toHaveBeenCalled();
  });
});

describe('switching cameras', () => {
  const TWO_CAMERAS = [
    { kind: 'audioinput', deviceId: 'mic' },
    { kind: 'videoinput', deviceId: 'cam-1' },
    { kind: 'videoinput', deviceId: 'cam-2' },
  ];

  it('offers it only with more than one camera, and only when allowed', async () => {
    const { unmount } = renderField();
    await click('Open camera');
    await button('Take photo');
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Switch camera' })).toBeNull();
    unmount();
    enumerateDevices.mockResolvedValue(TWO_CAMERAS);
    renderField({ allowCameraSwitch: false });
    await click('Open camera');
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Switch camera' })).toBeNull();
  });

  it('turns a phone from the rear camera to the front one', async () => {
    enumerateDevices.mockResolvedValue(TWO_CAMERAS);
    track.getSettings.mockReturnValue({ deviceId: 'cam-1', facingMode: 'environment' });
    renderField();
    await click('Open camera');
    await click('Switch camera');
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(getUserMedia.mock.calls[1][0].video.facingMode).toEqual({ ideal: 'user' });
    expect(track.stop).toHaveBeenCalled();
  });

  it('returns to the first camera when the next one fails', async () => {
    enumerateDevices.mockResolvedValue(TWO_CAMERAS);
    renderField();
    await click('Open camera');
    const switchButton = await button('Switch camera');
    getUserMedia.mockRejectedValueOnce(new Error('in use'));
    fireEvent.click(switchButton);
    expect(await screen.findByText('The other camera is not available.')).toBeVisible();
    expect(getUserMedia.mock.calls[1][0].video.deviceId).toEqual({ exact: 'cam-2' });
    expect(getUserMedia.mock.calls[2][0].video.deviceId).toEqual({ exact: 'cam-1' });
    expect(await button('Take photo')).toBeVisible();
  });
});

describe('configuration', () => {
  const read = (name: string) => fs.readFileSync(path.join(__dirname, name), 'utf8');

  it('lists every visible text for translation', () => {
    const source = read('index.tsx') + read('ImageEditor.tsx');
    const used = [...source.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
    expect(Object.keys(localizations.fields).sort()).toEqual([...new Set(used)].sort());
  });

  it('uses every setting', () => {
    const source = read('index.tsx') + read('attachments.ts') + read('appearance.ts');
    const collect = (items: any[]): string[] =>
      items.flatMap((item) => {
        if (item.properties) return collect(item.properties);
        return item.format === 'LABEL' ? [] : item.name;
      });
    const unused = collect(config.properties).filter((name) => name !== 'visibility' && !source.includes(name));
    expect(unused).toEqual([]);
  });
});
