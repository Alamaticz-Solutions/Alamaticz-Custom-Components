export type AppearanceProps = {
  /** Hex code such as #0B5FFF. Blank keeps the Pega theme. */
  buttonColor?: string;
  /** Blank picks black or white, whichever is easier to read */
  buttonTextColor?: string;
  otherButtonColor?: string;
  otherButtonTextColor?: string;
  buttonShape?: 'theme' | 'square' | 'rounded' | 'pill';
  buttonLayout?: 'start' | 'center' | 'end' | 'stretch';
  fontFamily?: 'theme' | 'system' | 'arial' | 'verdana' | 'georgia' | 'monospace';
  /** A font that the page already loads. Used instead of the font family. */
  customFont?: string;
  fontSize?: 'theme' | 'small' | 'medium' | 'large';
  /** Text inside the frame */
  textColor?: string;
  borderStyle?: 'none' | 'solid' | 'dashed' | 'dotted';
  /** In pixels */
  borderWidth?: number | string;
  borderColor?: string;
  /** Roundness of the frame corners, in pixels */
  cornerRadius?: number | string;
  backgroundColor?: string;
};

/** Values that are safe to put in a style sheet. Anything missing keeps the Pega theme. */
export type Look = {
  main: ButtonLook | null;
  other: ButtonLook | null;
  buttonRadius: string | null;
  buttonLayout: 'start' | 'center' | 'end' | 'stretch';
  font: string | null;
  fontSize: string | null;
  textColor: string | null;
  border: { width: number; style: string; color: string | null } | null;
  radius: number;
  background: string | null;
};
export type ButtonLook = { background: string | null; hover: string | null; text: string | null };

const BUTTON_RADIUS: Record<string, string> = { square: '0', rounded: '0.5rem', pill: '10rem' };
const FONT_SIZES: Record<string, string> = { small: '0.75rem', medium: '1rem', large: '1.25rem' };
const FONTS: Record<string, string> = {
  system: 'system-ui, sans-serif',
  arial: 'Arial, Helvetica, sans-serif',
  verdana: 'Verdana, Geneva, sans-serif',
  georgia: 'Georgia, serif',
  monospace: '"Courier New", monospace',
};

/** Accepts only hex codes, so a setting can never add other styles to the page. */
export const toHex = (value?: string): string | null => {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value?.trim() ?? '');
  if (!match) return null;
  const digits = match[1].toLowerCase();
  return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits}`;
};

const toChannels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Brightness as defined by WCAG, from 0 to 1 */
const getLuminance = (hex: string) => {
  const [red, green, blue] = toChannels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

export const getContrast = (first: string, second: string): number => {
  const [light, dark] = [getLuminance(first), getLuminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

export const getReadableText = (background: string) =>
  getContrast(background, '#ffffff') >= getContrast(background, '#000000') ? '#ffffff' : '#000000';

/** Moves the color a little away from the text color, so the text stays readable while hovering. */
const getHover = (background: string, text: string) => {
  const target = getLuminance(text) > getLuminance(background) ? 0 : 255;
  const mixed = toChannels(background).map((channel) => Math.round(channel + (target - channel) * 0.15));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
};

const getButtonLook = (color?: string, textColor?: string): ButtonLook | null => {
  const background = toHex(color);
  const text = toHex(textColor) ?? (background && getReadableText(background));
  if (!background && !text) return null;
  return { background, text, hover: background && text && getHover(background, text) };
};

const toPixels = (value: number | string | undefined, fallback: number, max: number) => {
  const number = Number(value);
  return value !== undefined && value !== '' && number >= 0 ? Math.min(number, max) : fallback;
};

export const getLook = (props: AppearanceProps): Look => {
  const customFont = props.customFont?.trim() ?? '';
  const borderWidth = toPixels(props.borderWidth, 1, 20);
  const hasBorder = ['solid', 'dashed', 'dotted'].includes(props.borderStyle ?? '') && borderWidth > 0;
  const layout = props.buttonLayout ?? 'start';
  const background = toHex(props.backgroundColor);
  return {
    main: getButtonLook(props.buttonColor, props.buttonTextColor),
    other: getButtonLook(props.otherButtonColor, props.otherButtonTextColor),
    buttonRadius: BUTTON_RADIUS[props.buttonShape ?? ''] ?? null,
    buttonLayout: ['center', 'end', 'stretch'].includes(layout) ? layout : 'start',
    font: /^[\p{L}\p{N} _-]+$/u.test(customFont)
      ? `"${customFont}", sans-serif`
      : (FONTS[props.fontFamily ?? ''] ?? null),
    fontSize: FONT_SIZES[props.fontSize ?? ''] ?? null,
    // The theme's text could disappear on a new background, so readable text is chosen for it
    textColor: toHex(props.textColor) ?? (background && getReadableText(background)),
    border: hasBorder
      ? { width: borderWidth, style: props.borderStyle as string, color: toHex(props.borderColor) }
      : null,
    radius: toPixels(props.cornerRadius, 8, 100),
    background,
  };
};
