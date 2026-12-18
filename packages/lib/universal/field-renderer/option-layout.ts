import { DEFAULT_STANDARD_FONT_SIZE } from '../../constants/pdf';
import type { TCheckboxFieldMeta, TRadioFieldMeta } from '../../types/field-meta';
import { calculateFieldPosition, calculateMultiItemPosition, type FieldToRender } from './field-renderer';

export type OptionMeta = TRadioFieldMeta | TCheckboxFieldMeta;
type Field = Pick<FieldToRender, 'positionX' | 'positionY' | 'width' | 'height' | 'fieldMeta'>;
type Page = { width: number; height: number };
type Point = { x: number; y: number };
export const optionPadding = 2;

export const getOptionBoxes = (meta: OptionMeta, width: number, height: number) => {
  const size = meta.fontSize ?? DEFAULT_STANDARD_FONT_SIZE;
  const values = meta.values ?? [];
  return values.map(({ id }, index) => {
    const box = meta.optionLayout?.boxes.find((item) => item.id === id);
    if (box) {
      return { id, x: box.x * width, y: box.y * height, width: box.width * width, height: box.height * height };
    }
    const { itemInputX, itemInputY } = calculateMultiItemPosition({
      fieldWidth: width,
      fieldHeight: height,
      itemCount: values.length,
      itemIndex: index,
      itemSize: size,
      spacingBetweenItemAndText: 8,
      fieldPadding: 8,
      direction: meta.direction,
      type: meta.type,
    });
    const inset = optionPadding + (meta.type === 'radio' ? size / 2 : 0);
    return {
      id,
      x: itemInputX - inset,
      y: itemInputY - inset,
      width: size + 2 * optionPadding,
      height: size + 2 * optionPadding,
    };
  });
};

export const layoutOptions = (field: Field, meta: OptionMeta, page: Page, move?: { index: number; delta: Point }) => {
  const prev = field.fieldMeta;
  const values = meta.values ?? [];
  if (!prev || (prev.type !== 'checkbox' && prev.type !== 'radio') || !values.length) {
    return { fieldMeta: meta };
  }
  const { fieldX, fieldY, fieldWidth, fieldHeight } = calculateFieldPosition(field, page.width, page.height);
  const previous = getOptionBoxes(prev, fieldWidth, fieldHeight);
  const first = previous[0];
  if (!first) {
    return { fieldMeta: meta };
  }

  const horizontal = meta.direction === 'horizontal';
  const freeform = Boolean(meta.optionLayout?.freeform);
  const side = (meta.fontSize ?? DEFAULT_STANDARD_FONT_SIZE) + 2 * optionPadding;
  const axis = horizontal ? 'x' : 'y';
  const oldSpacing = previous[1] && prev.direction === meta.direction ? previous[1][axis] - first[axis] : 0;
  const requested = meta.optionLayout?.spacing ?? (oldSpacing > 0 ? oldSpacing : side + 6);
  const maxSpacing = ((horizontal ? page.width : page.height) - side) / Math.max(1, values.length - 1);
  const spacing = Math.min(maxSpacing, requested);
  const centerShift = (first.height - side) / 2;
  const start = { x: fieldX + first.x + centerShift, y: fieldY + first.y + centerShift };
  const boxes = values.map(({ id, value }, index) => {
    const existing = previous.find((box) => box.id === id);
    const labelWidth = meta.hideLabel || !value ? 0 : Math.ceil(value.length * (side - 4) * 0.65) + 10;
    const width = Math.min(
      page.width,
      horizontal && !freeform && index < values.length - 1
        ? Math.max(side, Math.min(spacing, side + labelWidth))
        : side + labelWidth,
    );
    let x = start.x + (horizontal ? spacing * index : 0);
    let y = start.y + (horizontal ? 0 : spacing * index);
    if (freeform && existing) {
      x = fieldX + existing.x + centerShift;
      y = fieldY + existing.y + centerShift;
    }
    if (move?.index === index) {
      x += move.delta.x;
      y += move.delta.y;
    }
    return { id, x, y, width, height: side };
  });
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  const shiftX = freeform ? 0 : Math.max(-left, Math.min(0, page.width - right));
  const shiftY = freeform ? 0 : Math.max(-top, Math.min(0, page.height - bottom));
  for (const box of boxes) {
    box.x = Math.max(0, Math.min(box.x + shiftX, page.width - box.width));
    box.y = Math.max(0, Math.min(box.y + shiftY, page.height - box.height));
  }
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - x;
  const height = Math.max(...boxes.map((b) => b.y + b.height)) - y;
  const optionLayout = {
    freeform,
    spacing,
    boxes: boxes.map((box) => ({
      id: box.id,
      x: (box.x - x) / width,
      y: (box.y - y) / height,
      width: Math.min(1, box.width / width),
      height: Math.min(1, box.height / height),
    })),
  };
  return {
    fieldMeta: { ...meta, optionLayout },
    positionX: (100 * x) / page.width,
    positionY: (100 * y) / page.height,
    width: (100 * width) / page.width,
    height: (100 * height) / page.height,
  };
};
