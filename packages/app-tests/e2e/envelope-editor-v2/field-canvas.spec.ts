import path from 'node:path';
import { prisma } from '@documenso/prisma';
import { expect, type Page, test } from '@playwright/test';
import {
  clickAddMyselfButton,
  clickEnvelopeEditorStep,
  createFieldSettingsGroup,
  getEnvelopeItemReplaceButtons,
  getFieldsCanvas,
  openDocumentEnvelopeEditor,
  placeFieldOnCanvas,
} from '../fixtures/envelope-editor';
import { getKonvaElementCountForPage, getKonvaTransformerNodeCountForPage } from '../fixtures/konva';

const setup = async (page: Page) => {
  const { envelopeId } = await openDocumentEnvelopeEditor(page);
  await clickAddMyselfButton(page);
  await clickEnvelopeEditorStep(page, 'addFields');
  const canvas = getFieldsCanvas(page);
  await placeFieldOnCanvas(page, 'Text', { x: 160, y: 140 });
  const count = () => getKonvaElementCountForPage(page, 1, '.field-group');
  await expect.poll(count).toBe(1);
  if (!envelopeId) {
    throw new Error('Missing test envelope');
  }
  const saved = () =>
    prisma.field.findMany({
      where: {
        envelopeId,
      },
      orderBy: {
        id: 'asc',
      },
    });
  return { canvas, count, saved };
};

test('Alt and Shift copy a linked field in a straight line and repeat its spacing after save', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const groupId = await createFieldSettingsGroup(page);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  await page.mouse.move(box.x + 160, box.y + 140);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move(box.x + 182, box.y + 240, { steps: 6 });
  await page.keyboard.down('Shift');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.keyboard.up('Alt');
  await expect.poll(count).toBe(2);
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(1);
  await page.keyboard.press('ControlOrMeta+d');
  await expect.poll(count).toBe(3);
  await expect.poll(saved).toHaveLength(3);
  const fields = await saved();
  const original = fields[0];
  for (const [i, field] of fields.entries()) {
    expect(field.groupId).toBe(groupId);
    expect(field.recipientId).toBe(original.recipientId);
    expect(field.positionX.toNumber()).toBeCloseTo(original.positionX.toNumber(), 3);
    expect(((field.positionY.toNumber() - original.positionY.toNumber()) * box.height) / 100).toBeCloseTo(i * 100, 0);
  }
  await page.reload();
  await expect.poll(count).toBe(3);
});

test('cut moves a linked field to the last click and supports undo', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const groupId = await createFieldSettingsGroup(page);
  await canvas.click({ position: { x: 160, y: 140 } });
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(count).toBe(0);
  await expect.poll(saved).toHaveLength(0);
  await canvas.click({ position: { x: 315, y: 252 } });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(saved).toHaveLength(1);
  const [pasted] = await saved();
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  expect(pasted.groupId).toEqual(groupId);
  expect((pasted.positionX.toNumber() * box.width) / 100).toBeCloseTo(315, 0);
  expect((pasted.positionY.toNumber() * box.height) / 100).toBeCloseTo(252, 0);
  await canvas.click({ button: 'right', position: { x: 360, y: 267 } });
  await page.getByRole('menuitem', { name: /^Cut/ }).click();
  await expect.poll(count).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(1);
  await expect.poll(async () => (await saved())[0]?.groupId).toBe(groupId);
});

