// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tag tools (docs/mcp.md §3), adapters over `tags/service.ts` — the same
 * functions the REST tag routes call.
 *
 * A tag is a board row, not a per-card label: `update_tag` renames or recolours
 * it once and every card carrying it follows, and a card write only attaches a
 * name, never a colour. `list_tags` answers the REST ordering (by name) with
 * the card count, so the two surfaces can be compared without sorting.
 */
import type { z } from 'zod';
import type { ToolContext } from '../registry.js';
import { handler } from '../registry.js';
import { createBoardTag, deleteTag, listBoardTags, updateTag } from '../../tags/service.js';
import type { TOOL_SCHEMAS } from '../schemas.js';

type Args<T extends keyof typeof TOOL_SCHEMAS> = z.infer<(typeof TOOL_SCHEMAS)[T]>;

async function listTagsTool(context: ToolContext, args: Args<'list_tags'>): Promise<unknown> {
  return { items: await listBoardTags(context.db, context.actor, args.board) };
}

/**
 * Creating a name the board already has answers the existing row: the second
 * caller's colour is ignored, exactly as on a card write.
 */
async function createTagTool(context: ToolContext, args: Args<'create_tag'>): Promise<unknown> {
  const { board, ...input } = args;
  const created = await createBoardTag(
    { db: context.db, actor: context.actor, hub: context.hub },
    board,
    input,
  );
  return created.tag;
}

/** Renaming onto a name the board already has is `409 tag_exists` (-32003). */
async function updateTagTool(context: ToolContext, args: Args<'update_tag'>): Promise<unknown> {
  const { tag, ...input } = args;
  return updateTag({ db: context.db, actor: context.actor, hub: context.hub }, tag, input);
}

async function deleteTagTool(context: ToolContext, args: Args<'delete_tag'>): Promise<unknown> {
  await deleteTag({ db: context.db, actor: context.actor, hub: context.hub }, args.tag);
  return { deleted: true };
}

export const tagTools = {
  list_tags: handler(listTagsTool),
  create_tag: handler(createTagTool),
  update_tag: handler(updateTagTool),
  delete_tag: handler(deleteTagTool),
};
