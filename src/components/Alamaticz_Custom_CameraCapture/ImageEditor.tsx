import { useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, Flex, Input, Option, Select, Text, useUID } from '@pega/cosmos-react-core';
import {
  FULL_RECT,
  MIN_CROP,
  clamp,
  clampRect,
  isFullRect,
  renderImage,
  resizeRect,
  type Corner,
  type Drawable,
  type Edits,
  type Rect,
  type TextOverlay,
  type TextSize,
  type TextTone,
} from './edit';
import { ImagePreview } from './ImagePreview';

const PREVIEW_SIDE = 900;
const STEP = 0.02;
const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};
const DEFAULT_TEXT: TextOverlay = { value: '', x: 0.5, y: 0.9, size: 'medium', tone: 'light' };

export type Translate = (text: string, ...values: (string | number)[]) => string;
export type EditMode = 'crop' | 'text';

type ImageEditorProps = {
  mode: EditMode;
  image: Drawable;
  edits: Edits;
  maxTextLength: number;
  t: Translate;
  onApply: (edits: Edits) => void;
  onCancel: () => void;
};

type EditorPanelProps = Omit<ImageEditorProps, 'mode'>;

const CropEditor = ({ image, edits, t, onApply, onCancel }: EditorPanelProps) => {
  const hintId = useUID();
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; rect: Rect; corner: Corner | null } | null>(null);
  const [rect, setRect] = useState<Rect>(edits.crop ?? FULL_RECT);
  const preview = useMemo(() => renderImage(image, { crop: null, text: null }, PREVIEW_SIDE), [image]);

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    const corner = ((event.target as HTMLElement).dataset.corner as Corner | undefined) ?? null;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, rect, corner };
  };

  const drag = (event: PointerEvent<HTMLElement>) => {
    const start = dragRef.current;
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!start || !bounds?.width || !bounds.height) return;
    const dx = (event.clientX - start.x) / bounds.width;
    const dy = (event.clientY - start.y) / bounds.height;
    setRect(
      start.corner
        ? resizeRect(start.rect, start.corner, dx, dy)
        : clampRect({ ...start.rect, x: start.rect.x + dx, y: start.rect.y + dy }),
    );
  };

  const stopDrag = () => {
    dragRef.current = null;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const move = ARROWS[event.key];
    if (!move) return;
    event.preventDefault();
    setRect((current) =>
      event.shiftKey
        ? resizeRect(current, 'se', move[0], move[1])
        : clampRect({ ...current, x: current.x + move[0], y: current.y + move[1] }),
    );
  };

  const percent = (value: number) => Math.round(value * 100);
  const sliders: { key: keyof Rect; label: string; min: number }[] = [
    { key: 'x', label: t('Left edge'), min: 0 },
    { key: 'y', label: t('Top edge'), min: 0 },
    { key: 'width', label: t('Crop width'), min: MIN_CROP },
    { key: 'height', label: t('Crop height'), min: MIN_CROP },
  ];

  return (
    <Flex container={{ direction: 'column', gap: 1 }}>
      <Text as='p' id={hintId}>
        {t(
          'Drag the box or its corners. With a keyboard, use the arrow keys to move and Shift with the arrow keys to resize.',
        )}
      </Text>
      <div className='stage' ref={stageRef}>
        <ImagePreview image={preview} label={t('Image to crop')} />
        <div
          className='crop-box'
          // The box needs keyboard focus, and the sliders below give the same control with standard inputs
          role='group'
          tabIndex={0}
          aria-label={t('Crop area')}
          aria-describedby={hintId}
          style={{
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${rect.width * 100}%`,
            height: `${rect.height * 100}%`,
          }}
          onKeyDown={onKeyDown}
          onPointerDown={startDrag}
          onPointerMove={drag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
        >
          {CORNERS.map((corner) => (
            <span key={corner} className={`corner corner-${corner}`} data-corner={corner} aria-hidden='true' />
          ))}
        </div>
      </div>
      <div className='sliders'>
        {sliders.map(({ key, label, min }) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type='range'
              min={percent(min)}
              max={100}
              value={percent(rect[key])}
              aria-valuetext={`${percent(rect[key])}%`}
              onChange={(event) => {
                const value = Number(event.target.value) / 100;
                // Growing the box past an edge moves it back inside instead of blocking the change
                setRect((current) => clampRect({ ...current, [key]: value }));
              }}
            />
          </label>
        ))}
      </div>
      <div className='buttons'>
        <Button variant='primary' onClick={() => onApply({ ...edits, crop: isFullRect(rect) ? null : rect })}>
          {t('Apply crop')}
        </Button>
        <Button onClick={() => setRect(FULL_RECT)}>{t('Use whole image')}</Button>
        <Button onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </Flex>
  );
};

const TextEditor = ({ image, edits, maxTextLength, t, onApply, onCancel }: EditorPanelProps) => {
  const hintId = useUID();
  const draggingRef = useRef(false);
  const [overlay, setOverlay] = useState<TextOverlay>(edits.text ?? DEFAULT_TEXT);
  const base = useMemo(() => renderImage(image, { crop: edits.crop, text: null }, PREVIEW_SIDE), [image, edits.crop]);
  const preview = useMemo(() => renderImage(base, { crop: null, text: overlay }), [base, overlay]);

  const update = (change: Partial<TextOverlay>) => setOverlay((current) => ({ ...current, ...change }));

  const placeAt = (event: PointerEvent<HTMLElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    update({
      x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const move = ARROWS[event.key];
    if (!move) return;
    event.preventDefault();
    setOverlay((current) => ({
      ...current,
      x: clamp(current.x + move[0], 0, 1),
      y: clamp(current.y + move[1], 0, 1),
    }));
  };

  const value = overlay.value.trim();

  return (
    <Flex container={{ direction: 'column', gap: 1 }}>
      <Input
        label={t('Text on the image')}
        autoComplete='off'
        value={overlay.value}
        maxLength={maxTextLength}
        info={t('Up to {0} characters. The text becomes part of the saved image.', maxTextLength)}
        onChange={(event: ChangeEvent<HTMLInputElement>) => update({ value: event.target.value })}
      />
      <Flex container={{ gap: 2, wrap: 'wrap' }}>
        <Select
          label={t('Text size')}
          value={overlay.size}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => update({ size: event.target.value as TextSize })}
        >
          <Option value='small'>{t('Small')}</Option>
          <Option value='medium'>{t('Medium')}</Option>
          <Option value='large'>{t('Large')}</Option>
        </Select>
        <Select
          label={t('Text color')}
          value={overlay.tone}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => update({ tone: event.target.value as TextTone })}
        >
          <Option value='light'>{t('Light text')}</Option>
          <Option value='dark'>{t('Dark text')}</Option>
        </Select>
      </Flex>
      <Text as='p' id={hintId}>
        {t('Select a place on the image to move the text there, or drag it. With a keyboard, use the arrow keys.')}
      </Text>
      <div
        className='stage text-stage'
        role='group'
        tabIndex={0}
        aria-label={t('Text position')}
        aria-describedby={hintId}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          draggingRef.current = true;
          placeAt(event);
        }}
        onPointerMove={(event) => {
          if (draggingRef.current) placeAt(event);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        <ImagePreview image={preview} label={value ? t('Image with the text: {0}', value) : t('Image without text')} />
      </div>
      <div className='buttons'>
        <Button
          variant='primary'
          onClick={() => onApply({ ...edits, text: value ? { ...overlay, value } : null })}
          disabled={!value && !edits.text}
        >
          {t('Apply text')}
        </Button>
        {edits.text && <Button onClick={() => onApply({ ...edits, text: null })}>{t('Remove text')}</Button>}
        <Button onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </Flex>
  );
};

export const ImageEditor = ({ mode, ...props }: ImageEditorProps) =>
  mode === 'crop' ? <CropEditor {...props} /> : <TextEditor {...props} />;
