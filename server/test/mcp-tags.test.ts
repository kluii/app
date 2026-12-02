// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Board-owned tags through the transport (docs/mcp.md §3, §6).
 *
 * A tag is a board row, not a per-card label: the tools read, create, rename
 * and delete it once, and every card carrying it follows in the same cycle.
 * That is why each exit below is asserted through a **second read** — the tool
 * that wrote says what it wrote, and the board says whether it is true.
 *
 * The sixth test is the rule a card write must not break: a card that names a
 * colour for a tag the board already has attaches the tag, it does not repaint
 * it (`tags/service.ts` resolver, docs/api.md §4).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type TestClient } from './helpers/server.js';

type Rpc = {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: { structuredContent: Record<string, unknown>; isError: boolean };
  error?: { code: number; message: string; data?: Record<string, unknown> };
};

type Tag = { id: string; name: string; color: string | null };
type BoardTag = Tag & { card_count: number };
type Card = { id: string; title: string; tags: Tag[] };

let harness: Awaited<ReturnType<typeof startServer>>;
let owner: TestClient;
let key = '';

beforeAll(async () => {
  // The buckets are always on; this file is about what the tools do.
  harness = await startServer({ env: { KLUI_AGENT_WRITES: 10_000, KLUI_AGENT_READS: 10_000 } });
  owner = harness.client();
  await owner.signup(`mcp-tags-${owner.suffix}`);
  const created = await owner.request('POST', '/api/v1/agent-keys', {
    name: 'tags',
    scope: 'user',
  });
  expect(created.statusCode).toBe(201);
  key = (created.json() as { key: string }).key;
});

afterAll(async () => {
  await harness.close();
});

async function rpc(payload: unknown, bearer = key): Promise<{ statusCode: number; body: Rpc }> {
  const response = await harness.app.inject({
    method: 'POST',
    url: '/mcp',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(bearer === '' ? {} : { authorization: `Bearer ${bearer}` }),
    },
    payload: JSON.stringify(payload),
  });
  return { statusCode: response.statusCode, body: response.json() as Rpc };
}

let counter = 300;
async function call(
  name: string,
  args: Record<string, unknown> = {},
  bearer = key,
): Promise<Record<string, unknown>> {
  counter += 1;
  const response = await rpc(
    { jsonrpc: '2.0', id: counter, method: 'tools/call', params: { name, arguments: args } },
    bearer,
  );
  if (response.body.error) {
    throw new Error(`${name} answered ${JSON.stringify(response.body.error)}`);
  }
  return response.body.result?.structuredContent as Record<string, unknown>;
}

/** The error a tool answers, for the cases where failing is the contract. */
async function failure(
  name: string,
  args: Record<string, unknown> = {},
  bearer = key,
): Promise<{ code: number; message: string; data: Record<string, unknown> }> {
  counter += 1;
  const response = await rpc(
    { jsonrpc: '2.0', id: counter, method: 'tools/call', params: { name, arguments: args } },
    bearer,
  );
  if (!response.body.error) throw new Error(`${name} was expected to fail and did not`);
  return {
    code: response.body.error.code,
    message: response.body.error.message,
    data: response.body.error.data ?? {},
  };
}

/** A board of the owner's, with the column its template ships. */
async function newBoard(): Promise<{ board: string; column: string }> {
  const created = await owner.request('POST', '/api/v1/boards', { name: 'Tag tools board' });
  expect(created.statusCode).toBe(201);
  const board = (created.json() as { id: string }).id;
  const state = await owner.request('GET', `/api/v1/boards/${board}/state`);
  const column = (state.json() as { columns: { id: string }[] }).columns[0];
  if (!column) throw new Error('the template board has no column');
  return { board, column: column.id };
}

