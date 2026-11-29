// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Board tags through the real API and the real database (docs/api.md §4).
 *
 * The point of the model: a tag is a board entity, so recolouring or renaming
 * one is visible on every card in the same response cycle, a card write never
 * recolours an existing tag, and a board-scoped agent key bound to another
 * board gets the standard 404 on all four routes.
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

type Board = { id: string; name: string; slug: string };
type Column = { id: string; name: string };
type Tag = { id: string; name: string; color: string | null };
type BoardTag = Tag & { card_count: number };
type Card = {
  id: string;
  title: string;
  tags: { id: string; name: string; color: string | null }[];
};

async function boardWithColumn(c: TestClient): Promise<{ board: Board; column: Column }> {
  await c.signup(`tags-${c.suffix}`);
  const created = await c.request('POST', '/api/v1/boards', { name: 'Tag board' });
  expect(created.statusCode).toBe(201);
  const board = created.json() as Board;
  const state = await c.request('GET', `/api/v1/boards/${board.id}/state`);
  const column = (state.json() as { columns: Column[] }).columns[0];
  if (!column) throw new Error('the template board has no column');
  return { board, column };
}

async function addCard(
  c: TestClient,
  boardId: string,
  columnId: string,
  title: string,
  tags?: unknown,
): Promise<Card> {
  const response = await c.request('POST', `/api/v1/boards/${boardId}/cards`, {
    column: columnId,
    title,
    ...(tags === undefined ? {} : { tags }),
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as Card;
}

async function listTags(c: TestClient, boardId: string): Promise<BoardTag[]> {
  const response = await c.request('GET', `/api/v1/boards/${boardId}/tags`);
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { items: BoardTag[] }).items;
}

async function readCard(c: TestClient, cardId: string): Promise<Card> {
  const response = await c.request('GET', `/api/v1/cards/${cardId}`);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as Card;
}

/** Three cards sharing one tag, plus one other tag on the first card. */
async function boardWithSharedTag(c: TestClient): Promise<{
  board: Board;
  column: Column;
  cards: Card[];
  design: BoardTag;
}> {
  const { board, column } = await boardWithColumn(c);
  const cards = [
    await addCard(c, board.id, column.id, 'One', ['design', 'api']),
    await addCard(c, board.id, column.id, 'Two', ['design']),
    await addCard(c, board.id, column.id, 'Three', ['design']),
  ];
  const design = (await listTags(c, board.id)).find((tag) => tag.name === 'design');
  if (!design) throw new Error('the shared tag was not created');
  return { board, column, cards, design };
}

describe('board tags', () => {
  it('recolours one tag and all three cards serialise the new colour', async () => {
    const c = harness.client();
    const { board, cards, design } = await boardWithSharedTag(c);

    const patched = await c.request('PATCH', `/api/v1/tags/${design.id}`, {
      color: '#123456',
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(patched.json()).toMatchObject({ id: design.id, name: 'design', color: '#123456' });

    for (const card of cards) {
      const read = await readCard(c, card.id);
      const tag = read.tags.find((entry) => entry.name === 'design');
      expect(tag).toMatchObject({ id: design.id, name: 'design', color: '#123456' });
    }
    // The board listing agrees, with the card count.
    const listed = await listTags(c, board.id);
    expect(listed.find((tag) => tag.name === 'design')).toMatchObject({
      id: design.id,
      color: '#123456',
      card_count: 3,
    });
  });

  it('renames a tag and every card answers the new name with the same id', async () => {
    const c = harness.client();
    const { board, cards, design } = await boardWithSharedTag(c);

    const patched = await c.request('PATCH', `/api/v1/tags/${design.id}`, { name: 'maquette' });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(patched.json()).toMatchObject({ id: design.id, name: 'maquette' });

    for (const card of cards) {
      const read = await readCard(c, card.id);
      const tag = read.tags.find((entry) => entry.id === design.id);
      expect(tag).toMatchObject({ id: design.id, name: 'maquette' });
      expect(read.tags.some((entry) => entry.name === 'design')).toBe(false);
    }
    expect((await listTags(c, board.id)).map((tag) => tag.name).sort()).toEqual([
      'api',
      'maquette',
    ]);
    // One row: the rename did not duplicate the tag.
    expect(await harness.db.tag.count({ where: { board_id: board.id } })).toBe(2);
  });

  it('refuses a rename onto an existing name with 409 tag_exists and changes nothing', async () => {
    const c = harness.client();
    const { board, cards, design } = await boardWithSharedTag(c);
    const before = await listTags(c, board.id);

    const patched = await c.request('PATCH', `/api/v1/tags/${design.id}`, { name: 'api' });
    expect(patched.statusCode).toBe(409);
    expect((patched.json() as { error: { code: string } }).error.code).toBe('tag_exists');

    expect(await listTags(c, board.id)).toEqual(before);
    for (const card of cards) {
      const read = await readCard(c, card.id);
      expect(read.tags.find((entry) => entry.id === design.id)?.name).toBe('design');
    }
  });

  it('deletes a tag: 204, the cards keep their other tags, the tag is gone', async () => {
    const c = harness.client();
    const { board, cards, design } = await boardWithSharedTag(c);

    const deleted = await c.request('DELETE', `/api/v1/tags/${design.id}`);
    expect(deleted.statusCode).toBe(204);

    // No card was deleted, and the surviving tag is untouched.
    expect(await harness.db.card.count({ where: { board_id: board.id } })).toBe(3);
    expect(await harness.db.tag.count({ where: { board_id: board.id } })).toBe(1);
    for (const card of cards) {
      const read = await readCard(c, card.id);
      expect(read.tags.some((entry) => entry.id === design.id)).toBe(false);
    }
    const first = await readCard(c, cards[0]?.id ?? '');
    expect(first.tags.map((tag) => tag.name)).toEqual(['api']);
    expect((await listTags(c, board.id)).map((tag) => tag.name)).toEqual(['api']);
  });

  it('creates a tag twice: 201 then 200, one row, colour unchanged by the second call', async () => {
    const c = harness.client();
    const { board } = await boardWithColumn(c);

    const first = await c.request('POST', `/api/v1/boards/${board.id}/tags`, {
      name: 'Urgent',
      color: '#AA0000',
    });
    expect(first.statusCode, first.body).toBe(201);
    const created = first.json() as Tag;
    expect(created).toMatchObject({ name: 'urgent', color: '#AA0000' });
    expect(created.id).toMatch(/^tag_[0-9A-Za-z]{22}$/);

    const second = await c.request('POST', `/api/v1/boards/${board.id}/tags`, {
      name: 'urgent',
      color: '#00AA00',
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(created);

    const tags = await harness.db.tag.findMany({ where: { board_id: board.id } });
    expect(tags).toHaveLength(1);
    expect(tags[0]?.color).toBe('#AA0000');
  });

  it('gives a new tag a colour from the presets when the caller names none', async () => {
    const c = harness.client();
    const { board } = await boardWithColumn(c);
    const presets = ['#38bdf8', '#4ade80', '#fbbf24', '#f472b6', '#a78bfa'];

    const response = await c.request('POST', `/api/v1/boards/${board.id}/tags`, { name: 'Design' });
    expect(response.statusCode, response.body).toBe(201);
    const created = response.json() as Tag;
    expect(presets).toContain(created.color);
  });

  it('spreads the colours over five tags created without one', async () => {
    // Least-used first: five creations must not land on the same preset twice
    // while the four others sit unused.
    const c = harness.client();
    const { board } = await boardWithColumn(c);
    const colors: (string | null)[] = [];
    for (const name of ['alpha', 'bravo', 'charlie', 'delta', 'echo']) {
      const response = await c.request('POST', `/api/v1/boards/${board.id}/tags`, { name });
      colors.push((response.json() as Tag).color);
    }
    expect(new Set(colors).size).toBe(5);
  });

  it('keeps an explicit colour, and an explicit null, on creation', async () => {
    const c = harness.client();
    const { board } = await boardWithColumn(c);
    const named = await c.request('POST', `/api/v1/boards/${board.id}/tags`, {
      name: 'named',
      color: '#112233',
    });
    expect((named.json() as Tag).color).toBe('#112233');
    const neutral = await c.request('POST', `/api/v1/boards/${board.id}/tags`, {
      name: 'neutral',
      color: null,
    });
    expect((neutral.json() as Tag).color).toBeNull();
  });

  it('colours a tag created by a card write, and the next one differently', async () => {
    const c = harness.client();
    const { board, column } = await boardWithColumn(c);
    const card = await c.request('POST', `/api/v1/boards/${board.id}/cards`, {
      column: column.id,
      title: 'Two new words',
      tags: ['painted', 'drafted'],
    });
    expect(card.statusCode, card.body).toBe(201);
    const tags = await harness.db.tag.findMany({ where: { board_id: board.id } });
    expect(tags).toHaveLength(2);
    for (const tag of tags) {
      expect(tag.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    expect(tags[0]?.color).not.toBe(tags[1]?.color);
  });

  it('keeps the first colour when a second card names the same tag with another colour', async () => {
    const c = harness.client();
    const { board, column } = await boardWithColumn(c);

    const first = await addCard(c, board.id, column.id, 'One', [
      { name: 'copy', color: '#FF0000' },
    ]);
    const second = await addCard(c, board.id, column.id, 'Two', [
      { name: 'copy', color: '#00FF00' },
    ]);

    // A card write never recolours an existing board tag.
    for (const card of [first, second]) {
      expect(card.tags).toEqual([{ id: expect.any(String), name: 'copy', color: '#FF0000' }]);
    }
    expect((await listTags(c, board.id))[0]).toMatchObject({ name: 'copy', color: '#FF0000' });
  });

  it('rejects a colour that is not #RRGGBB, and null is accepted as the neutral chip', async () => {
    const c = harness.client();
    const { board } = await boardWithColumn(c);

    for (const color of ['red', '#FFF', '#12345', '123456', 42]) {
      const response = await c.request('POST', `/api/v1/boards/${board.id}/tags`, {
        name: 'x',
        color,
      });
      expect(response.statusCode, `color ${String(color)}`).toBe(400);
      expect((response.json() as { error: { code: string } }).error.code).toBe('validation_failed');
    }

    const created = await c.request('POST', `/api/v1/boards/${board.id}/tags`, {
      name: 'plain',
      color: null,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ name: 'plain', color: null });

    const tag = (await listTags(c, board.id)).find((entry) => entry.name === 'plain');
    if (!tag) throw new Error('plain tag missing');
    const cleared = await c.request('PATCH', `/api/v1/tags/${tag.id}`, { color: null });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({ color: null });
  });

  it('answers 404 on all four routes to a board-scoped key of another board', async () => {
    const owner = harness.client();
    const first = await boardWithColumn(owner);
    const foreignOwner = harness.client();
    const second = await boardWithColumn(foreignOwner);

    const minted = await owner.request('POST', '/api/v1/agent-keys', {
      name: 'scoped',
      scope: 'board',
      board_id: first.board.id,
    });
    expect(minted.statusCode).toBe(201);
    const key = (minted.json() as { key: string }).key;

    // A real tag on the foreign board, to aim the id-addressed routes at.
    const foreignTagResponse = await foreignOwner.request(
      'POST',
      `/api/v1/boards/${second.board.id}/tags`,
      {
        name: 'foreign',
      },
    );
    expect(foreignTagResponse.statusCode).toBe(201);
    const foreignTag = foreignTagResponse.json() as Tag;

    const asAgent = async (
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
      path: string,
      payload?: unknown,
    ) => {
      const response = await harness.app.inject({
        method,
        url: path,
        headers: {
          authorization: `Bearer ${key}`,
          ...(payload ? { 'content-type': 'application/json' } : {}),
        },
        ...(payload ? { payload: JSON.stringify(payload) } : {}),
      });
      return {
        statusCode: response.statusCode,
        body: response.json() as { error?: { code: string } },
      };
    };

    // The board is loaded through loadBoardFor, never by id alone, so a key
    // bound to another board gets the standard not-found 404 on all four.
    const foreignBoard = second.board.id;
    for (const result of [
      await asAgent('GET', `/api/v1/boards/${foreignBoard}/tags`),
      await asAgent('POST', `/api/v1/boards/${foreignBoard}/tags`, { name: 'x' }),
      await asAgent('PATCH', `/api/v1/tags/${foreignTag.id}`, { color: '#123456' }),
      await asAgent('DELETE', `/api/v1/tags/${foreignTag.id}`),
    ]) {
      expect(result.statusCode).toBe(404);
      expect(result.body.error?.code).toBe('board_not_found');
    }

    // Nothing changed on the foreign board, and the key's own board is intact.
    expect(await harness.db.tag.count({ where: { board_id: foreignBoard } })).toBe(1);
    expect(await harness.db.tag.count({ where: { board_id: first.board.id } })).toBe(0);
    const listed = await listTags(foreignOwner, foreignBoard);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.name).toBe('foreign');
  });

  it('counts cards, not rows: a card with three tags counts once per tag', async () => {
    const c = harness.client();
    const { board, column } = await boardWithColumn(c);
    await addCard(c, board.id, column.id, 'Tagged', ['one', 'two', 'three']);
    await addCard(c, board.id, column.id, 'Twice', ['one', 'two']);

    const items = await listTags(c, board.id);
    expect(items.map((tag) => [tag.name, tag.card_count])).toEqual([
      ['one', 2],
      ['three', 1],
      ['two', 2],
    ]);
    // Sorted by name; card_count is per tag, and the join rows are 5, not 3.
    expect(await harness.db.cardTag.count({ where: { tag: { board_id: board.id } } })).toBe(5);
  });
});
