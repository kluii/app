// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The board list's own facts (docs/api.md §3): how much work is on a board, how
 * many people are on it, and whether **this reader** starred it.
 *
 * A favourite is a property of the membership, not of the board: the same board
 * must be starred for one member and not for another, in the same list they
 * each read. That is the whole point of the test.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type TestClient } from './helpers/server.js';

let harness: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  harness = await startServer();
});

afterAll(async () => {
  await harness.close();
});

type ListItem = {
  id: string;
  name: string;
  role: string;
  card_count: number;
  member_count: number;
  favorite: boolean;
};

async function listed(c: TestClient): Promise<ListItem[]> {
  const response = await c.request('GET', '/api/v1/boards');
  expect(response.statusCode).toBe(200);
  return (response.json() as { items: ListItem[] }).items;
}

describe('the board list states its counts and its stars', () => {
  it("counts the cards and the members, and stars only the reader's own list", async () => {
    const owner = harness.client();
    await owner.signup(`star-owner-${owner.suffix}`);
    const created = await owner.request('POST', '/api/v1/boards', { name: 'Counted' });
    expect(created.statusCode).toBe(201);
    const board = created.json() as { id: string };

    const state = await owner.request('GET', `/api/v1/boards/${board.id}/state`);
    const columns = (state.json() as { columns: { id: string }[] }).columns;
    const firstColumn = columns[0];
    if (!firstColumn) throw new Error('the classic template did not create a column');
    for (const title of ['One', 'Two', 'Three']) {
      const card = await owner.request('POST', `/api/v1/boards/${board.id}/cards`, {
        column: firstColumn.id,
        title,
      });
      expect(card.statusCode).toBe(201);
    }

    // A second account joins as a viewer: the member count has to see it.
    const guest = harness.client();
    const guestName = `star-guest-${guest.suffix}`;
    await guest.signup(guestName);
    const invited = await owner.request('POST', `/api/v1/boards/${board.id}/members`, {
      username: guestName,
      role: 'viewer',
    });
    expect(invited.statusCode).toBe(201);

    const ownerList = await listed(owner);
    const mine = ownerList.find((item) => item.id === board.id);
    expect(mine).toBeDefined();
    expect(mine?.card_count).toBe(3);
    expect(mine?.member_count).toBe(2);
    expect(mine?.favorite).toBe(false);

    // The owner stars it; the guest's copy of the same board stays unstarred.
    const starred = await owner.request('PUT', `/api/v1/boards/${board.id}/favorite`, {
      favorite: true,
    });
    expect(starred.statusCode).toBe(200);
    expect(starred.json()).toEqual({ favorite: true });

    const ownerStarred = (await listed(owner)).find((item) => item.id === board.id);
    const guestUnstarred = (await listed(guest)).find((item) => item.id === board.id);
    expect(ownerStarred?.favorite).toBe(true);
    expect(guestUnstarred?.favorite).toBe(false);

    // Unstarring is the same call with the other value, and it persists.
    const unstarred = await guest.request('PUT', `/api/v1/boards/${board.id}/favorite`, {
      favorite: false,
    });
    expect(unstarred.statusCode).toBe(200);
    const stillStarred = (await listed(owner)).find((item) => item.id === board.id);
    expect(stillStarred?.favorite).toBe(true);
  });

  it('refuses a star on a board the reader cannot read, and on a malformed body', async () => {
    const owner = harness.client();
    await owner.signup(`star-private-${owner.suffix}`);
    const created = await owner.request('POST', '/api/v1/boards', { name: 'Private work' });
    const board = created.json() as { id: string };

    const stranger = harness.client();
    await stranger.signup(`star-stranger-${stranger.suffix}`);
    const refused = await stranger.request('PUT', `/api/v1/boards/${board.id}/favorite`, {
      favorite: true,
    });
    // 404, never 403: a stranger is not told the board exists.
    expect(refused.statusCode).toBe(404);

    const malformed = await owner.request('PUT', `/api/v1/boards/${board.id}/favorite`, {
      favourite: true,
    });
    expect(malformed.statusCode).toBe(400);
  });
});
