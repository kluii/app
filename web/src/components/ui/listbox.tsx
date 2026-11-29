// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { cn } from '../../lib/cn';
import { Input } from './input';

export type ListboxOption = {
  id: string;
  content: ReactNode;
  selected?: boolean;
  /** Fixed to the right of the row: a count, a tick. */
  trailing?: ReactNode;
  /** A control that lives beside the row, not inside the listbox (an option holds no buttons). */
  aside?: ReactNode;
  /** A rule above this row: the action rows sit under the choices. */
  separatorBefore?: boolean;
};

/**
 * A search field over a list of options, with the focus staying in the field:
 * the arrows move the highlighted row (`aria-activedescendant`), Enter activates
 * it, and the pointer does the same without stealing the focus. The caller owns
 * what an activation means, so the same list serves one choice (an assignee) and
 * many (a card's tags).
 */
export function Listbox({
  options,
  query,
  onQueryChange,
  onActivate,
  searchLabel,
  listLabel,
  notice,
  multiple = false,
  preferredId,
  inputRef,
  onKeyDownActive,
}: {
  options: ListboxOption[];
  query: string;
  onQueryChange: (value: string) => void;
  onActivate: (id: string) => void;
  searchLabel: string;
  listLabel: string;
  /** A line above the rows: why the list is short, or empty. */
  notice?: string;
  multiple?: boolean;
  /** The row highlighted when the list (re)opens or the query changes. */
  preferredId?: string | null;
  inputRef?: Ref<HTMLInputElement>;
  /** First look at a key; return true to say it was handled. */
  onKeyDownActive?: (event: KeyboardEvent<HTMLInputElement>, activeId: string | null) => boolean;
}) {
  const base = useId();
  const [picked, setPicked] = useState<string | null>(null);

  // A new query starts from the preferred row again, not from where the last one ended.
  useEffect(() => setPicked(null), [query]);

  const exists = (id: string | null | undefined): id is string =>
    id !== null && id !== undefined && options.some((option) => option.id === id);
  const active = exists(picked)
    ? picked
    : exists(preferredId)
      ? preferredId
      : (options[0]?.id ?? null);
  const domId = (id: string): string => `${base}-${id}`;
  const activeDomId = active === null ? null : domId(active);

  useEffect(() => {
    if (activeDomId !== null) {
      document.getElementById(activeDomId)?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeDomId]);

  const step = (delta: number): void => {
    if (options.length === 0) return;
    const index = options.findIndex((option) => option.id === active);
    const next = Math.min(options.length - 1, Math.max(0, index + delta));
    setPicked(options[next]?.id ?? null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (onKeyDownActive?.(event, active) === true) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active !== null) onActivate(active);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <Input
        ref={inputRef}
        role="combobox"
        aria-expanded="true"
        aria-controls={`${base}-list`}
        aria-activedescendant={activeDomId ?? undefined}
        aria-autocomplete="list"
        aria-label={searchLabel}
        placeholder={searchLabel}
        autoComplete="off"
        spellCheck={false}
        value={query}
        className="text-body-sm"
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {notice ? <p className="px-2 py-1 text-body-sm text-ink-subtle">{notice}</p> : null}
      <div
        className={cn(
          'flex max-h-64 items-start gap-1 overflow-y-auto',
          options.length === 0 && 'hidden',
        )}
      >
        <ul
          id={`${base}-list`}
          role="listbox"
          aria-label={listLabel}
          aria-multiselectable={multiple || undefined}
          className="flex min-w-0 flex-1 flex-col"
        >
          {options.map((option) => (
            <li
              key={option.id}
              role="presentation"
              className={cn(option.separatorBefore && 'mt-1 border-t border-border pt-1')}
            >
              <div
                id={domId(option.id)}
                role="option"
                aria-selected={option.selected === true}
                tabIndex={-1}
                onMouseMove={() => setPicked(option.id)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onActivate(option.id)}
                className={cn(
                  'flex h-8 min-w-0 cursor-default items-center gap-2 rounded-sm px-2 text-body-sm text-ink transition-colors duration-(--dur-fast) ease-(--ease)',
                  active === option.id && 'bg-surface-2',
                )}
              >
                <span className="flex min-w-0 flex-1 items-center gap-2">{option.content}</span>
                {option.trailing}
              </div>
            </li>
          ))}
        </ul>
        {options.some((option) => option.aside !== undefined) ? (
          <div className="flex shrink-0 flex-col">
            {options.map((option) => (
              <div
                key={option.id}
                className={cn(option.separatorBefore && 'mt-1 border-t border-border pt-1')}
              >
                <div
                  data-active={active === option.id ? 'true' : undefined}
                  className="group flex h-8 items-center"
                >
                  {option.aside}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
