// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Board tags. A tag is a board entity: one row per (board, name), one colour,
 * referenced by cards (docs/api.md §4). Renaming or recolouring one is visible
 * on every card in the same response cycle, because the cards only reference
 * the row — there is nothing to propagate.
 *
 * Every route loads the board through `loadBoardFor`, never by id alone, so a
 * board-scoped agent key bound to another board gets the standard 404.
 */
import type { Prisma } from '@prisma/client';
import type { Db } from '../db.js';
import type { Actor } from '../lib/authz.js';
import { AppError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { recordEvent, type Tx } from '../lib/events.js';
import { commitEvent, type Hub } from '../realtime/events.js';
import type { TagDto } from '../contracts/dto.js';
import type { BoardTagDto, CreateTagInput, PatchTagInput } from '../contracts/tags.js';
import { pickTagColor } from '../lib/tag-colors.js';
import { assertAllowed, loadBoardFor } from '../boards/service.js';

type TagWrite = { db: Db; actor: Actor; hub?: Hub };

export function toTagDto(tag: { id: string; name: string; color: string | null }): TagDto {
  return { id: tag.id, name: tag.name, color: tag.color };
}

/** `GET /boards/:id/tags` — sorted by name, with how many cards carry each. */
export async function listBoardTags(db: Db, actor: Actor, boardId: string): Promise<BoardTagDto[]> {
  const loaded = await loadBoardFor(db, actor, boardId, 'board.read');
  assertAllowed(loaded.decision);
  const [tags, counts] = await Promise.all([
    db.tag.findMany({ where: { board_id: boardId }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
    db.cardTag.groupBy({
      by: ['tag_id'],
      where: { tag: { board_id: boardId } },
      _count: { _all: true },
    }),
  ]);
  const countByTagId = new Map(counts.map((row) => [row.tag_id, row._count._all]));
  return tags.map((tag) => ({
    ...toTagDto(tag),
    card_count: countByTagId.get(tag.id) ?? 0,
  }));
}

/**
 * `POST /boards/:id/tags`. Creating a name that already exists answers 200
 * with the existing row and **no colour change** — the second caller's colour
 * is ignored, exactly as on a card write.
 */
export async function createBoardTag(
  context: TagWrite,
  boardId: string,
  input: CreateTagInput,
): Promise<{ tag: TagDto; created: boolean }> {
  const { db, actor } = context;
  const loaded = await loadBoardFor(db, actor, boardId, 'board.update');
  assertAllowed(loaded.decision);

  const existing = await db.tag.findUnique({
    where: { board_id_name: { board_id: boardId, name: input.name } },
  });
  if (existing) return { tag: toTagDto(existing), created: false };

  const color = input.color === undefined ? await pickTagColor(db, boardId) : input.color;

  const tag = await db.$transaction(async (tx) => {
    const created = await tx.tag.create({
      data: { id: newId('tag'), board_id: boardId, name: input.name, color },
    });
    await recordEvent(tx, {
      boardId,
      actor,
      type: 'board.updated',
      payload: {
        board_id: boardId,
        changes: { tag_created: [null, created.name] },
      },
    });
    return created;
  });
  commitEvent(context.hub, {
    boardId,
    type: 'board.updated',
    entity: 'board',
    action: 'updated',
    payload: { board_id: boardId },
    actorLabel: actor.kind,
  });
  return { tag: toTagDto(tag), created: true };
}

/** Loads a tag and the board it belongs to, through the same `can()` gate. */
async function loadTagFor(
  db: Db,
  actor: Actor,
  tagId: string,
  action: 'board.read' | 'board.update',
): Promise<{ tag: Prisma.TagGetPayload<Record<string, never>> }> {
  const tag = await db.tag.findUnique({ where: { id: tagId } });
  if (!tag) throw new AppError('tag_not_found');
  const loaded = await loadBoardFor(db, actor, tag.board_id, action);
  assertAllowed(loaded.decision);
  return { tag };
}

/**
 * `PATCH /tags/:id` — rename (cascades by construction: cards reference the
 * row) or recolour. Renaming onto a name the board already has is
 * `409 tag_exists` and changes nothing.
 */
export async function updateTag(
  context: TagWrite,
  tagId: string,
  input: PatchTagInput,
): Promise<TagDto> {
  const { db, actor } = context;
  const { tag } = await loadTagFor(db, actor, tagId, 'board.update');

  const nextName = input.name ?? tag.name;
  const nextColor = input.color === undefined ? tag.color : (input.color ?? null);
  if (nextName === tag.name && nextColor === tag.color) return toTagDto(tag);

  if (nextName !== tag.name) {
    const clash = await db.tag.findUnique({
      where: { board_id_name: { board_id: tag.board_id, name: nextName } },
    });
    if (clash) {
      throw new AppError('tag_exists', {
        message: `This board already has a tag named ${nextName}.`,
        hint: 'Choose another name, or delete the existing tag first.',
        details: [{ path: 'name', code: 'duplicate', message: nextName }],
      });
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.tag.update({
      where: { id: tag.id },
      data: { name: nextName, color: nextColor },
    });
    const changes: Record<string, [unknown, unknown]> = {};
    if (nextName !== tag.name) {
      changes.tag_updated = [tag.name, nextName];
      if (nextColor !== tag.color) changes.tag_color = [tag.color, nextColor];
    } else {
      changes.tag_updated = [tag.color, nextColor];
    }
    await recordEvent(tx, {
      boardId: tag.board_id,
      actor,
      type: 'board.updated',
      payload: { board_id: tag.board_id, changes },
    });
    return row;
  });
  commitEvent(context.hub, {
    boardId: tag.board_id,
    type: 'board.updated',
    entity: 'board',
    action: 'updated',
    payload: { board_id: tag.board_id },
    actorLabel: actor.kind,
  });
  return toTagDto(updated);
}

/**
 * `DELETE /tags/:id` — 204. Every card loses the tag through the cascade; no
 * card and no other tag is touched.
 */
export async function deleteTag(
  context: TagWrite,
  tagId: string,
): Promise<{ boardId: string; name: string }> {
  const { db, actor } = context;
  const { tag } = await loadTagFor(db, actor, tagId, 'board.update');
  await db.$transaction(async (tx: Tx) => {
    await tx.tag.delete({ where: { id: tag.id } });
    await recordEvent(tx, {
      boardId: tag.board_id,
      actor,
      type: 'board.updated',
      payload: {
        board_id: tag.board_id,
        changes: { tag_deleted: [tag.name, null] },
      },
    });
  });
  commitEvent(context.hub, {
    boardId: tag.board_id,
    type: 'board.updated',
    entity: 'board',
    action: 'updated',
    payload: { board_id: tag.board_id },
    actorLabel: actor.kind,
  });
  return { boardId: tag.board_id, name: tag.name };
}
