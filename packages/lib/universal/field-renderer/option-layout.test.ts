import { describe, expect, it } from 'vitest';
import { getOverlappingFieldPairs } from '../../utils/fields-overlap';
import { getOptionBoxes, layoutOptions, type OptionMeta } from './option-layout';

const page = { width: 600, height: 800 };
const values = [1, 2, 3].map((id) => ({ id, checked: false, value: `Option ${id}` }));
const field = { id: 1, page: 1, envelopeItemId: 'example', positionX: 10, positionY: 20, width: 40, height: 20 };
const meta: OptionMeta = { type: 'checkbox', direction: 'vertical', values, fontSize: 12, hideLabel: true };
const freeform = { ...meta, optionLayout: { freeform: true, spacing: 30, boxes: [] } };
const original = { ...field, fieldMeta: meta };

const positions = (item: typeof field & { fieldMeta: OptionMeta }) =>
  getOptionBoxes(item.fieldMeta, (item.width * page.width) / 100, (item.height * page.height) / 100).map((box) => ({
    id: box.id,
    x: Math.round((item.positionX * page.width) / 100 + box.x),
    y: Math.round((item.positionY * page.height) / 100 + box.y),
  }));

describe('option placement', () => {
  it('preserves existing centers in both directions when hiding labels or choosing freeform', () => {
    for (const type of ['radio', 'checkbox'] as const) {
      for (const direction of ['vertical', 'horizontal'] as const) {
        const old = { ...field, fieldMeta: { ...meta, type, direction, hideLabel: false } };
        const hidden = { ...old, ...layoutOptions(old, { ...old.fieldMeta, hideLabel: true }, page) };
        expect(positions(hidden)).toEqual(positions(old));
        expect(positions({ ...hidden, ...layoutOptions(hidden, { ...freeform, type, direction }, page) })).toEqual(
          positions(old),
        );
      }
    }
  });
  it('keeps unmoved options anchored when an option crosses the origin and another is removed', () => {
    const moved = {
      ...original,
      ...layoutOptions(original, freeform, page, { index: 2, delta: { x: -250, y: -450 } }),
    };
    const before = positions(original);
    expect(positions(moved)).toEqual([before[0], before[1], { id: 3, x: 0, y: 0 }]);
    const removed = { ...moved, ...layoutOptions(moved, { ...moved.fieldMeta, values: values.slice(1) }, page) };
    expect(positions(removed)).toEqual(positions(moved).slice(1));
  });
  it('only flags overlaps at actual option locations', () => {
    const moved = { ...original, ...layoutOptions(original, freeform, page, { index: 1, delta: { x: 300, y: 0 } }) };
    const other = { ...field, id: 2, positionX: 32, positionY: 29, width: 2, height: 2 };
    expect(getOverlappingFieldPairs([moved, other])).toHaveLength(0);
    expect(getOverlappingFieldPairs([moved, { ...other, positionX: 61 }])).toHaveLength(1);
  });
});
