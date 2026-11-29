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

/** The card panel: one dialog, edited in place, closed from its footer. */
async function openPanel(page: Page, cardId: string) {
  await page.getByTestId(`card-${cardId}`).click();
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  return panel;
}

/** Add a tag to the open card through the picker, by name. */
async function pickTag(page: Page, name: string) {
  const panel = page.getByRole('dialog');
  await panel.getByTestId('tag-picker-open').click();
  const search = page.getByRole('combobox', { name: 'Search tags' });
  await expect(search).toBeFocused();
  await search.fill(name);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
}

async function closePanel(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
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

  // Create the tag on card Alpha from the picker: naming a tag the board does
  // not have creates it on the board and attaches it, in one gesture.
  await openPanel(page, alpha.id);
  await pickTag(page, 'design');
  await expect(page.getByTestId('card-tag-design')).toBeVisible();
  await closePanel(page);

  // Card Bravo picks the same tag from the board's vocabulary, one click.
  await openPanel(page, bravo.id);
  await pickTag(page, 'design');
  await expect(page.getByTestId('card-tag-design')).toBeVisible();
  await closePanel(page);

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

  // The card panel lists it in its picker; picking it is one click and the
  // card's chip carries the board colour at once.
  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  await openPanel(page, alpha.id);
  await pickTag(page, 'urgent');
  await closePanel(page);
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

test('the None swatch on the create row makes a neutral chip, not a preset', async ({
  page,
  request,
}) => {
  const { boardId } = await openBoard(page, request, uniqueUsername('tagsnone'), ['Alpha']);
  const panel = await openTagPanel(page, boardId);

  // "None" is a choice, not the absence of one: it must reach the server as
  // `color: null`, otherwise the client's default preset wins and the neutral
  // chip is unreachable from this panel.
  await panel.getByTestId('tag-create-input').fill('plain');
  await panel.getByTestId('tag-create-trigger').click();
  await panel.getByTestId('tag-create-none').click();
  await panel.getByRole('button', { name: 'Create' }).click();
  await expect(panel.getByTestId('tag-row-plain')).toBeVisible();

  const row = panel.getByTestId('tag-row-plain');
  // The neutral chip is the branch without `.tag-chip` and without `--tag`.
  await expect(row.locator('.tag-chip')).toHaveCount(0);

  const listed = (await (await request.get(`/api/v1/boards/${boardId}/tags`)).json()) as {
    items: { name: string; color: string | null }[];
  };
  expect(listed.items.find((tag) => tag.name === 'plain')?.color).toBeNull();
});

test('the create row previews the colour it will use, and keeps it while typing', async ({
  page,
  request,
}) => {
  const { boardId } = await openBoard(page, request, uniqueUsername('tagspreview'), ['Alpha']);
  const panel = await openTagPanel(page, boardId);
  const trigger = panel.getByTestId('tag-create-trigger');

  // The swatch shows the preset the create will use — one draw, held. The
  // browser reports the inline colour as `rgb(...)`, so the comparison is made
  // in that space rather than against the hex the API stores.
  const painted = async (): Promise<string> =>
    ((await trigger.getAttribute('style')) ?? '').match(/rgb\(\d+, \d+, \d+\)/)?.[0] ?? '';
  const asRgb = (hex: string): string =>
    `rgb(${Number.parseInt(hex.slice(1, 3), 16)}, ${Number.parseInt(hex.slice(3, 5), 16)}, ${Number.parseInt(hex.slice(5, 7), 16)})`;

  const initial = await painted();
  expect(initial).toMatch(/^rgb\(/);

  await panel.getByTestId('tag-create-input').fill('previewed');
  expect(await painted()).toBe(initial);
  await panel.getByTestId('tag-create-input').fill('previewed-tag');
  expect(await painted()).toBe(initial);

  await panel.getByTestId('tag-create-submit').click();
  await expect(panel.getByTestId('tag-row-previewed-tag')).toBeVisible();

  // What was previewed is what the server stored.
  const listed = (await (await request.get(`/api/v1/boards/${boardId}/tags`)).json()) as {
    items: { name: string; color: string | null }[];
  };
  const stored = listed.items.find((tag) => tag.name === 'previewed-tag')?.color;
  if (stored === null || stored === undefined) throw new Error('the tag came back uncoloured');
  expect(asRgb(stored)).toBe(initial);
});
