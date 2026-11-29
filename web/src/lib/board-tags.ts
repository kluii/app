// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A tag as the board sees it: one row per (board, name), one colour, and how
 * many cards wear it (`GET /boards/:id/tags`). The card panel reads this list
 * and never derives a vocabulary from the cards it can see: a tag nobody has
 * used yet still exists on the board.
 */
export type BoardTag = { id: string; name: string; color: string | null; card_count: number };

/** The most a card may carry (docs/api.md, card field rules). */
export const MAX_CARD_TAGS = 8;
