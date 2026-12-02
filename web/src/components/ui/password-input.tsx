// SPDX-License-Identifier: AGPL-3.0-only
import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { t } from '../../i18n';
import { cn } from '../../lib/cn';
import { Input } from './input';

/**
 * A password field with the reveal it always asks for. The control is a sibling
 * of the input inside a wrapper, never a child of it: an `<input>` holds no
 * element, and a nested button would be invisible to a keyboard. `aria-pressed`
 * states the mode, the label states the action, and the input keeps the id the
 * field's `<label>` points at.
 *
 * The toggle's name contains the word "password", so a substring label lookup
 * (`getByLabel('Password')`) now matches two elements. E2E lookups for the field
 * pass `{ exact: true }` — keep them exact rather than renaming the control to
 * something a screen reader would hear as "Show".
 */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className={cn('pr-11', className)} />
      <button
        type="button"
        aria-pressed={shown}
        aria-label={shown ? t('auth.password.hide') : t('auth.password.show')}
        onClick={() => setShown((current) => !current)}
        className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-key text-ink-subtle transition-colors duration-[var(--dur-fast)] hover:text-ink"
      >
        {shown ? (
          <EyeOff aria-hidden="true" size={16} strokeWidth={1.5} />
        ) : (
          <Eye aria-hidden="true" size={16} strokeWidth={1.5} />
        )}
      </button>
    </div>
  );
}
