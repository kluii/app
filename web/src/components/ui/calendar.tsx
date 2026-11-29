// SPDX-License-Identifier: AGPL-3.0-only
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { getLocale } from '../../i18n';
import { cn } from '../../lib/cn';
import { Button } from './button';

/** `2026-11-29` in the reader's own calendar: a day is a label, never an instant. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), last));
}

/** 0 is Sunday. The locale decides when the platform knows it; Monday otherwise. */
function firstWeekday(locale: string): number {
  const intl = new Intl.Locale(locale) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const info = intl.getWeekInfo?.() ?? intl.weekInfo;
  return info ? info.firstDay % 7 : 1;
}

/**
 * A month grid on the tokens: seven columns, days in `mono-sm`, today circled,
 * the chosen day in the ink fill. One tab stop (the focused day); arrows move by
 * a day or a week, PageUp and PageDown by a month, Home and End to the ends of
 * the week. Built here because a native date input would bring the OS calendar
 * with it, and nothing else in the system looks like that.
 */
export function Calendar({
  value,
  onSelect,
  onClear,
  labels,
}: {
  value: Date | null;
  onSelect: (date: Date) => void;
  onClear: () => void;
  labels: { previous: string; next: string; clear: string; grid: string };
}) {
  const locale = getLocale();
  const today = useMemo(() => new Date(), []);
  const [focus, setFocus] = useState<Date>(value ?? today);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const moved = useRef(false);

  const month = new Date(focus.getFullYear(), focus.getMonth(), 1);
  const lead = (month.getDay() - firstWeekday(locale) + 7) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length }, (_unused, index) => addDays(month, index)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const rows = Array.from({ length: cells.length / 7 }, (_unused, row) =>
    cells.slice(row * 7, row * 7 + 7),
  );

  const weekdays = Array.from({ length: 7 }, (_unused, index) => {
    const reference = new Date(2023, 0, 1 + ((firstWeekday(locale) + index) % 7)); // a Sunday + n
    return {
      narrow: new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(reference),
      long: new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(reference),
    };
  });

  // Keyboard moves land focus on the new day once it has rendered.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    refs.current.get(dayKey(focus))?.focus();
  }, [focus]);

  const move = (next: Date): void => {
    moved.current = true;
    setFocus(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const offset = firstWeekday(locale);
    const column = (focus.getDay() - offset + 7) % 7;
    const next: Date | null =
      event.key === 'ArrowLeft'
        ? addDays(focus, -1)
        : event.key === 'ArrowRight'
          ? addDays(focus, 1)
          : event.key === 'ArrowUp'
            ? addDays(focus, -7)
            : event.key === 'ArrowDown'
              ? addDays(focus, 7)
              : event.key === 'Home'
                ? addDays(focus, -column)
                : event.key === 'End'
                  ? addDays(focus, 6 - column)
                  : event.key === 'PageUp'
                    ? addMonths(focus, -1)
                    : event.key === 'PageDown'
                      ? addMonths(focus, 1)
                      : null;
    if (next === null) return;
    event.preventDefault();
    move(next);
  };

  const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(month);
  const chosen = value === null ? null : dayKey(value);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Button
          size="icon"
          variant="ghost"
          aria-label={labels.previous}
          onClick={() => setFocus(addMonths(focus, -1))}
        >
          <ChevronLeft aria-hidden className="size-4" strokeWidth={1.5} />
        </Button>
        <p aria-live="polite" className="text-body-sm text-ink">
          {title}
        </p>
        <Button
          size="icon"
          variant="ghost"
          aria-label={labels.next}
          onClick={() => setFocus(addMonths(focus, 1))}
        >
          <ChevronRight aria-hidden className="size-4" strokeWidth={1.5} />
        </Button>
      </div>

      <div role="grid" aria-label={labels.grid} onKeyDown={onKeyDown} className="flex flex-col">
        <div role="row" className="grid grid-cols-7">
          {weekdays.map((day) => (
            <span
              key={day.long}
              role="columnheader"
              aria-label={day.long}
              className="flex h-8 items-center justify-center font-mono text-mono-sm text-ink-subtle"
            >
              {day.narrow}
            </span>
          ))}
        </div>
        {rows.map((row, index) => (
          <div key={index} role="row" className="grid grid-cols-7">
            {row.map((date, column) => {
              if (date === null) return <span key={column} role="gridcell" aria-hidden />;
              const key = dayKey(date);
              const selected = key === chosen;
              return (
                <span
                  key={key}
                  role="gridcell"
                  aria-selected={selected}
                  className="flex justify-center"
                >
                  <button
                    ref={(element) => {
                      if (element) refs.current.set(key, element);
                      else refs.current.delete(key);
                    }}
                    type="button"
                    tabIndex={key === dayKey(focus) ? 0 : -1}
                    aria-label={new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(date)}
                    aria-current={key === dayKey(today) ? 'date' : undefined}
                    onClick={() => onSelect(date)}
                    className={cn(
                      'size-8 rounded-full border border-transparent font-mono text-mono-sm tabular-nums transition-colors duration-(--dur-fast) ease-(--ease)',
                      selected
                        ? 'bg-primary text-primary-foreground hover:bg-primary-hover'
                        : 'text-ink hover:bg-surface-2',
                      key === dayKey(today) && !selected && 'border-ink-muted',
                    )}
                  >
                    {date.getDate()}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex justify-end border-t border-border pt-2">
        <Button size="sm" variant="ghost" disabled={value === null} onClick={onClear}>
          {labels.clear}
        </Button>
      </div>
    </div>
  );
}
