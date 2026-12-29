import { useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, Flex, Input, Option, Select, Text, VisuallyHiddenText, useUID } from '@pega/cosmos-react-core';
import {
  FULL_RECT,
  MIN_CROP,
  NO_EDITS,
  clamp,
  clampRect,
  fromCropView,
  getBounds,
  isCover,
  isFullRect,
  moveMark,
  renderImage,
  resizeRect,
  toCropView,
  turnEdits,
  type Corner,
  type Drawable,
  type Edits,
  type Mark,
  type MarkColor,
  type MarkKind,
  type Point,
  type Rect,
  type TextOverlay,
  type TextSize,
  type TextTone,
  type Turn,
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
const CENTER: Point = { x: 0.5, y: 0.5 };
const DEFAULT_TEXT: TextOverlay = { value: '', x: 0.5, y: 0.9, size: 'medium', tone: 'light' };

export type Translate = (text: string, ...values: (string | number)[]) => string;
export type EditMode = 'crop' | 'turn' | 'hide' | 'draw' | 'text';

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

type SlidersProps = {
  items: { key: string; label: string; value: number; min?: number; onChange: (value: number) => void }[];
};

const percent = (value: number) => Math.round(value * 100);

/** Gives the same control as dragging, with standard inputs. Values are fractions from 0 to 1. */
const Sliders = ({ items }: SlidersProps) => (
  <div className='sliders'>
    {items.map(({ key, label, value, min = 0, onChange }) => (
      <label key={key}>
        <span>{label}</span>
        <input
          type='range'
          min={percent(min)}
          max={100}
          value={percent(value)}
          aria-valuetext={`${percent(value)}%`}
          onChange={(event) => onChange(Number(event.target.value) / 100)}
        />
      </label>
    ))}
  </div>
);

const CropEditor = ({ image, edits, t, onApply, onCancel }: EditorPanelProps) => {
  const hintId = useUID();
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; rect: Rect; corner: Corner | null } | null>(null);
  const [rect, setRect] = useState<Rect>(edits.crop ?? FULL_RECT);
  const preview = useMemo(() => renderImage(image, { ...edits, crop: null, text: null }, PREVIEW_SIDE), [image, edits]);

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
      <Sliders
        items={sliders.map(({ key, label, min }) => ({
          key,
          label,
          min,
          value: rect[key],
          // Growing the box past an edge moves it back inside instead of blocking the change
          onChange: (value) => setRect((current) => clampRect({ ...current, [key]: value })),
        }))}
      />
      <div className='buttons'>
        <Button
          variant='primary'
          data-look='main'
          onClick={() => onApply({ ...edits, crop: isFullRect(rect) ? null : rect })}
        >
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
  const base = useMemo(() => renderImage(image, { ...edits, text: null }, PREVIEW_SIDE), [image, edits]);
  const preview = useMemo(() => renderImage(base, { ...NO_EDITS, text: overlay }), [base, overlay]);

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
          data-look='main'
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

const TurnEditor = ({ image, edits, t, onApply, onCancel }: EditorPanelProps) => {
  const [turned, setTurned] = useState<Edits>(edits);
  const [status, setStatus] = useState('');
  const preview = useMemo(() => renderImage(image, turned, PREVIEW_SIDE), [image, turned]);

  const turn = (change: Turn, message: string) => {
    setTurned((current) => turnEdits(current, change));
    setStatus(message);
  };

  return (
    <Flex container={{ direction: 'column', gap: 1 }}>
      <VisuallyHiddenText role='status' aria-live='polite'>
        {status}
      </VisuallyHiddenText>
      <div className='buttons'>
        <Button onClick={() => turn('left', t('Rotated left'))}>{t('Rotate left')}</Button>
        <Button onClick={() => turn('right', t('Rotated right'))}>{t('Rotate right')}</Button>
        <Button onClick={() => turn('flip', t('Flipped'))}>{t('Flip')}</Button>
      </div>
      <ImagePreview image={preview} label={t('Image to rotate or flip')} />
      <div className='buttons'>
        <Button
          variant='primary'
          data-look='main'
          disabled={turned.rotate === edits.rotate && turned.flip === edits.flip}
          onClick={() => onApply(turned)}
        >
          {t('Apply')}
        </Button>
        <Button onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </Flex>
  );
};

type MarkDrag = { from: Point; mark: Mark; part: 'start' | 'end' | 'whole'; index: number; isNew: boolean };

const getMarkKey = (index: number) => `mark-${index}`;

const MIN_MARK = 0.02;
const isTiny = (mark: Mark) => {
  const { width, height } = getBounds(mark);
  // An arrow can be level, but an area needs both sides
  return mark.kind === 'arrow' ? Math.max(width, height) < MIN_MARK : Math.min(width, height) < MIN_MARK / 2;
};
const isVisible = (mark: Mark) => {
  const { x, y, width, height } = getBounds(mark);
  return x < 1 && y < 1 && x + width > 0 && y + height > 0;
};
const withDefaultSize = (mark: Mark, center: Point): Mark =>
  moveMark({ ...mark, start: { x: 0, y: 0 }, end: { x: 0.25, y: 0.15 } }, center.x - 0.125, center.y - 0.075);

type MarksEditorProps = EditorPanelProps & { hiding: boolean };

/** Covers areas or draws shapes. Both are marks with two points, so they share one editor. */
const MarksEditor = ({ hiding, image, edits, t, onApply, onCancel }: MarksEditorProps) => {
  const hintId = useUID();
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<MarkDrag | null>(null);
  const belongsHere = (mark: Mark) => isCover(mark) === hiding;
  const [marks, setMarks] = useState<Mark[]>(() =>
    edits.marks.filter(belongsHere).map((mark) => toCropView(mark, edits.crop)),
  );
  const [selected, setSelected] = useState(-1);
  const [kind, setKind] = useState<MarkKind>(hiding ? 'black' : 'arrow');
  const [color, setColor] = useState<MarkColor>('red');

  const others = useMemo(() => edits.marks.filter((mark) => isCover(mark) !== hiding), [edits, hiding]);
  // Shapes are left out while hiding, because they are drawn on top of the covers
  const base = useMemo(
    () => renderImage(image, { ...edits, marks: hiding ? [] : others, text: null }, PREVIEW_SIDE),
    [image, edits, others, hiding],
  );
  const preview = useMemo(() => renderImage(base, { ...NO_EDITS, marks }), [base, marks]);

  const kinds: { kind: MarkKind; label: string }[] = hiding
    ? [
        { kind: 'black', label: t('Black out') },
        { kind: 'blur', label: t('Blur') },
      ]
    : [
        { kind: 'arrow', label: t('Arrow') },
        { kind: 'box', label: t('Box') },
        { kind: 'circle', label: t('Circle') },
      ];
  const nameOf = (mark: Mark) => kinds.find((item) => item.kind === mark.kind)?.label ?? '';
  const current = marks[selected];

  const replaceMark = (index: number, mark: Mark) =>
    setMarks((list) => list.map((item, position) => (position === index ? mark : item)));

  const addMark = (mark: Mark) => {
    setMarks([...marks, mark]);
    setSelected(marks.length);
  };

  const removeMark = (index: number) => {
    setMarks((list) => list.filter((_item, position) => position !== index));
    setSelected(-1);
    // The mark that had focus is gone
    stageRef.current?.focus();
  };

  const pointAt = (event: PointerEvent<HTMLElement>): Point | null => {
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return null;
    return {
      x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
    };
  };

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    const from = pointAt(event);
    if (!from || event.button > 0) return;
    const target = event.target as HTMLElement;
    const holder = target.closest<HTMLElement>('[data-mark]');
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (holder) {
      const index = Number(holder.dataset.mark);
      const part = (target.dataset.part as 'start' | 'end' | undefined) ?? 'whole';
      setSelected(index);
      dragRef.current = { from, mark: marks[index], part, index, isNew: false };
      return;
    }
    const mark: Mark = { kind, color, start: from, end: from };
    addMark(mark);
    dragRef.current = { from, mark, part: 'end', index: marks.length, isNew: true };
  };

  const drag = (event: PointerEvent<HTMLElement>) => {
    const active = dragRef.current;
    const point = active && pointAt(event);
    if (!active || !point) return;
    replaceMark(
      active.index,
      active.part === 'whole'
        ? moveMark(active.mark, point.x - active.from.x, point.y - active.from.y)
        : { ...active.mark, [active.part]: point },
    );
  };

  const stopDrag = () => {
    const active = dragRef.current;
    dragRef.current = null;
    if (!active?.isNew) return;
    // A tap without dragging places a mark of a useful size
    setMarks((list) =>
      list.map((item, position) =>
        position === active.index && isTiny(item) ? withDefaultSize(item, active.from) : item,
      ),
    );
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const mark = marks[index];
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeMark(index);
      return;
    }
    const move = ARROWS[event.key];
    if (!move) return;
    event.preventDefault();
    const end = { x: clamp(mark.end.x + move[0], 0, 1), y: clamp(mark.end.y + move[1], 0, 1) };
    replaceMark(index, event.shiftKey ? { ...mark, end } : moveMark(mark, move[0], move[1]));
  };

  const setPoint = (part: 'start' | 'end', axis: 'x' | 'y') => (value: number) =>
    replaceMark(selected, { ...current, [part]: { ...current[part], [axis]: value } });

  const apply = () => {
    const placed = marks.filter((mark) => !isTiny(mark)).map((mark) => fromCropView(mark, edits.crop));
    onApply({ ...edits, marks: [...others, ...placed] });
  };

  return (
    <Flex container={{ direction: 'column', gap: 1 }}>
      <Flex container={{ gap: 2, wrap: 'wrap', alignItems: 'end' }}>
        <Select
          label={hiding ? t('How to hide it') : t('Shape')}
          value={current?.kind ?? kind}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            const next = event.target.value as MarkKind;
            setKind(next);
            if (current) replaceMark(selected, { ...current, kind: next });
          }}
        >
          {kinds.map((item) => (
            <Option key={item.kind} value={item.kind}>
              {item.label}
            </Option>
          ))}
        </Select>
        {!hiding && (
          <Select
            label={t('Shape color')}
            value={current?.color ?? color}
            onChange={(event: ChangeEvent<HTMLSelectElement>) => {
              const next = event.target.value as MarkColor;
              setColor(next);
              if (current) replaceMark(selected, { ...current, color: next });
            }}
          >
            <Option value='red'>{t('Red')}</Option>
            <Option value='yellow'>{t('Yellow')}</Option>
            <Option value='blue'>{t('Blue')}</Option>
            <Option value='white'>{t('White')}</Option>
            <Option value='black'>{t('Black')}</Option>
          </Select>
        )}
      </Flex>
      <Text as='p' id={hintId}>
        {hiding
          ? t(
              'Drag over the part to hide. Black out is the safest choice for numbers and text. With a keyboard, add an area, then use the arrow keys to move it and Shift with the arrow keys to resize it.',
            )
          : t(
              'Drag on the image to draw. With a keyboard, add a shape, then use the arrow keys to move it and Shift with the arrow keys to resize it.',
            )}
      </Text>
      <div
        className='stage mark-stage'
        ref={stageRef}
        role='group'
        tabIndex={-1}
        aria-label={hiding ? t('Hidden areas') : t('Shapes')}
        aria-describedby={hintId}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      >
        <ImagePreview image={preview} label={hiding ? t('Image to hide parts of') : t('Image to draw on')} />
        {marks.map((mark, index) => {
          if (!isVisible(mark)) return null;
          const { x, y, width, height } = getBounds(mark);
          const place = (point: Point) => ({
            left: `calc(${width ? ((point.x - x) / width) * 100 : 0}% - 0.875rem)`,
            top: `calc(${height ? ((point.y - y) / height) * 100 : 0}% - 0.875rem)`,
          });
          return (
            <div
              // Marks have no identity of their own, and they are never reordered
              key={getMarkKey(index)}
              className={index === selected ? 'mark mark-selected' : 'mark'}
              data-mark={index}
              role='group'
              tabIndex={0}
              aria-label={`${nameOf(mark)} ${index + 1}`}
              aria-describedby={hintId}
              style={{
                left: `${x * 100}%`,
                top: `${y * 100}%`,
                width: `${width * 100}%`,
                height: `${height * 100}%`,
              }}
              onFocus={() => setSelected(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {index === selected && (
                <>
                  <span className='handle' data-part='start' aria-hidden='true' style={place(mark.start)} />
                  <span className='handle' data-part='end' aria-hidden='true' style={place(mark.end)} />
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className='buttons'>
        <Button onClick={() => addMark(withDefaultSize({ kind, color, start: CENTER, end: CENTER }, CENTER))}>
          {hiding ? t('Add area') : t('Add shape')}
        </Button>
        {current && <Button onClick={() => removeMark(selected)}>{t('Remove selected')}</Button>}
      </div>
      {current && (
        <Sliders
          items={[
            { key: 'startX', label: t('Start, across'), value: current.start.x, onChange: setPoint('start', 'x') },
            { key: 'startY', label: t('Start, down'), value: current.start.y, onChange: setPoint('start', 'y') },
            { key: 'endX', label: t('End, across'), value: current.end.x, onChange: setPoint('end', 'x') },
            { key: 'endY', label: t('End, down'), value: current.end.y, onChange: setPoint('end', 'y') },
          ]}
        />
      )}
      <div className='buttons'>
        <Button
          variant='primary'
          data-look='main'
          disabled={!marks.length && others.length === edits.marks.length}
          onClick={apply}
        >
          {t('Apply')}
        </Button>
        <Button onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </Flex>
  );
};

export const ImageEditor = ({ mode, ...props }: ImageEditorProps) => {
  switch (mode) {
    case 'crop':
      return <CropEditor {...props} />;
    case 'turn':
      return <TurnEditor {...props} />;
    case 'text':
      return <TextEditor {...props} />;
    default:
      return <MarksEditor {...props} hiding={mode === 'hide'} />;
  }
};
