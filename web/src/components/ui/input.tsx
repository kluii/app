// SPDX-License-Identifier: AGPL-3.0-only
import type { ComponentProps } from 'react';
import { cn } from '../../lib/cn';

const FIELD =
  'w-full rounded-sm border border-control-border bg-surface-2 px-2 text-body text-ink placeholder:text-ink-subtle disabled:opacity-40';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(FIELD, 'h-8', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(FIELD, 'min-h-18 py-1.5', className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <select className={cn(FIELD, 'h-8 pr-1', className)} {...props}>
      {children}
    </select>
  );
}
