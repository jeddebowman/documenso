import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';

export type Offset = { x: number; y: number };
export type Axis = keyof Offset;
export type Alignment = 'start' | 'center' | 'end' | 'distribute';
type Interval = { start: number; end: number };

const interval = (field: TLocalField, axis: Axis): Interval =>
  axis === 'x'
    ? { start: field.positionX, end: field.positionX + field.width }
    : { start: field.positionY, end: field.positionY + field.height };

const extent = (items: Interval[]) => ({
  start: Math.min(...items.map((i) => i.start)),
  end: Math.max(...items.map((i) => i.end)),
});

const midpoint = ({ start, end }: Interval) => (start + end) / 2;

export const layoutFields = (fields: TLocalField[], axis: Axis, alignment: Alignment) => {
  const sorted = fields
    .map((field) => ({ ...interval(field, axis), formId: field.formId }))
    .sort((a, b) => a.start - b.start);
  const box = extent(sorted);
  const gap =
    (box.end - box.start - sorted.reduce((sum, item) => sum + item.end - item.start, 0)) / (sorted.length - 1);
  let cursor = box.start;
  return sorted.map((item) => {
    const size = item.end - item.start;
    const position = { start: box.start, center: midpoint(box) - size / 2, end: box.end - size, distribute: cursor }[
      alignment
    ];
    cursor += size + gap;
    return { formId: item.formId, updates: axis === 'x' ? { positionX: position } : { positionY: position } };
  });
};

export const boundOffset = (fields: TLocalField[], offset: Offset): Offset => {
  const bound = (axis: Axis) => {
    const box = extent(fields.map((field) => interval(field, axis)));
    return Math.max(-box.start, Math.min(100 - box.end, offset[axis]));
  };
  return { x: bound('x'), y: bound('y') };
};

export const translateFields = (fields: TLocalField[], offset: Offset) =>
  fields.map((field) => ({
    ...field,
    positionX: field.positionX + offset.x,
    positionY: field.positionY + offset.y,
  }));

export const snapAxis = (
  fields: TLocalField[],
  others: TLocalField[],
  axis: Axis,
  movement: Offset,
  tolerance: number,
) => {
  const delta = movement[axis];
  const moving = extent(fields.map((field) => interval(field, axis)));
  const start = moving.start + delta;
  const end = moving.end + delta;
  const center = midpoint(moving) + delta;
  let adjustment = tolerance;
  let guides: number[] = [];
  const consider = (distance: number, lines: number[]) => {
    if (Math.abs(distance) < Math.abs(adjustment)) {
      adjustment = distance;
      guides = lines;
    }
  };
  const cross = axis === 'x' ? 'y' : 'x';
  const band = extent(fields.map((field) => interval(field, cross)));
  const row: Interval[] = [];
  for (const field of others) {
    const target = interval(field, axis);
    for (const edge of [target.start, target.end]) {
      consider(edge - start, [edge]);
      consider(edge - end, [edge]);
    }
    const middle = midpoint(target);
    consider(middle - center, [middle]);
    const otherBand = interval(field, cross);
    if (otherBand.end >= band.start + movement[cross] && otherBand.start <= band.end + movement[cross]) {
      row.push(target);
    }
  }
  row.sort((a, b) => a.start - b.start);
  for (let i = 1; i < row.length; i++) {
    const a = row[i - 1],
      b = row[i];
    const gap = b.start - a.end;
    if (gap < 0) {
      continue;
    }
    consider(b.end + gap - start, [a.end, b.start, b.end, b.end + gap]);
    consider(a.start - gap - end, [a.start - gap, a.start, a.end, b.start]);
    if (gap >= end - start) {
      const shift = (a.end + b.start) / 2 - center;
      consider(shift, [a.end, start + shift, end + shift, b.start]);
    }
  }
  return { delta: guides.length ? delta + adjustment : delta, guides };
};