async function addCard(
  board: string,
  column: string,
  title: string,
  tags?: string[],
): Promise<Card> {
  const response = await owner.request('POST', `/api/v1/boards/${board}/cards`, {
    column,
    title,
    ...(tags === undefined ? {} : { tags }),
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as Card;
}

async function listTags(board: string): Promise<BoardTag[]> {
  const answer = await call('list_tags', { board });
  return answer.items as BoardTag[];
}

async function readCard(board: string, card: string): Promise<Card> {
  const answer = await call('get_card', { board, card });
  return answer as unknown as Card;
}

describe('the tag tools work on the board, not on a card', () => {
  it('lists the tags of a board by name, with the count REST reports', async () => {
    const { board, column } = await newBoard();
    await addCard(board, column, 'One', ['beta', 'alpha']);
    await addCard(board, column, 'Two', ['beta']);
    await addCard(board, column, 'Three', ['beta', 'gamma']);

    const items = await listTags(board);
    expect(items.map((tag) => tag.name)).toEqual(['alpha', 'beta', 'gamma']);
    expect(items.map((tag) => tag.card_count)).toEqual([1, 3, 1]);
    for (const tag of items) expect(tag.id).toMatch(/^tag_[0-9A-Za-z]{22}$/u);

    // Same rows, same order, same counts as the route a human's panel reads.
    const rest = await owner.request('GET', `/api/v1/boards/${board}/tags`);
    expect(rest.statusCode).toBe(200);
    expect((rest.json() as { items: BoardTag[] }).items).toEqual(items);
  });

  it('answers one row for a name it already has, and keeps the first colour', async () => {
    const { board } = await newBoard();

    const first = (await call('create_tag', {
      board,
      name: 'api',
      color: '#8B5CF6',
    })) as unknown as Tag;
    expect(first.name).toBe('api');
    expect(first.color).toBe('#8B5CF6');

    const second = (await call('create_tag', {
      board,
      name: 'api',
      color: '#22C55E',
    })) as unknown as Tag;
    expect(second.id).toBe(first.id);
    expect(second.color).toBe('#8B5CF6');

    // The name is normalised the way the REST contract normalises it, so a
    // capitalised retry names the same row rather than a second one.
    const shouted = (await call('create_tag', { board, name: 'API' })) as unknown as Tag;
    expect(shouted.id).toBe(first.id);

    const items = await listTags(board);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: first.id, name: 'api', color: '#8B5CF6', card_count: 0 });
  });

  it('renames a tag once and the card shows the new name straight after', async () => {
    const { board, column } = await newBoard();
    const tag = (await call('create_tag', {
      board,
      name: 'design',
      color: '#0EA5E9',
    })) as unknown as Tag;
    const card = await addCard(board, column, 'Sketches', ['design']);

    const renamed = (await call('update_tag', {
      tag: tag.id,
      name: 'brand',
    })) as unknown as Tag;
    expect(renamed).toMatchObject({ id: tag.id, name: 'brand', color: '#0EA5E9' });

    const read = await readCard(board, card.id);
    expect(read.tags).toEqual([{ id: tag.id, name: 'brand', color: '#0EA5E9' }]);
    expect((await listTags(board)).map((row) => row.name)).toEqual(['brand']);
  });

  it('deletes a tag once and the card loses it', async () => {
    const { board, column } = await newBoard();
    const tag = (await call('create_tag', {
      board,
      name: 'api',
      color: '#8B5CF6',
    })) as unknown as Tag;
    const card = await addCard(board, column, 'Wire it', ['api']);
    expect((await readCard(board, card.id)).tags).toHaveLength(1);

    expect(await call('delete_tag', { tag: tag.id })).toEqual({ deleted: true });

    expect((await readCard(board, card.id)).tags).toEqual([]);
    expect(await listTags(board)).toEqual([]);
    // The card survives its tag: deleting a label is not deleting a card.
    expect((await readCard(board, card.id)).title).toBe('Wire it');

    const gone = await failure('delete_tag', { tag: tag.id });
    expect(gone.code).toBe(-32001);
    expect(gone.data.code).toBe('tag_not_found');
  });

  /**
   * The rule docs/mcp.md §2 states and the parity table repeats: an unreadable
   * board is a 404, never a 403 that confirms the board exists.
   */
  it('answers not-found for a board-scoped key bound to another board', async () => {
    const mine = await newBoard();
    const other = await newBoard();
    const foreignTag = (await call('create_tag', {
      board: other.board,
      name: 'secret',
    })) as unknown as Tag;
    const scoped = await owner.request('POST', '/api/v1/agent-keys', {
      name: 'tags-board-only',
      scope: 'board',
      board_id: mine.board,
    });
    expect(scoped.statusCode).toBe(201);
    const scopedKey = (scoped.json() as { key: string }).key;

    const own = await call('list_tags', { board: mine.board }, scopedKey);
    expect(own.items).toEqual([]);

    for (const [tool, args] of [
      ['list_tags', { board: other.board }],
      ['create_tag', { board: other.board, name: 'nope' }],
      ['update_tag', { tag: foreignTag.id, name: 'nope' }],
      ['delete_tag', { tag: foreignTag.id }],
    ] as const) {
      const error = await failure(tool, args, scopedKey);
      expect(error.code, `${tool} leaked existence`).toBe(-32001);
      expect(error.data.code).toBe('board_not_found');
    }
  });

  it('a card write attaches a tag and never recolours it', async () => {
    const { board, column } = await newBoard();
    const tag = (await call('create_tag', {
      board,
      name: 'api',
      color: '#8B5CF6',
    })) as unknown as Tag;
    const card = await addCard(board, column, 'Wire it', ['api']);

    await call('update_card', {
      board,
      card: card.id,
      tags: [{ name: 'api', color: '#123456' }],
    });

    const read = await readCard(board, card.id);
    expect(read.tags).toEqual([{ id: tag.id, name: 'api', color: '#8B5CF6' }]);
    const [stored] = await listTags(board);
    expect(stored?.color).toBe('#8B5CF6');

    // The colour is a property of the tag, so update_tag is the way to move it
    // — and it moves on the card too.
    await call('update_tag', { tag: tag.id, color: '#123456' });
    expect((await readCard(board, card.id)).tags[0]?.color).toBe('#123456');
  });

  it('refuses a colour that is not #RRGGBB, and a rename onto a taken name', async () => {
    const { board } = await newBoard();
    const api = (await call('create_tag', { board, name: 'api' })) as unknown as Tag;
    await call('create_tag', { board, name: 'design' });
    const design = (await listTags(board)).find((row) => row.name === 'design') as BoardTag;

    const bad = await failure('create_tag', { board, name: 'ui', color: 'red' });
    expect(bad.code).toBe(-32602);
    expect(bad.data.parameter).toBe('color');

    const clash = await failure('update_tag', { tag: design.id, name: 'api' });
    expect(clash.code).toBe(-32003);
    expect(clash.data.code).toBe('tag_exists');
    expect(String(clash.data.hint)).toContain('delete the existing tag');

    // Nothing moved: the clash is a refusal, not a merge.
    const items = await listTags(board);
    expect(items.map((row) => row.name)).toEqual(['api', 'design']);
    expect(items.find((row) => row.name === 'design')?.id).toBe(design.id);
    expect(items.find((row) => row.name === 'api')?.id).toBe(api.id);
  });
});
