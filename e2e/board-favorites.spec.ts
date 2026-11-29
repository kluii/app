// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';
import { PASSWORD, post, uniqueUsername } from './support';

/**
 * The boards page states what each board holds, and lets a reader star one.
 * A favourite is the reader's own: it survives a reload, and it moves the tile
 * to the top of the list without touching the board itself.
 */
test('a tile states its cards and members, and a star survives a reload', async ({
  page,
  request,
}) => {
  const username = uniqueUsername('favourite');
  const signup = await request.post('/api/v1/auth/signup', {
    data: { email: `${username}@klui.test`, username, password: PASSWORD },
  });
  expect(signup.status()).toBe(201);

  const older = await post<{ id: string }>(request, '/api/v1/boards', { name: 'Older board' });
  const newer = await post<{ id: string }>(request, '/api/v1/boards', { name: 'Newer board' });

  const olderState = (await (await request.get(`/api/v1/boards/${older.id}/state`)).json()) as {
    columns: { id: string }[];
  };
  const firstColumn = olderState.columns[0];
  if (!firstColumn) throw new Error('the classic template did not create a column');
  for (const title of ['First', 'Second']) {
    await post(request, `/api/v1/boards/${older.id}/cards`, {
      column: firstColumn.id,
      title,
    });
  }

  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto('/boards', { waitUntil: 'domcontentloaded' });

  // Two cards and one member on the older board; nothing on the newer one.
  const olderTile = page.getByTestId(`board-favorite-${older.id}`).locator('..');
  await expect(olderTile.getByText('2 cards')).toBeVisible();
  await expect(olderTile.getByText('1 member')).toBeVisible();
  const newerTile = page.getByTestId(`board-favorite-${newer.id}`).locator('..');
  await expect(newerTile.getByText('0 cards')).toBeVisible();

  // Newest first, until something is starred.
  await expect(page.getByRole('link', { name: 'Open Newer board' })).toBeVisible();
  await page.getByTestId(`board-favorite-${older.id}`).click();
  await expect(page.getByTestId(`board-favorite-${older.id}`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId(`board-favorite-${older.id}`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The star is a preference, not a board edit: the board keeps its name and
  // the API reports the flag on the list.
  const listed = (await (await request.get('/api/v1/boards')).json()) as {
    items: { id: string; favorite: boolean }[];
  };
  expect(listed.items.find((item) => item.id === older.id)?.favorite).toBe(true);
  expect(listed.items.find((item) => item.id === newer.id)?.favorite).toBe(false);
});
