// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { markFor } from '../src/components/auth/provider-mark';

/**
 * The mark is chosen by slug, and the slug is a string an instance admin types.
 * A plain-object lookup answers for inherited keys too — `MARKS['constructor']`
 * is `Object`, not `undefined` — so the fallback guard has to test ownership,
 * or a provider slugged `constructor` renders a function where a path belongs.
 */
describe('the provider mark', () => {
  it('draws the vendored path for a slug it knows', () => {
    expect(markFor('google', 'Google').type).toBe('svg');
    expect(markFor('Authentik SSO', 'Authentik').type).toBe('svg');
    expect(markFor('whatever', 'GitLab').type).toBe('svg');
  });

  it('falls back to the key glyph for a slug it does not know', () => {
    expect(markFor('pocket-id', 'Pocket ID').type).not.toBe('svg');
  });

  it('does not read Object.prototype for an inherited key', () => {
    for (const slug of ['constructor', 'toString', '__proto__', 'valueOf', 'hasOwnProperty']) {
      expect(markFor(slug, slug).type, slug).not.toBe('svg');
    }
  });
});
