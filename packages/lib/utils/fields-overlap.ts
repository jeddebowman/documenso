import { ZOptionLayout } from '../types/field-meta';

/**
 * Utilities for detecting overlapping fields in the envelope editor.
 *
 * Fields can be unintentionally placed on top of each other during the authoring
 * process. This does not render well in the editor and behaves unpredictably during
 * signing (fields can sit on top of one another depending on their state), so we warn
 * the user when a significant overlap is detected.
 *
 * All positional values are expected as percentages (0-100) of the page dimensions,
 * matching how fields are stored in the editor and database.
 */

/**
 * The minimum proportion (0-1) of the smaller field's area that must be covered by
 * another field for the pair to be considered an "overlap" worth warning about.
 *
 * A small amount of overlap (e.g. touching edges) is common and harmless, so we only
 * flag pairs where one field covers at least this fraction of the other.
 */
export const FIELD_OVERLAP_THRESHOLD = 0.4;

type OverlapFieldInput = {
  /**
   * A stable identifier used to reference the field in the returned pairs.
   * Use the client-side `formId` in the editor, or the database `id` elsewhere.
   */
  id: string | number;
  fieldMeta?: unknown;
  envelopeItemId: string;
  page: number;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
};

export type TFieldOverlapPair<T extends OverlapFieldInput> = {
  fieldA: T;
  fieldB: T;
  /**
   * The proportion (0-1) of the smaller field's area covered by the intersection.
   */
  overlapRatio: number;
};

/**
 * Returns the area of the intersection between two fields, in squared percentage units.
 *
 * Returns 0 when the fields do not intersect.
 */
const getIntersectionArea = (fieldA: Bounds, fieldB: Bounds): number => {
  const overlapX = Math.max(
    0,
    Math.min(fieldA.positionX + fieldA.width, fieldB.positionX + fieldB.width) -
      Math.max(fieldA.positionX, fieldB.positionX),
  );

  const overlapY = Math.max(
    0,
    Math.min(fieldA.positionY + fieldA.height, fieldB.positionY + fieldB.height) -
      Math.max(fieldA.positionY, fieldB.positionY),
  );

  return overlapX * overlapY;
};

type Bounds = Pick<OverlapFieldInput, 'positionX' | 'positionY' | 'width' | 'height'>;

const occupiedBoxes = (field: OverlapFieldInput): Bounds[] => {
  const meta = field.fieldMeta;
  if (!meta || typeof meta !== 'object' || !('optionLayout' in meta)) {
    return [field];
  }
  const layout = ZOptionLayout.safeParse(meta.optionLayout);
  if (!layout.success || !layout.data?.boxes.length) {
    return [field];
  }
  return layout.data.boxes.map((box) => ({
    positionX: field.positionX + box.x * field.width,
    positionY: field.positionY + box.y * field.height,
    width: box.width * field.width,
    height: box.height * field.height,
  }));
};

/**
 * Detects pairs of fields that overlap by at least the given threshold.
 *
 * Two fields are only compared when they share the same envelope item and page.
 * The overlap ratio is measured against the smaller of the two fields, so a small
 * field that is mostly covered by a large field is still flagged.
 *
 * @param fields The fields to check. Positional values must be percentages (0-100).
 * @param threshold The minimum overlap ratio (0-1) to flag. Defaults to {@link FIELD_OVERLAP_THRESHOLD}.
 */
export const getOverlappingFieldPairs = <T extends OverlapFieldInput>(
  fields: T[],
  threshold: number = FIELD_OVERLAP_THRESHOLD,
): TFieldOverlapPair<T>[] => {
  const pairs: TFieldOverlapPair<T>[] = [];
  const boxes = fields.map(occupiedBoxes);

  for (let i = 0; i < fields.length; i++) {
    for (let j = i + 1; j < fields.length; j++) {
      const fieldA = fields[i];
      const fieldB = fields[j];

      if (fieldA.envelopeItemId !== fieldB.envelopeItemId || fieldA.page !== fieldB.page) {
        continue;
      }

      if (!getIntersectionArea(fieldA, fieldB)) {
        continue;
      }

      let overlapRatio = 0;
      for (const a of boxes[i]) {
        for (const b of boxes[j]) {
          const minArea = Math.min(a.width * a.height, b.width * b.height);
          if (minArea > 0) {
            overlapRatio = Math.max(overlapRatio, getIntersectionArea(a, b) / minArea);
          }
        }
      }

      if (overlapRatio > 0 && overlapRatio >= threshold) {
        pairs.push({ fieldA, fieldB, overlapRatio });
      }
    }
  }

  return pairs;
};

/**
 * Returns true if any pair of fields overlaps by at least the given threshold.
 */
export const hasOverlappingFields = <T extends OverlapFieldInput>(
  fields: T[],
  threshold: number = FIELD_OVERLAP_THRESHOLD,
): boolean => {
  return getOverlappingFieldPairs(fields, threshold).length > 0;
};
