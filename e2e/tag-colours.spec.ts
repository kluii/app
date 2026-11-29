// SPDX-License-Identifier: AGPL-3.0-only
/**
 * K2-14 in a browser, once tags belong to the board: a tag created on one card
 * is coloured once in the board's tag panel and every card carrying it shows
 * that colour; a rename in the panel renames it on every card at once; a
 * delete in the panel removes it from every card. The colour never lives on
 * the card — there is no per-card override left to test.
 */
import { expect, test, type Page } from '@playwright/test';
import { openBoard, uniqueUsername } from './support';

/** The card editor: open the card, switch to Edit, return the editor dialog. */
async function openEditor(page: Page, cardId: string) {
  await page.getByTestId(`card-${cardId}`).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  return page.getByRole('dialog');
}

/** Save the editor and close the read view that follows. */
async function saveAndClose(page: Page, title: string) {
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  const read = page.getByRole('dialog');
  await expect(read.getByRole('heading', { name: title })).toBeVisible();
  await read.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Open the board's settings dialog (Edit board) and wait for its tag panel. */
async function openTagPanel(page: Page, boardId: string) {
  await page.goto('/boards', { waitUntil: 'domcontentloaded' });
  await page.getByTestId(`board-edit-${boardId}`).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('tag-settings')).toBeVisible();
  return dialog;
}

test('a tag coloured, renamed and deleted in the board panel reaches every card', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('tags'), [
    'Alpha',
    'Bravo',
  ]);
  const [alpha, bravo] = cards;
  if (!alpha || !bravo) throw new Error('no cards');

  // Create the tag on card Alpha through the editor: the name becomes a board
  // tag immediately and lands on the card.
  let editor = await openEditor(page, alpha.id);
  await editor.getByTestId('tag-add-input').fill('Design');
  await editor.getByTestId('tag-add-input').press('Enter');
  await expect(editor.getByTestId('tag-option-design')).toHaveAttribute('aria-pressed', 'true');
  await saveAndClose(page, 'Alpha');

  // Card Bravo picks the same tag from the board's vocabulary, one click.
  editor = await openEditor(page, bravo.id);
  await editor.getByTestId('tag-option-design').click();
  await expect(editor.getByTestId('tag-option-design')).toHaveAttribute('aria-pressed', 'true');
  await saveAndClose(page, 'Bravo');

  // Both cards carry the neutral chip now.
  const board = page.getByTestId('board-scroll');
  await expect(board.getByText('design', { exact: true })).toHaveCount(2);

  // Colour it once in the board panel.
  const panel = await openTagPanel(page, boardId);
  await expect(panel.getByTestId('tag-row-design')).toBeVisible();
  await expect(panel.getByTestId('tag-count-design')).toHaveText('2');
  const violet = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--tag-violet').trim(),
  );
  // The palette lives behind the row's swatch: one control per tag, not seven.
  await panel.getByTestId('tag-row-design-trigger').click();
  await panel.getByTestId('tag-row-design-swatch-violet').click();
  await expect(panel.getByTestId('tag-row-design').locator('.tag-chip')).toHaveAttribute(
    'style',
    new RegExp(`--tag:\\s*${violet}`, 'i'),
  );

  // Card B shows the same colour as card A: the colour lives on the board tag.
  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('board-scroll')).toBeVisible();
  const chips = page.locator('.tag-chip', { hasText: 'design' });
  await expect(chips).toHaveCount(2);
  for (const chip of await chips.all()) {
    const inline = await chip.getAttribute('style');
    expect(inline ?? '').toMatch(new RegExp(`--tag:\\s*${violet}`, 'i'));
  }

  // Rename it in the panel: both cards show the new name.
  await openTagPanel(page, boardId);
  const rename = page.getByTestId('tag-rename-design');
  await rename.fill('ux');
  await rename.press('Enter');
  await expect(page.getByTestId('tag-row-ux')).toBeVisible();
  await expect(page.getByTestId('tag-row-design')).toHaveCount(0);
  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('board-scroll')).toBeVisible();
  await expect(page.locator('.tag-chip', { hasText: 'ux' })).toHaveCount(2);
  await expect(page.locator('.tag-chip', { hasText: 'design' })).toHaveCount(0);

  // Delete it in the panel, after one inline confirmation: both cards lose it.
  await openTagPanel(page, boardId);
  await page.getByTestId('tag-delete-ux').click();
  const confirm = page.getByTestId('tag-delete-confirm-ux');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('ux');
  await expect(confirm).toContainText('2');
  await page.getByTestId('tag-delete-yes-ux').click();
  await expect(page.getByTestId('tag-row-ux')).toHaveCount(0);
  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('board-scroll')).toBeVisible();
  await expect(page.locator('.tag-chip')).toHaveCount(0);
});

test('a tag created in the board panel is offered in the card editor, with its colour', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('tags'), ['Alpha']);
  const [alpha] = cards;
  if (!alpha) throw new Error('no card');

  // A board with no tags says so in the panel's empty state.
  const panel = await openTagPanel(page, boardId);
  await expect(panel.getByText('No tags yet')).toBeVisible();

  // Create one there, with a colour: it becomes a board tag immediately.
  const amber = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--tag-amber').trim(),
  );
  await panel.getByTestId('tag-create-input').fill('urgent');
  await panel.getByTestId('tag-create-trigger').click();
  await panel.getByTestId('tag-create-swatch-amber').click();
  await panel.getByRole('button', { name: 'Create' }).click();
  await expect(panel.getByTestId('tag-row-urgent')).toBeVisible();
  await expect(panel.getByTestId('tag-row-urgent').locator('.tag-chip')).toHaveAttribute(
    'style',
    new RegExp(`--tag:\\s*${amber}`, 'i'),
  );

  // The card editor lists it in its picker; picking it is one click and the
  // card's chip carries the board colour after the save.
  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  const editor = await openEditor(page, alpha.id);
  await editor.getByTestId('tag-option-urgent').click();
  await expect(editor.getByTestId('tag-option-urgent')).toHaveAttribute('aria-pressed', 'true');
  await saveAndClose(page, 'Alpha');
  const chip = page.locator('.tag-chip', { hasText: 'urgent' }).first();
  await expect(chip).toBeVisible();
  expect((await chip.getAttribute('style')) ?? '').toMatch(new RegExp(`--tag:\\s*${amber}`, 'i'));
});

test('the tag panel is reachable from the board itself, where the reader sees the cards', async ({
  page,
  request,
}) => {
  const { boardId } = await openBoard(page, request, uniqueUsername('tagsmenu'), ['Alpha']);
  await page.getByTestId('open-board-settings').click();
  await page.getByTestId('open-tags').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('tag-settings')).toBeVisible();
  await expect(dialog.getByTestId('tag-create-input')).toBeVisible();
  // Closing it returns to the board without leaving the route.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(`/boards/${boardId}`);
});
