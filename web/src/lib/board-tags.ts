// SPDX-License-Identifier: AGPL-3.0-only
import type { Card, Tag } from '../api/types';

/** A tag as the board sees it: one name, one colour, and how many cards wear it. */
export type BoardTag = { name: string; color: string | null; count: number };

/** The API's tag input, not the DTO: a tag with no colour omits the field. */
export type TagInput = { name: string; color?: string };

/** The most a card may carry (docs/api.md, card field rules). */
export const MAX_CARD_TAGS = 8;

/**
 * The board's tag vocabulary, read off the cards and the board's colour
 * defaults. Tags are stored per card, so the board's list is the union of what
 * its cards carry plus any name the board has a default colour for. A name takes
 * its most common colour on the cards, then the board default, then none.
 * Most used first, then alphabetical: the order the picker lists them in.
 */
export function boardTags(
  cards: readonly Pick<Card, 'tags'>[],
  defaults: Readonly<Record<string, string>> = {},
): BoardTag[] {
  const byName = new Map<string, { count: number; colors: Map<string, number> }>();
  for (const card of cards) {
    for (const tag of card.tags) {
      const entry = byName.get(tag.name) ?? { count: 0, colors: new Map() };
      entry.count += 1;
      if (tag.color) entry.colors.set(tag.color, (entry.colors.get(tag.color) ?? 0) + 1);
      byName.set(tag.name, entry);
    }
  }
  for (const name of Object.keys(defaults)) {
    if (!byName.has(name)) byName.set(name, { count: 0, colors: new Map() });
  }
  return [...byName.entries()]
    .map(([name, entry]) => {
      let color: string | null = defaults[name] ?? null;
      let best = 0;
      for (const [candidate, votes] of entry.colors) {
        if (votes > best) {
          color = candidate;
          best = votes;
        }
      }
      return { name, color, count: entry.count };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function toTagInput(tags: readonly Tag[]): TagInput[] {
  return tags.map((tag) => (tag.color ? { name: tag.name, color: tag.color } : { name: tag.name }));
}
