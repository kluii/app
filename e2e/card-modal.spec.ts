// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The card panel on a built server: a card opens as one dialog with nothing
 * being typed into, a field edits in place and saves on its own, Escape reverts
 * the field and not the panel, and a card can be created, moved and deleted.
 */
import { expect, test, type Page } from '@playwright/test';
import { openBoard, titlesIn, uniqueUsername } from './support';

async function focusedTag(page: Page): Promise<string> {
  return page.evaluate(() => document.activeElement?.tagName ?? 'none');
}

test('a card opens as one panel, and no text field takes focus', async ({ page, request }) => {
  const { cards } = await openBoard(page, request, uniqueUsername('read'), ['Wire the digest']);
  const card = cards[0];
  if (!card) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();

  await expect(page.getByRole('dialog')).toHaveCount(1);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 2, name: 'Wire the digest' })).toBeVisible();
  // Content first: nothing is being edited, so no text field exists to focus.
  await expect(dialog.locator('input[type="text"], textarea')).toHaveCount(0);
  expect(await focusedTag(page)).toBe('BUTTON');
  await expect(dialog.getByRole('button', { name: 'Add a description' })).toBeVisible();
  // The fields are the affordance: there is no Edit button, and no second dialog.
  await expect(dialog.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Mark as done' })).toBeVisible();
});

test('Esc closes the panel without writing anything', async ({ page, request }) => {
  const { cards, columns } = await openBoard(page, request, uniqueUsername('esc'), ['Keep me']);
  const card = cards[0];
  const [toDo] = columns;
  if (!card || !toDo) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => titlesIn(page, toDo)).toEqual(['Keep me']);
});

test('Escape reverts the field being edited and leaves the panel open', async ({
  page,
  request,
}) => {
  const { cards, columns } = await openBoard(page, request, uniqueUsername('revert'), ['Original']);
  const card = cards[0];
  const [toDo] = columns;
  if (!card || !toDo) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('card-title').click();

  const title = dialog.getByLabel('Card title');
  await expect(title).toBeFocused();
  await title.fill('Rewritten');

  // The first Escape is the field's: the old title comes back, the panel stays.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2, name: 'Original' })).toBeVisible();
  await expect(dialog.getByLabel('Card title')).toHaveCount(0);

  // The second one is the panel's.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => titlesIn(page, toDo)).toEqual(['Original']);
});

test('the title edits in place, Enter saves it, and the board shows it after a reload', async ({
  page,
  request,
}) => {
  const { cards, columns, boardId } = await openBoard(page, request, uniqueUsername('save'), [
    'First draft',
  ]);
  const card = cards[0];
  const [toDo] = columns;
  if (!card || !toDo) throw new Error('no card');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('card-title').click();
  await dialog.getByLabel('Card title').fill('Second draft');
  await dialog.getByLabel('Card title').press('Enter');

  // Still the same panel, with the saved title and no editor left behind.
  await expect(dialog.getByRole('heading', { level: 2, name: 'Second draft' })).toBeVisible();
  await expect(dialog.getByLabel('Card title')).toHaveCount(0);

  await expect
    .poll(async () => {
      const stored = (await (await request.get(`/api/v1/boards/${boardId}/state`)).json()) as {
        cards: { id: string; title: string }[];
      };
      return stored.cards.find((entry) => entry.id === card.id)?.title;
    })
    .toBe('Second draft');

  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => titlesIn(page, toDo)).toEqual(['Second draft']);
});

test('the create panel focuses the title and Ctrl+Enter creates', async ({ page, request }) => {
  const { columns } = await openBoard(page, request, uniqueUsername('create'), []);
  const [toDo] = columns;
  if (!toDo) throw new Error('no column');

  await page.getByTestId(`column-${toDo.id}`).getByRole('button', { name: 'Add card' }).click();
  const dialog = page.getByRole('dialog');
  const title = dialog.getByLabel('Card title');
  await expect(title).toBeFocused();
  // Nothing to create yet, and the column is named once, under the title.
  await expect(dialog.getByRole('button', { name: 'Create', exact: true })).toBeDisabled();
  await expect(dialog.getByText(`In ${toDo.name}`)).toBeVisible();

  await title.fill('Written with the keyboard');
  await title.press('Control+Enter');

  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => titlesIn(page, toDo)).toEqual(['Written with the keyboard']);
});

test('a new card can be born with a description, a tag, a due date and an assignee', async ({
  page,
  request,
}) => {
  const username = uniqueUsername('born');
  const { columns, boardId } = await openBoard(page, request, username, []);
  const [toDo] = columns;
  if (!toDo) throw new Error('no column');

  await page.getByTestId(`column-${toDo.id}`).getByRole('button', { name: 'Add card' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Card title').fill('Born complete');
  await dialog.getByLabel('Description').fill('Everything at once.');

  await dialog.getByTestId('tag-picker-open').click();
  await page.getByRole('combobox', { name: 'Search tags' }).fill('launch');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');

  await dialog.getByTestId('card-due').click();
  await page.getByRole('grid').getByRole('button', { name: /15/u }).first().click();

  await dialog.getByTestId('card-assignee').click();
  await page.getByRole('option', { name: `@${username}` }).click();

  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  const stored = (await (await request.get(`/api/v1/boards/${boardId}/state`)).json()) as {
    cards: {
      title: string;
      description: string | null;
      tags: { name: string; color: string | null }[];
      due_at: string | null;
      assignee: { username: string } | null;
    }[];
  };
  const card = stored.cards.find((entry) => entry.title === 'Born complete');
  expect(card?.description).toBe('Everything at once.');
  expect(card?.tags.map((tag) => tag.name)).toEqual(['launch']);
  // A new tag is born coloured, from the presets, without the reader choosing.
  expect(card?.tags[0]?.color).toMatch(/^#[0-9a-f]{6}$/iu);
  expect(card?.due_at).not.toBeNull();
  expect(card?.assignee?.username).toBe(username);
});

test('the card menu moves a card to another column', async ({ page, request }) => {
  const { cards, columns } = await openBoard(page, request, uniqueUsername('menu'), ['Move me']);
  const card = cards[0];
  const [toDo, doing] = columns;
  if (!card || !toDo || !doing) throw new Error('no card');

  await page.getByTestId(`card-menu-${card.id}`).click();
  await page.getByRole('menuitem', { name: `Move to ${doing.name}` }).click();

  await expect.poll(() => titlesIn(page, doing)).toEqual(['Move me']);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => titlesIn(page, doing)).toEqual(['Move me']);
  expect(await titlesIn(page, toDo)).toEqual([]);
});

test('deleting from the card menu names the card and removes it', async ({ page, request }) => {
  const { cards, columns } = await openBoard(page, request, uniqueUsername('delete'), [
    'Doomed',
    'Survivor',
  ]);
  const card = cards[0];
  const [toDo] = columns;
  if (!card || !toDo) throw new Error('no card');

  await page.getByTestId(`card-menu-${card.id}`).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();

  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Doomed');
  await confirm.getByRole('button', { name: 'Delete' }).click();

  await expect.poll(() => titlesIn(page, toDo)).toEqual(['Survivor']);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => titlesIn(page, toDo)).toEqual(['Survivor']);
});