test('right click deletion survives autosave and can be undone and redone', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  await expect.poll(saved).toHaveLength(1);
  await canvas.click({ button: 'right', position: { x: 160, y: 140 } });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect.poll(count).toBe(0);
  await expect.poll(saved).toHaveLength(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(1);
  await expect.poll(saved).toHaveLength(1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(saved).toHaveLength(0);
});

test('cancel a drag, nudge, paste and shift-select fields without stealing input keys', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  await page.mouse.move(box.x + 160, box.y + 140);
  await page.mouse.down();
  await page.mouse.move(box.x + 290, box.y + 250, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await canvas.click({ position: { x: 160, y: 140 } });
  await expect.poll(saved).toHaveLength(1);
  const [before] = await saved();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await saved())[0].positionX.toNumber()).toBeGreaterThan(before.positionX.toNumber());
  const [afterSmall] = await saved();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(count).toBe(2);
  await expect.poll(saved).toHaveLength(2);
  const [original] = await saved();
  expect(original.positionY.toNumber()).toBeCloseTo(before.positionY.toNumber(), 3);
  expect(original.positionX.toNumber() - afterSmall.positionX.toNumber()).toBeCloseTo(
    10 * (afterSmall.positionX.toNumber() - before.positionX.toNumber()),
    3,
  );
  await canvas.click({ position: { x: 171, y: 134 }, modifiers: ['Shift'] });
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(2);
  await page.getByRole('textbox', { name: 'Envelope Title' }).press('Backspace');
  await expect.poll(count).toBe(2);
});

test('horizontal lock, grouping and alignment apply to the whole selection', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  await page.mouse.move(box.x + 160, box.y + 140);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 335, box.y + 165, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await saved())[0]?.positionX.toNumber()).toBeCloseTo((100 * 290) / box.width, 1);
  const [moved] = await saved();
  expect(((moved.positionY.toNumber() + moved.height.toNumber() / 2) * box.height) / 100).toBeCloseTo(140, 0);
  expect(((moved.positionX.toNumber() + moved.width.toNumber() / 2) * box.width) / 100).toBeCloseTo(335, 0);
  await placeFieldOnCanvas(page, 'Text', { x: 180, y: 280 });
  await canvas.click({ position: { x: 335, y: 140 }, modifiers: ['Shift'] });
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(2);
  const context = () => canvas.click({ position: { x: 335, y: 140 }, button: 'right' });
  await context();
  await page.getByRole('menuitem', { name: 'Group fields' }).click();
  await expect
    .poll(async () => (await saved()).map((f) => f.groupId))
    .toEqual([expect.stringMatching(/^grp_/), expect.stringMatching(/^grp_/)]);
  await context();
  await page.getByRole('menuitem', { name: 'Align and distribute' }).hover();
  await page.getByRole('menuitem', { name: 'Align left' }).click();
  await expect
    .poll(async () => (await saved()).map((f) => f.positionX.toNumber()))
    .toEqual([expect.closeTo((100 * 135) / box.width, 1), expect.closeTo((100 * 135) / box.width, 1)]);
  const [a, b] = await saved();
  expect(a.groupId).toBe(b.groupId);
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(2);
});

const openMultiPageDocument = async (page: Page) => {
  const { envelopeId } = await openDocumentEnvelopeEditor(page);
  const replace = getEnvelopeItemReplaceButtons(page).first();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), replace.click()]);
  await chooser.setFiles(path.join(__dirname, '../../../../assets/field-font-alignment.pdf'));
  await expect(replace).toBeDisabled();
  await expect(replace).toBeEnabled();
  await clickAddMyselfButton(page);
  await clickEnvelopeEditorStep(page, 'addFields');
  if (!envelopeId) {
    throw new Error('Missing document');
  }
  return envelopeId;
};

