// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Board tags (docs/api.md §4). A tag is a board entity: one row per
 * (board, name), one colour, referenced by cards. `color` is `#RRGGBB` or
 * null — null is the neutral chip, and clearing a colour sends `null`.
 */
import { z } from 'zod';
import { idSchema } from './common.js';
import { tagNameSchema } from './cards.js';
import type { TagDto } from './dto.js';

export const tagColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'a colour is #RRGGBB')
  .nullable();

export const createTagSchema = z
  .object({
    name: tagNameSchema,
    color: tagColorSchema.optional(),
  })
  .strict();

/**
 * `color: null` clears the colour back to the neutral chip; an absent field
 * leaves the stored value alone.
 */
export const patchTagSchema = z
  .object({
    name: tagNameSchema.optional(),
    color: tagColorSchema.optional(),
  })
  .strict();

/** `GET /boards/:id/tags` items: the tag plus how many cards carry it. */
export type BoardTagDto = TagDto & { card_count: number };

export type CreateTagInput = z.infer<typeof createTagSchema>;
export type PatchTagInput = z.infer<typeof patchTagSchema>;

export const tagIdSchema = idSchema('tag');
