// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tag popover of the card panel: adding an existing tag is one click from the
 * `+ Tag` chip, creating one is typing and Enter, removing one is a click on its
 * cross, and none of it asks for a colour.
 */
import { expect, test } from '@playwright/test';
import { openBoard, patch, uniqueUsername } from './support';

type Tagged = { id: string; tags: { name: string; color: string | null }[] };

test('add an existing tag, create a new one, remove one', async ({ page, request }) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('picker'), [
    'Carries api',
    'Carries nothing',
  ]);
  const [carrier, bare] = cards;
  if (!carrier || !bare) throw new Error('no cards');
  await patch(request, `/api/v1/cards/${carrier.id}`, {
    tags: [{ name: 'api', color: '#2563EB' }],
  });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const tagsOf = async (): Promise<string[]> => {
    const state = (await (await request.get(`/api/v1/boards/${boardId}/state`)).json()) as {
      cards: Tagged[];
    };
    return state.cards.find((card) => card.id === bare.id)?.tags.map((tag) => tag.name) ?? [];
  };

  await page.getByTestId(`card-${bare.id}`).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByTestId('tag-picker-open')).toHaveText('+ Tag');

  // One click on the chip, one on the row: the tag is on the card.
  await panel.getByTestId('tag-picker-open').click();
  const search = page.getByRole('combobox', { name: 'Search tags' });
  await expect(search).toBeFocused();
  const row = page.getByRole('option', { name: 'api' });
  await expect(row).toHaveAttribute('aria-selected', 'false');
  await row.click();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  // The popover stays open: people often add two.
  await expect(search).toBeVisible();
  await expect(panel.getByTestId('card-tag-api')).toBeVisible();
  await expect.poll(tagsOf).toEqual(['api']);

  // Typing a name the board does not have offers to create it; Enter does.
  await search.fill('Launch Day');
  await expect(page.getByRole('option', { name: 'Create “launch-day”' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(panel.getByTestId('card-tag-launch-day')).toBeVisible();
  await expect.poll(tagsOf).toEqual(['api', 'launch-day']);
  // It was born coloured, and the reader was not asked.
  const state = (await (await request.get(`/api/v1/boards/${boardId}/state`)).json()) as {
    cards: Tagged[];
  };
  const born = state.cards
    .find((card) => card.id === bare.id)
    ?.tags.find((tag) => tag.name === 'launch-day');
  expect(born?.color).toMatch(/^#[0-9a-f]{6}$/iu);

  // Escape closes the popover only, and gives the focus back to the chip.
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('tag-picker-open')).toBeFocused();

  // A cross removes the tag at once, with no confirmation.
  await panel.getByTestId('card-tag-api').hover();
  await panel.getByTestId('tag-remove-api').click();
  await expect(panel.getByTestId('card-tag-api')).toHaveCount(0);
  await expect.poll(tagsOf).toEqual(['launch-day']);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId(`card-${bare.id}`).click();
  await expect(page.getByRole('dialog').getByTestId('card-tag-launch-day')).toBeVisible();
  await expect(page.getByRole('dialog').getByTestId('card-tag-api')).toHaveCount(0);
});

test('an empty board says so, and the create row is still there', async ({ page, request }) => {
  const { cards } = await openBoard(page, request, uniqueUsername('empty'), ['Fresh']);
  const card = cards[0];
  if (!card) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  await page.getByRole('dialog').getByTestId('tag-picker-open').click();
  await expect(page.getByText('No tags on this board')).toBeVisible();
  await page.getByRole('combobox', { name: 'Search tags' }).fill('first');
  await expect(page.getByRole('option', { name: 'Create “first”' })).toBeVisible();
});

test('the arrows move, Enter toggles, and an announcement says what happened', async ({
  page,
  request,
}) => {
  const { cards } = await openBoard(page, request, uniqueUsername('keys'), ['Keyed', 'Donor']);
  const [card, donor] = cards;
  if (!card || !donor) throw new Error('no cards');
  await patch(request, `/api/v1/cards/${donor.id}`, {
    tags: [{ name: 'alpha' }, { name: 'bravo' }],
  });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByTestId(`card-${card.id}`).click();
  const panel = page.getByRole('dialog');
  await panel.getByTestId('tag-picker-open').click();
  const search = page.getByRole('combobox', { name: 'Search tags' });
  await expect(search).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(panel.getByTestId('card-tag-bravo')).toBeVisible();
  await expect(panel.getByRole('status')).toHaveText('Tag added: bravo');

  await page.keyboard.press('Enter');
  await expect(panel.getByTestId('card-tag-bravo')).toHaveCount(0);
  await expect(panel.getByRole('status')).toHaveText('Tag removed: bravo');
});

test('at eight tags the chip is disabled and says why', async ({ page, request }) => {
  const { cards } = await openBoard(page, request, uniqueUsername('limit'), ['Crowded']);
  const card = cards[0];
  if (!card) throw new Error('no card');
  await patch(request, `/api/v1/cards/${card.id}`, {
    tags: Array.from({ length: 8 }, (_unused, index) => ({ name: `t${index}` })),
  });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByTestId(`card-${card.id}`).click();
  const chip = page.getByRole('dialog').getByTestId('tag-picker-open');
  await expect(chip).toHaveAttribute('aria-disabled', 'true');
  await chip.hover();
  await expect(page.getByRole('tooltip')).toHaveText('A card carries at most eight tags.');
  await chip.click({ force: true });
  await expect(page.getByRole('combobox', { name: 'Search tags' })).toBeHidden();
});
