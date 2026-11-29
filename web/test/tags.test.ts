// SPDX-License-Identifier: AGPL-3.0-only
/**
 * K2-14 at the unit level: the palette the editor offers comes from tokens.css,
 * and the name rule is the one the server enforces (server/src/contracts uses
 * the same `[a-z0-9-]`, 1–24).
 */
import { describe, expect, it } from 'vitest';
import { boardTags, toTagInput } from '../src/lib/board-tags';
import { TAG_HUES, isHex, normalizeTag, pickPresetColour } from '../src/lib/tag-palette';

describe('the tag palette', () => {
  it('names the twelve hues of DESIGN.md, in order', () => {
    expect(TAG_HUES).toHaveLength(12);
    expect([...TAG_HUES]).toEqual([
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
    ]);
  });

  it('normalises a name the way the server does', () => {
    expect(normalizeTag('  Web UI  ')).toBe('web-ui');
    expect(normalizeTag('API')).toBe('api');
    expect(normalizeTag('a--b')).toBe('a-b');
    expect(normalizeTag('---')).toBeNull();
    expect(normalizeTag('x'.repeat(40))).toHaveLength(24);
  });

  it('accepts only a six-digit hex', () => {
    expect(isHex('#8B5CF6')).toBe(true);
    expect(isHex('#8b5cf6')).toBe(true);
    expect(isHex('8B5CF6')).toBe(false);
    expect(isHex('#8B5CF')).toBe(false);
    expect(isHex('rgb(1,2,3)')).toBe(false);
  });
});

describe('a new tag\u2019s colour', () => {
  const presets = ['#111111', '#222222', '#333333', '#444444', '#555555'];

  it('is the first preset on an empty board', () => {
    expect(pickPresetColour([], presets)).toBe('#111111');
  });

  it('is the preset the fewest tags already wear', () => {
    const used = ['#111111', '#111111', '#222222', '#333333', '#444444', '#444444'];
    expect(pickPresetColour(used, presets)).toBe('#555555');
  });

  it('breaks a tie towards the earlier preset and ignores case and foreign colours', () => {
    expect(pickPresetColour(['#111111', null, '#ABCDEF'], presets)).toBe('#222222');
    expect(pickPresetColour(['#222222'.toUpperCase()], presets)).toBe('#111111');
  });
});

describe('the board vocabulary', () => {
  const cards = [
    {
      tags: [
        { name: 'api', color: '#111111' },
        { name: 'web', color: null },
      ],
    },
    { tags: [{ name: 'api', color: '#111111' }] },
    {
      tags: [
        { name: 'api', color: '#222222' },
        { name: 'web', color: '#333333' },
      ],
    },
  ];

  it('counts cards, takes the commonest colour and lists the most used first', () => {
    expect(boardTags(cards)).toEqual([
      { name: 'api', color: '#111111', count: 3 },
      { name: 'web', color: '#333333', count: 2 },
    ]);
  });

  it('adds a name that only has a board default, with no cards', () => {
    expect(boardTags([], { docs: '#444444' })).toEqual([
      { name: 'docs', color: '#444444', count: 0 },
    ]);
  });

  it('sends the API shape back: no colour, no field', () => {
    expect(
      toTagInput([
        { name: 'a', color: null },
        { name: 'b', color: '#111111' },
      ]),
    ).toEqual([{ name: 'a' }, { name: 'b', color: '#111111' }]);
  });
});
