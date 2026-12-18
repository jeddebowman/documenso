import { prisma } from '@documenso/prisma';
import { expect, test } from '@playwright/test';
import {
  clickAddMyselfButton,
  clickEnvelopeEditorStep,
  getFieldsCanvas,
  openDocumentEnvelopeEditor,
  placeFieldOnCanvas,
} from '../fixtures/envelope-editor';
import { expectFieldsInDatabase, openSigningPage } from '../fixtures/envelope-signing';
import { clickKonvaFieldOption, getKonvaElementCountForPage, getKonvaNodeClientRectForPage } from '../fixtures/konva';

for (const type of ['Checkbox', 'Radio'] as const) {
  test(`${type} options stay aligned through freeform placement, reload and signing`, async ({ page }) => {
    const { envelopeId } = await openDocumentEnvelopeEditor(page);
    if (!envelopeId) {
      throw new Error('Missing test envelope');
    }
    await clickAddMyselfButton(page);
    await clickEnvelopeEditorStep(page, 'addFields');
    await placeFieldOnCanvas(page, type, { x: 205, y: 230 });
    const canvas = getFieldsCanvas(page);
    const input = type === 'Checkbox' ? 'checkbox-square' : 'radio-circle';
    const rect = (index: number) => getKonvaNodeClientRectForPage(page, 1, `#${input}-${index}`);
    const before = await rect(0);
    await page.getByTestId('field-form-hideLabel').click();
    await expect.poll(() => getKonvaElementCountForPage(page, 1, '.field-option')).toBe(1);
    const compact = await getKonvaNodeClientRectForPage(page, 1, '.field-rect');
    expect(compact.width / before.width).toBeCloseTo(16 / 12, 1);
    expect(compact.height / before.height).toBeCloseTo(16 / 12, 1);
    expect((await rect(0)).x).toBeCloseTo(before.x, 1);
    expect((await rect(0)).y).toBeCloseTo(before.y, 1);
    await page.getByTestId('field-form-values-add').click();
    const spacing = page.getByRole('spinbutton', { name: 'Spacing (pt)' });
    const expectSpacing = async (points: number) => {
      await expect.poll(async () => (12 * ((await rect(1)).y - before.y)) / before.height).toBeCloseTo(points, 1);
      await expect(spacing).toBeFocused();
    };
    await spacing.fill('');
    await expect(spacing).toHaveValue('');
    await spacing.fill('47');
    await expectSpacing(47);
    await spacing.press('ArrowUp');
    await expectSpacing(48);
    await spacing.press('ArrowDown');
    await expectSpacing(47);
    await spacing.press('ArrowUp');
    await expectSpacing(48);
    const layout = page.getByTestId('field-form-direction');
    await layout.click();
    await page.getByRole('option', { name: 'Horizontal' }).click();
    await expect.poll(async () => ((await rect(1)).x - before.x) / before.width).toBeCloseTo(4, 1);
    const second = await rect(1);
    await layout.click();
    await page.getByRole('option', { name: 'Freeform' }).click();
    await expect(spacing).toBeHidden();
    expect((await rect(1)).x).toBeCloseTo(second.x, 1);
    const origin = await canvas.boundingBox();
    if (!origin) {
      throw new Error('Missing canvas');
    }
    const x = origin.x + second.x + second.width / 2;
    const y = origin.y + second.y + second.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (type === 'Checkbox') {
      await expect
        .poll(() =>
          prisma.field.count({
            where: {
              envelopeId,
              fieldMeta: {
                path: ['optionLayout', 'freeform'],
                equals: true,
              },
            },
          }),
        )
        .toBe(1);
    }
    const hasMark = (x: number, y: number) =>
      canvas.evaluate(
        (element, point) => {
          if (!(element instanceof HTMLCanvasElement)) {
            throw new Error('Missing field canvas');
          }
          const context = element.getContext('2d');
          const area = element.getBoundingClientRect();
          const pixel = context?.getImageData(
            (point.x * element.width) / area.width,
            (point.y * element.height) / area.height,
            1,
            1,
          );
          return pixel?.data[3] === 255;
        },
        { x, y },
      );
    const center = { x: x - origin.x, y: y - origin.y };
    await page.mouse.move(x + 55, y + 65, { steps: 5 });
    await expect.poll(() => hasMark(center.x + 55, center.y + 65), { timeout: 1500 }).toBe(true);
    await expect.poll(() => hasMark(center.x, center.y), { timeout: 1500 }).toBe(false);
    await page.mouse.move(x + 95, y + 127, { steps: 5 });
    await expect.poll(() => hasMark(center.x + 95, center.y + 127), { timeout: 1500 }).toBe(true);
    await page.mouse.up();
    await expect.poll(async () => (await rect(1)).y).toBeCloseTo(second.y + 127, 0);
    expect((await rect(0)).x).toBeCloseTo(before.x, 1);
    expect((await rect(0)).y).toBeCloseTo(before.y, 1);
    const saved = () => prisma.field.findFirstOrThrow({ where: { envelopeId } });
    await expect
      .poll(async () => Number((await prisma.field.findFirst({ where: { envelopeId } }))?.height ?? 0))
      .toBeGreaterThan(10);
    await page.reload();
    await expect.poll(() => getKonvaElementCountForPage(page, 1, '.field-option')).toBe(2);
    expect((await rect(1)).x).toBeCloseTo(second.x + 95, 0);
    expect((await rect(1)).y).toBeCloseTo(second.y + 127, 0);
    expect(await getKonvaElementCountForPage(page, 1, '.field-group')).toBe(1);
    const field = await saved();
    const recipient = await prisma.recipient.update({
      where: { id: field.recipientId },
      data: { sendStatus: 'SENT', sentAt: new Date() },
    });
    await prisma.envelope.update({ where: { id: envelopeId }, data: { status: 'PENDING' } });
    const signing = await openSigningPage(page, `/sign/${recipient.token}`);
    await expect.poll(() => getKonvaElementCountForPage(page, 1, '.field-option')).toBe(2);
    const signedBox = await signing.boundingBox();
    if (!signedBox) {
      throw new Error('Missing signing page');
    }
    expect((await rect(1)).x / signedBox.width).toBeCloseTo((second.x + 95) / origin.width, 2);
    expect((await rect(1)).y / signedBox.height).toBeCloseTo((second.y + 127) / origin.height, 2);
    const option = type === 'Checkbox' ? 'checkbox' : 'radio';
    await clickKonvaFieldOption(page, 1, field.id, { type: option, index: 1 });
    await expectFieldsInDatabase([
      { fieldId: field.id, inserted: true, customText: option === 'checkbox' ? '[1]' : '1' },
    ]);
    await clickKonvaFieldOption(page, 1, field.id, { type: option, index: 0 });
    await expectFieldsInDatabase([
      { fieldId: field.id, inserted: true, customText: option === 'checkbox' ? '[0,1]' : '0' },
    ]);
  });
}
