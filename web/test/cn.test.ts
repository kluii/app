// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { cn } from '../src/lib/cn';

describe('cn — the two `text-` vocabularies', () => {
  it('keeps the size when a colour follows it', () => {
    const merged = cn(
      'inline-flex h-5 items-center rounded-key border border-border px-2 font-mono text-mono-sm text-ink-muted',
    );
    expect(merged).toContain('text-mono-sm');
    expect(merged).toContain('text-ink-muted');
  });

  it('keeps the size when a colour comes first', () => {
    const merged = cn('text-ink-muted text-mono-sm');
    expect(merged).toContain('text-mono-sm');
    expect(merged).toContain('text-ink-muted');
  });

  it('still lets a later size override an earlier one', () => {
    expect(cn('text-body', 'text-mono-sm')).toBe('text-mono-sm');
  });

  it('still lets a later colour override an earlier one', () => {
    expect(cn('text-ink', 'text-ink-muted')).toBe('text-ink-muted');
  });

  it('keeps an arbitrary colour out of the size slot', () => {
    expect(cn('text-mono-sm', 'text-[#fbbf24]')).toContain('text-mono-sm');
  });
});
