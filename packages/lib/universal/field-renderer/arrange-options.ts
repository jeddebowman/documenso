import Konva from 'konva';
import { createFieldHoverInteraction } from './field-generic-items';
import type { RenderFieldElementOptions } from './field-renderer';
import { getOptionBoxes, type OptionMeta, optionPadding } from './option-layout';

export const arrangeOptions = (
  fieldGroup: Konva.Group,
  fieldRect: Konva.Rect,
  meta: OptionMeta,
  options: RenderFieldElementOptions,
) => {
  const boxes = getOptionBoxes(meta, fieldRect.width(), fieldRect.height());
  if (!boxes.length) {
    return;
  }
  fieldRect.remove();
  fieldGroup.off('transform');
  fieldGroup.off('.fieldHover');
  boxes.forEach((box, index) => {
    const item = new Konva.Group({
      id: `${fieldGroup.id()}-option-${index}`,
      name: 'field-option',
      optionIndex: index,
      x: box.x,
      y: box.y,
    });
    const rect = fieldRect.clone({
      id: `${item.id()}-rect`,
      width: box.width,
      height: box.height,
      [meta.type === 'radio' ? 'internalRadioIndex' : 'internalCheckboxIndex']: index,
    });
    item.add(rect);
    const offset = meta.type === 'radio' ? box.height / 2 : optionPadding;
    const inputs = meta.type === 'radio' ? ['radio-circle', 'radio-dot'] : ['checkbox-square', 'checkbox-checkmark'];
    for (const name of inputs) {
      const node = fieldGroup.findOne(`#${name}-${index}`);
      if (node) {
        node.position({ x: offset, y: offset });
        node.moveTo(item);
      }
    }
    const text = fieldGroup.findOne(`#${meta.type}-text-${index}`);
    if (text) {
      const x = box.height + 4;
      text.setAttrs({ x, y: 0, width: Math.max(0, box.width - x), height: box.height, wrap: 'none', ellipsis: true });
      text.moveTo(item);
    }
    fieldGroup.add(item);
    if (options.color !== 'readOnly' && options.mode !== 'export') {
      createFieldHoverInteraction({ fieldGroup: item, fieldRect: rect, options });
    }
  });
};
