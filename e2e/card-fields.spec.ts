// SPDX-License-Identifier: AGPL-3.0-only
/**
 * In-place editing, field by field: a click turns the text into its editor, a
 * blur saves it on its own (a partial PATCH), and a reload shows it was written.
 */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { openBoard, patch, uniqueUsername } from './support';

type StoredCard = {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  assignee: { username: string } | null;
  updated_at: string;
};

async function stored(
  request: APIRequestContext,
  boardId: string,
  cardId: string,
): Promise<StoredCard | undefined> {
  const state = (await (await request.get(`/api/v1/boards/${boardId}/state`)).json()) as {
    cards: StoredCard[];
  };
  return state.cards.find((card) => card.id === cardId);
}

test('click the description, type, blur: the value survives a reload', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('inline'), ['Notes']);
  const card = cards[0];
  if (!card) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add a description' }).click();
  const editor = dialog.getByLabel('Description');
  await expect(editor).toBeFocused();
  await editor.fill('Written in place.\nOn two lines.');
  // Blur is the commit: move to the due date, not to a Save button.
  await dialog.getByTestId('card-due').focus();

  await expect(dialog.getByTestId('card-description')).toContainText('Written in place.');
  await expect
    .poll(async () => (await stored(request, boardId, card.id))?.description)
    .toBe('Written in place.\nOn two lines.');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId(`card-${card.id}`).click();
  await expect(page.getByRole('dialog').getByTestId('card-description')).toContainText(
    'On two lines.',
  );
});

test('Escape in the description puts the old text back and keeps the panel open', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('desc-esc'), ['Notes']);
  const card = cards[0];
  if (!card) throw new Error('no card');
  await patch(request, `/api/v1/cards/${card.id}`, { description: 'Original text' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('card-description').click();
  await dialog.getByLabel('Description').fill('Discarded text');
  await page.keyboard.press('Escape');

  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('card-description')).toContainText('Original text');
  expect((await stored(request, boardId, card.id))?.description).toBe('Original text');
});

test('the due date is picked in a house calendar and cleared from it', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('due'), ['Dated']);
  const card = cards[0];
  if (!card) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  // No native control anywhere in the panel.
  await expect(dialog.locator('input[type="date"]')).toHaveCount(0);

  await expect(dialog.getByTestId('card-due')).toContainText('No due date');
  await dialog.getByTestId('card-due').click();
  const grid = page.getByRole('grid');
  await expect(grid).toBeVisible();
  // The month opens on today; arrow keys move by a day and Enter picks it.
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^Next month$/u }).click();
  await grid
    .getByRole('button', { name: /(^|\s)15(\s|,|$)/u })
    .first()
    .click();

  await expect(grid).toBeHidden();
  await expect(dialog.getByTestId('card-due')).not.toContainText('No due date');
  await expect(dialog.getByTestId('card-due')).toBeFocused();
  await expect.poll(async () => (await stored(request, boardId, card.id))?.due_at).not.toBeNull();

  await dialog.getByTestId('card-due').click();
  await page.getByRole('button', { name: 'Clear due date' }).click();
  await expect(dialog.getByTestId('card-due')).toContainText('No due date');
  await expect.poll(async () => (await stored(request, boardId, card.id))?.due_at).toBeNull();
});

test('the assignee is chosen from a searchable list of members', async ({ page, request }) => {
  const username = uniqueUsername('assign');
  const { cards, boardId } = await openBoard(page, request, username, ['Owned']);
  const card = cards[0];
  if (!card) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('card-assignee')).toContainText('Nobody');

  await dialog.getByTestId('card-assignee').click();
  const search = page.getByRole('combobox', { name: 'Search members' });
  await expect(search).toBeFocused();
  // Nobody is the first row; typing narrows the list; Enter picks the highlight.
  await expect(page.getByRole('option').first()).toHaveAccessibleName('Nobody');
  await search.fill(username.slice(0, 6));
  await page.keyboard.press('Enter');

  await expect(dialog.getByTestId('card-assignee')).toContainText(`@${username}`);
  await expect
    .poll(async () => (await stored(request, boardId, card.id))?.assignee?.username)
    .toBe(username);

  await dialog.getByTestId('card-assignee').click();
  await page.getByRole('option', { name: 'Nobody' }).click();
  await expect(dialog.getByTestId('card-assignee')).toContainText('Nobody');
  await expect.poll(async () => (await stored(request, boardId, card.id))?.assignee).toBeNull();
});

test('a conflict names itself inside the panel and offers Reload and Overwrite', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('conflict'), [
    'Contested',
  ]);
  const card = cards[0];
  if (!card) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');

  // Someone else writes the card after the panel has read it; freeze the live
  // card read at its pre-edit snapshot so the browser keeps the stale
  // `updated_at` and hits a real 409 from the server.
  const stale = (await (await request.get(`/api/v1/cards/${card.id}`)).json()) as unknown;
  await page.route(`**/api/v1/cards/${card.id}`, (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: stale }) : route.continue(),
  );
  await patch(request, `/api/v1/cards/${card.id}`, { description: 'Theirs' });

  await dialog.getByTestId('card-title').click();
  await dialog.getByLabel('Card title').fill('Mine');
  await dialog.getByLabel('Card title').press('Enter');

  const alert = dialog.getByRole('alert');
  await expect(alert).toContainText('This card changed while you were editing.');
  await expect(dialog).toBeVisible();

  await page.unrouteAll();
  await alert.getByRole('button', { name: 'Overwrite' }).click();
  await expect.poll(async () => (await stored(request, boardId, card.id))?.title).toBe('Mine');
});
