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

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function isHex(value: string): boolean {
  return HEX.test(value);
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

/**
 * The five hues a new tag is born with. A new tag takes the one that the fewest
 * tags on the board already wear, so two tags rarely look alike by accident;
 * the other seven hues stay reachable from the picker's recolour view.
 */
export const PRESET_HUES = ['sky', 'green', 'amber', 'violet', 'pink'] as const;

/**
 * The preset least used among `used`, ties going to the earlier preset. A colour
 * outside the presets (a hex someone typed through the API) counts for nothing:
 * it does not make any preset look taken.
 */
export function pickPresetColour(
  used: readonly (string | null)[],
  presets: readonly string[] = PRESET_HUES.map((hue) => hueColor(hue)).filter((c) => c !== ''),
): string | null {
  const counts = new Map(presets.map((color) => [color.toLowerCase(), 0]));
  for (const color of used) {
    const key = color?.toLowerCase();
    if (key !== undefined && counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = Number.POSITIVE_INFINITY;
  for (const color of presets) {
    const count = counts.get(color.toLowerCase()) ?? 0;
    if (count < bestCount) {
      best = color;
      bestCount = count;
    }
  }
  return best;
}