test('blank canvas offers shortcuts without a divider and paste appears after copying between pages', async ({
  page,
}) => {
  const envelopeId = await openMultiPageDocument(page);
  const first = getFieldsCanvas(page);
  await first.click({ button: 'right', position: { x: 275, y: 160 } });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveCount(1);
  await expect(menu.getByRole('separator')).toHaveCount(0);
  await menu.getByText('Keyboard shortcuts').click();
  await expect(page.getByRole('heading', { name: 'Field shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await placeFieldOnCanvas(page, 'Text', { x: 160, y: 140 });
  await expect.poll(() => getKonvaElementCountForPage(page, 1, '.field-group')).toBe(1);
  await first.click({ button: 'right', position: { x: 160, y: 140 } });
  await menu.getByRole('menuitem', { name: /^Copy/ }).click();
  const second = page.getByRole('application', { name: 'Form fields, page 2' });
  await second.scrollIntoViewIfNeeded();
  await second.locator('canvas').click({ button: 'right', position: { x: 240, y: 200 } });
  await expect(menu.getByRole('menuitem')).toHaveCount(2);
  await expect(menu.getByRole('separator')).toHaveCount(1);
  await menu.getByText('Paste here').click();
  await expect.poll(() => getKonvaElementCountForPage(page, 2, '.field-group')).toBe(1);
  await expect
    .poll(() =>
      prisma.field.count({
        where: {
          envelopeId,
          page: 2,
        },
      }),
    )
    .toBe(1);
});

test('drag between pages, cancel outside the sheet and paste at the last click', async ({ page }) => {
  const envelopeId = await openMultiPageDocument(page);
  await placeFieldOnCanvas(page, 'Text', { x: 160, y: 140 });
  const sheet = (n: number) => page.getByRole('application', { name: `Form fields, page ${n}` });
  const positions = () =>
    prisma.field.findMany({
      where: {
        envelopeId,
      },
      orderBy: {
        id: 'asc',
      },
    });
  await expect.poll(positions).toHaveLength(1);
  const first = await sheet(1).boundingBox();
  if (!first) {
    throw new Error('Missing first page');
  }
  const grab = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y + 10, { steps: 3 });
  };
  await grab(first.x + 160, first.y + 140);
  await page.mouse.move(first.x - 10, first.y + 190);
  await page.mouse.up();
  await grab(first.x + 160, first.y + 140);
  await sheet(2).scrollIntoViewIfNeeded();
  const second = await sheet(2).boundingBox();
  if (!second) {
    throw new Error('Missing second page');
  }
  await page.mouse.move(second.x + 198, second.y + 420, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await positions()).map((f) => f.page)).toEqual([2]);
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 2)).toBe(1);
  await page.keyboard.press('ControlOrMeta+c');
  await sheet(2).click({ position: { x: 420, y: 415 } });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(positions).toHaveLength(2);
  const [moved, pasted] = await positions();
  expect((moved.positionX.toNumber() * second.width) / 100).toBeCloseTo(153, 0);
  expect((pasted.positionX.toNumber() * second.width) / 100).toBeCloseTo(420, 0);
  expect((pasted.positionY.toNumber() * second.height) / 100).toBeCloseTo(415, 0);
  const now = await sheet(2).boundingBox();
  if (!now) {
    throw new Error('Missing pasted field');
  }
  await grab(now.x + 465, now.y + 430);
  await page.keyboard.down('Alt');
  await sheet(1).scrollIntoViewIfNeeded();
  const top = await sheet(1).boundingBox();
  if (!top) {
    throw new Error('Missing first page');
  }
  await page.mouse.move(top.x + 340, top.y + 490, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await positions()).map((f) => f.page)).toEqual([2, 2, 1]);
});

test('validation controls stay aligned while the count is missing and the canvas can pan', async ({ page }) => {
  const { canvas } = await setup(page);
  await placeFieldOnCanvas(page, 'Checkbox', { x: 240, y: 255 });
  const rule = page.getByTestId('field-form-validationRule');
  const count = page.getByTestId('field-form-validationLength');
  await rule.click();
  await page.getByRole('option', { name: 'Select exactly' }).click();
  const error = page.getByText('Choose the number of options.');
  await expect(error).toBeVisible();
  const [a, b, c] = await Promise.all([rule.boundingBox(), count.boundingBox(), error.boundingBox()]);
  if (!a || !b || !c) {
    throw new Error('Missing validation controls');
  }
  expect(a.y).toBe(b.y);
  await expect.poll(async () => (await error.boundingBox())?.y).toBeGreaterThanOrEqual(b.y + b.height);
  expect(
    await count
      .locator('span')
      .first()
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await count.click();
  await page.getByRole('option', { name: '1', exact: true }).click();
  await expect(error).toBeHidden();
  await canvas.click({ position: { x: 320, y: 320 } });
  const before = await canvas.boundingBox();
  if (!before) {
    throw new Error('Missing canvas');
  }
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(before.x + 320, before.y + 220, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect.poll(async () => (await canvas.boundingBox())?.y).toBeLessThan(before.y - 40);
  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('heading', { name: 'Field shortcuts' })).toBeVisible();
});
