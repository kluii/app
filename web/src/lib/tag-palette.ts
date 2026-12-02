// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The twelve tag hues of DESIGN.md (D-21). The hexes live in tokens.css and
 * nowhere else, so this module reads them from the document at call time: a
 * palette copied into TypeScript would be the second source of colour the
 * non-negotiable forbids.
 */
export const TAG_HUES = [
  'slate',
  'gray',
  'red',
  'orange',
  'amber',
  'lime',
  'green',
  'teal',
  'sky',
  'blue',
  'violet',
  'pink',
] as const;

export type TagHue = (typeof TAG_HUES)[number];

/**
 * The five presets the tag editor offers: sky, green, amber, pink, violet. The
 * twelve hues stay — existing cards may carry any of them — and so do their
 * `--tag-*` tokens.
 */
export const PRESETS = ['sky', 'green', 'amber', 'pink', 'violet'] as const;

export type TagPreset = (typeof PRESETS)[number];

function readToken(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--tag-${name}`).trim();
  return value === '' ? null : value;
}

export function hueColor(hue: TagHue): string {
  return readToken(hue) ?? '';
}

/** The palette for the current theme, in the order the swatches are shown. */
export function palette(): { hue: TagHue; color: string }[] {
  return TAG_HUES.map((hue) => ({ hue, color: hueColor(hue) })).filter(
    (entry): entry is { hue: TagHue; color: string } => entry.color !== '',
  );
}

/** The five presets for the current theme, in the order they are shown. */
export function presetPalette(): { hue: TagPreset; color: string }[] {
  return PRESETS.map((hue) => ({ hue, color: hueColor(hue) })).filter(
    (entry): entry is { hue: TagPreset; color: string } => entry.color !== '',
  );
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function isHex(value: string): boolean {
  return HEX.test(value);
}

/**
 * The colour a new tag is born with.
 *
 * Random, but not blind: the presets already used on the board are counted, and
 * the pick is uniform among the least-used ones, so five tags created in a row
 * come out in five colours instead of colliding twice. It runs in the client
 * because the palette *is* the document (`--tag-*` in tokens.css) and a hex list
 * in TypeScript would be the second source of colour the system forbids.
 *
 * `pickNextColor` is the pure part, so the rule is testable without a stylesheet.
 */
export function pickNextColor(
  existing: readonly (string | null)[],
  palette: readonly string[],
): string | null {
  if (palette.length === 0) return null;
  const counts = new Map(palette.map((color) => [color.toLowerCase(), 0]));
  for (const color of existing) {
    const key = color?.toLowerCase();
    if (key !== undefined && counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const lowest = Math.min(...counts.values());
  const pool = [...counts.entries()]
    .filter(([, count]) => count === lowest)
    .map(([color]) => color);
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/** `pickNextColor` with the theme's five presets and a board's existing tags. */
export function nextTagColor(existing: readonly { color: string | null }[]): string | null {
  return pickNextColor(
    existing.map((tag) => tag.color),
    presetPalette().map((preset) => preset.color),
  );
}

/** Lowercase `[a-z0-9-]`, 1–24 characters, the rule the server enforces too. */
export function normalizeTag(value: string): string | null {
  const name = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return name === '' ? null : name;
}
