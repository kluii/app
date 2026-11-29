// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The colour a new tag is born with.
 *
 * Random, but not blind: the count of each preset already in use on the board
 * is the weight, and the pick is uniform among the least-used ones. Five tags
 * created in a row therefore come out in five different colours instead of
 * colliding twice, and a board stays varied as it grows. An explicit colour is
 * never replaced, and an explicit `null` stays the neutral chip.
 *
 * The palette is `tokens.css` (`--tag-*`), which the server cannot read;
 * `TAG_PRESET_COLORS` carries the five dark-theme values the client shows.
 */
import type { Prisma } from '@prisma/client';
import type { Db } from '../db.js';
import { TAG_PRESET_COLORS } from '../contracts/tags.js';

type TagReader = Pick<Db | Prisma.TransactionClient, 'tag'>;

async function tagColorCounts(db: TagReader, boardId: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>(TAG_PRESET_COLORS.map((color) => [color, 0]));
  const rows = await db.tag.findMany({ where: { board_id: boardId }, select: { color: true } });
  for (const row of rows) {
    const color = row.color?.toLowerCase();
    if (color !== undefined && counts.has(color)) counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  return counts;
}

function leastUsedColor(counts: Map<string, number>): string {
  const lowest = Math.min(...counts.values());
  const candidates = [...counts.entries()]
    .filter(([, count]) => count === lowest)
    .map(([color]) => color);
  const pick = candidates[Math.floor(Math.random() * candidates.length)] ?? TAG_PRESET_COLORS[0];
  counts.set(pick, (counts.get(pick) ?? 0) + 1);
  return pick;
}

/** One pick, for a single tag creation. */
export async function pickTagColor(db: TagReader, boardId: string): Promise<string> {
  return leastUsedColor(await tagColorCounts(db, boardId));
}

/**
 * A picker for a batch: the counts are read once and updated as colours are
 * consumed, so three tags created by one card write cannot share one preset
 * while the others sit unused.
 */
export async function tagColorPicker(db: TagReader, boardId: string): Promise<() => string> {
  const counts = await tagColorCounts(db, boardId);
  return () => leastUsedColor(counts);
}
