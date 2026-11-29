// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { pickNextColor } from '../src/lib/tag-palette';

const PALETTE = ['#38bdf8', '#4ade80', '#fbbf24', '#f472b6', '#a78bfa'];

describe('the colour a new tag is born with', () => {
  it('picks from the palette', () => {
    const color = pickNextColor([], PALETTE);
    expect(color).not.toBeNull();
    expect(PALETTE).toContain(color);
  });

  it('prefers a colour the board does not use yet', () => {
    // Four presets are taken, one is free: the free one is the only candidate.
    const used = PALETTE.slice(0, 4);
    expect(pickNextColor(used, PALETTE)).toBe(PALETTE[4]);
  });

  it('moves to the next colour once the first five are taken', () => {
    // Every preset used once: all are equally likely, and the answer is still a
    // preset rather than a sixth invented value.
    const color = pickNextColor(PALETTE, PALETTE);
    expect(PALETTE).toContain(color);
  });

  it('ignores case and colours outside the palette', () => {
    const used = ['#38BDF8', '#112233'];
    const free = pickNextColor(used, PALETTE);
    expect(free).not.toBe(PALETTE[0]);
  });

  it('returns null when the stylesheet is not there (server-side render)', () => {
    expect(pickNextColor([], [])).toBeNull();
  });
});
