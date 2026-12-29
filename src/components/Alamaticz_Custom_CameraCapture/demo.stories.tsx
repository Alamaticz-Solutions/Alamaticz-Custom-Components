import { useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-webpack5';
import { AlamaticzCustomCameraCapture, type CameraCaptureProps } from './index';
import { METADATA_PROPERTIES, VALUE_PROPERTY, installMockPega, type MockOptions } from './mock';

type DemoProps = CameraCaptureProps & { mock?: MockOptions; showSavedValues?: boolean };

/** Shows what would be saved to the case. Saving is simulated: nothing leaves the browser. */
const Demo = ({ mock, showSavedValues = true, ...props }: DemoProps) => {
  const [values, setValues] = useState<Record<string, unknown>>({ [VALUE_PROPERTY]: props.value ?? '' });
  const pega = useMemo(() => {
    return installMockPega({
      ...mock,
      onChange: (name, value) => setValues((current) => ({ ...current, [name]: value })),
    });
  }, [mock]);

  return (
    <>
      <AlamaticzCustomCameraCapture
        {...props}
        value={String(values[VALUE_PROPERTY] ?? '')}
        getPConnect={pega.getPConnect}
      />
      {showSavedValues && values['.ImageMetadataJSON'] && (
        <section aria-label='Simulated case data'>
          <h2>Simulated case data</h2>
          <dl>
            {Object.entries(values).map(([name, value]) => (
              <div key={name}>
                <dt>
                  <strong>{name}</strong>
                </dt>
                <dd style={{ overflowWrap: 'anywhere' }}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
};

const meta = {
  title: 'Fields/Camera capture',
  component: AlamaticzCustomCameraCapture,
  render: (args) => <Demo {...args} />,
  argTypes: {
    getPConnect: { table: { disable: true } },
    preferredCamera: { control: 'select', options: ['environment', 'user'] },
    displayMode: { control: 'select', options: ['', 'DISPLAY_ONLY'] },
    buttonShape: { control: 'select', options: ['theme', 'square', 'rounded', 'pill'] },
    buttonLayout: { control: 'select', options: ['start', 'center', 'end', 'stretch'] },
    fontFamily: { control: 'select', options: ['theme', 'system', 'arial', 'verdana', 'georgia', 'monospace'] },
    fontSize: { control: 'select', options: ['theme', 'small', 'medium', 'large'] },
    borderStyle: { control: 'select', options: ['none', 'solid', 'dashed', 'dotted'] },
  },
  args: {
    ...METADATA_PROPERTIES,
    getPConnect: undefined,
    label: 'Passport photo page',
    helperText: 'Use a clear photo with all four corners visible.',
    value: '',
    validatemessage: '',
    hideLabel: false,
    disabled: false,
    readOnly: false,
    required: false,
    allowCamera: true,
    allowUpload: true,
    preferredCamera: 'environment',
    maxFileSizeKB: 2048,
    allowCameraSwitch: true,
    compressImages: true,
    askBeforeCompress: true,
    warnQuality: true,
    readCodes: false,
    allowCrop: true,
    allowRotate: true,
    allowHide: true,
    allowDraw: true,
    allowText: true,
    maxTextLength: 100,
    captureLocation: false,
    attachmentCategory: 'File',
    testId: 'camera-capture',
    buttonColor: '',
    buttonTextColor: '',
    otherButtonColor: '',
    otherButtonTextColor: '',
    buttonShape: 'theme',
    buttonLayout: 'start',
    fontFamily: 'theme',
    customFont: '',
    fontSize: 'theme',
    textColor: '',
    borderStyle: 'none',
    borderWidth: 1,
    borderColor: '',
    cornerRadius: 8,
    backgroundColor: '',
  },
} satisfies Meta<typeof AlamaticzCustomCameraCapture>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithLocation: Story = { args: { captureLocation: true } };

export const SmallLimit: Story = { args: { maxFileSizeKB: 200 } };

export const Limit100MB: Story = { args: { maxFileSizeKB: 102400 } };

export const UploadOnly: Story = { args: { allowCamera: false } };

export const IdentityDocument: Story = {
  args: {
    allowCrop: false,
    allowRotate: false,
    allowHide: false,
    allowDraw: false,
    allowText: false,
    required: true,
  },
};

export const ReadBarcode: Story = { args: { label: 'Asset tag', helperText: '', readCodes: true } };

export const CustomLook: Story = {
  args: {
    label: 'Damage photo',
    helperText: '',
    openCameraLabel: 'Photograph the damage',
    chooseImageLabel: 'Pick a photo from this device',
    useImageLabel: 'Attach to claim',
    buttonColor: '#0F6B4F',
    otherButtonColor: '#E3F1EC',
    buttonShape: 'pill',
    fontFamily: 'georgia',
    fontSize: 'medium',
    borderStyle: 'dashed',
    borderWidth: 2,
    borderColor: '#0F6B4F',
    cornerRadius: 16,
    backgroundColor: '#F6FBF9',
  },
};

export const Saved: Story = { args: { value: 'photo_20261228101500000.jpg' } };

export const ReadOnly: Story = { args: { value: 'photo_20261228101500000.jpg', readOnly: true } };

export const Disabled: Story = { args: { disabled: true } };

export const ValidationError: Story = { args: { required: true, validatemessage: 'Add an image to continue.' } };

export const UploadFails: Story = { render: (args) => <Demo {...args} mock={UPLOAD_FAILS} /> };

export const LinkFailsOnce: Story = { render: (args) => <Demo {...args} mock={LINK_FAILS_ONCE} /> };

const UPLOAD_FAILS: MockOptions = { failUpload: true };
const LINK_FAILS_ONCE: MockOptions = { linkFailures: 1 };
