// SPDX-License-Identifier: AGPL-3.0-only
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Our scale and our palette both answer to `text-`: `text-mono-sm` is a size,
 * `text-ink-muted` is a colour. tailwind-merge cannot guess that from the name
 * alone, so it treats them as one group and keeps the last one — which dropped
 * the size and let a chip inherit 16 px next to a 12 px one (DESIGN.md §3).
 * The two vocabularies are declared here, once, from `tokens.css`.
 */
const SIZE = ['h1', 'h2', 'h3', 'body', 'body-sm', 'label', 'mono', 'mono-sm', 'mono-xs'];

const COLOUR = [
  'canvas',
  'column',
  'card',
  'surface',
  'surface-2',
  'surface-muted',
  'surface-raised',
  'border',
  'border-strong',
  'control-border',
  'ink',
  'ink-muted',
  'ink-subtle',
  'primary',
  'primary-hover',
  'primary-foreground',
  'plate',
  'plate-ink',
  'plate-muted',
  'plate-rule',
  'danger',
  'success',
  'warning',
  'focus',
  'selection',
  'insert-line',
  'inherit',
  'current',
];

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: SIZE }],
      'text-color': [{ text: COLOUR }],
    },
  },
});

/** Class merge: a conditional class wins over the component's default. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
