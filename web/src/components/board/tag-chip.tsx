// SPDX-License-Identifier: AGPL-3.0-only
import type { CSSProperties } from 'react';
import type { Tag } from '../../api/types';
import { cn } from '../../lib/cn';

/**
 * The only inline style the app allows: a custom property set from data
 * (DESIGN.md §15). The tint and the border mix live in tokens.css.
 *
 * `className` exists for the card panel, which wraps a chip and its remove
 * cross in one hover target. Geometry stays 20 px high and radius 4 — the chip
 * is never a pill.
 */
export function TagChip({ tag, className }: { tag: Tag; className?: string }) {
  if (!tag.color) {
    return (
      <span
        className={cn(
          'inline-flex h-5 items-center rounded-key border border-border bg-surface-2 px-2 font-mono text-mono-sm text-ink-muted',
          className,
        )}
      >
        {tag.name}
      </span>
    );
  }
  return (
    <span
      className={cn(
        'tag-chip inline-flex h-5 items-center rounded-key px-2 font-mono text-mono-sm',
        className,
      )}
      style={{ '--tag': tag.color } as CSSProperties}
    >
      {tag.name}
    </span>
  );
}
