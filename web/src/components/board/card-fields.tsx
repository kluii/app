// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The fields of the card panel (docs/features/board-interaction.md §2).
 *
 * A field reads as text. Hovering it draws a 1 px border and the pointer says
 * "type here"; a click turns it into its editor in place. Enter or leaving
 * commits, Escape puts the old value back, and none of it changes screen. The
 * same components serve a new card: there `live` skips the edit state, since
 * nothing is saved until Create.
 */
import { CalendarDays, Check, User } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Member } from '../../api/types';
import { t } from '../../i18n';
import { cn } from '../../lib/cn';
import { restoreFocus } from '../../lib/focus';
import { formatDate } from '../../lib/format';
import { Avatar, personName } from '../ui/avatar';
import { Calendar, dayKey } from '../ui/calendar';
import { Textarea } from '../ui/input';
import { Listbox, type ListboxOption } from '../ui/listbox';
import { Popover } from '../ui/popover';

/** The resting state of anything editable: the border exists, it is just not drawn. */
const EDITABLE =
  'cursor-text rounded-sm border border-transparent transition-colors duration-(--dur-fast) ease-(--ease) hover:border-border';

/** The state of a field's border while its popover is open or its editor has focus. */
const TRIGGER =
  'inline-flex h-8 items-center gap-2 rounded-sm border border-transparent px-2 font-mono text-mono-sm transition-colors duration-(--dur-fast) ease-(--ease) hover:border-border aria-expanded:border-border';

export function Saving({ show }: { show: boolean }) {
  return (
    <span aria-live="polite" className="shrink-0 font-mono text-mono-sm text-ink-subtle">
      {show ? t('board.card.saving') : ''}
    </span>
  );
}

/** Grow a textarea with its text: one source of height, no scrollbar inside. */
function useAutosize(ref: RefObject<HTMLTextAreaElement | null>, value: string, active: boolean) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !active) return;
    // An empty field still needs one full line box: `scrollHeight` on a freshly
    // mounted textarea is measured before the serif title's line-height lands,
    // which clipped the placeholder to a sliver. The minimum is the computed
    // line height, read from the element rather than guessed.
    const fit = (): void => {
      element.style.height = 'auto';
      const line = Number.parseFloat(getComputedStyle(element).lineHeight);
      const minimum = Number.isFinite(line) ? line + 4 : 0;
      element.style.height = `${Math.max(element.scrollHeight, minimum)}px`;
    };
    fit();
    // A webfont that arrives after mount changes the metrics once.
    void document.fonts?.ready.then(fit);
  }, [ref, value, active]);
}

/** The platform closes a dialog on Escape unless the keydown is handled first. */
function swallowEscape(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape') return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

export function TitleField({
  value,
  editable,
  live,
  done,
  saving,
  inputRef,
  onCommit,
  onSubmit,
}: {
  value: string;
  editable: boolean;
  /** A new card: always an editor, every keystroke is the draft. */
  live?: boolean;
  done?: boolean;
  saving: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  onCommit: (next: string) => void;
  /** Enter on a new card creates it. */
  onSubmit?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const field = inputRef ?? ownRef;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const settled = useRef(false);
  const focusBack = useRef(false);
  const open = live === true || editing;

  useAutosize(field, live === true ? value : draft, open);

  useLayoutEffect(() => {
    if (editing) {
      field.current?.focus();
      field.current?.setSelectionRange(draft.length, draft.length);
    } else if (focusBack.current) {
      focusBack.current = false;
      buttonRef.current?.focus();
    }
    // Only the moment the state flips matters; the draft is read, not watched.
  }, [editing]);

  const finish = (commit: boolean, returnFocus: boolean): void => {
    if (settled.current) return;
    settled.current = true;
    const next = draft.trim();
    if (commit && next !== '' && next !== value) onCommit(next);
    focusBack.current = returnFocus;
    setEditing(false);
  };

  if (!editable) {
    return <span className={cn(done === true && 'text-ink-muted line-through')}>{value}</span>;
  }

  if (!open) {
    return (
      <div className="flex items-start gap-2">
        <div className="-mx-2 min-w-0 flex-1">
          <button
            ref={buttonRef}
            type="button"
            data-testid="card-title"
            onClick={() => {
              settled.current = false;
              setDraft(value);
              setEditing(true);
            }}
            className={cn(
              EDITABLE,
              'w-full px-2 py-0.5 text-left break-words',
              done === true && 'text-ink-muted line-through',
            )}
          >
            {value}
          </button>
        </div>
        <Saving show={saving} />
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <div className="-mx-2 min-w-0 flex-1">
        <textarea
          ref={field}
          rows={1}
          maxLength={200}
          data-testid="card-title-input"
          data-editing
          aria-label={t('board.card.title')}
          placeholder={t('board.card.title')}
          value={live === true ? value : draft}
          onChange={(event) => {
            const next = event.target.value.replace(/\s*\n\s*/g, ' ');
            if (live === true) onCommit(next);
            else setDraft(next);
          }}
          onBlur={() => {
            if (live !== true) finish(true, false);
          }}
          onKeyDown={(event) => {
            if (swallowEscape(event)) {
              if (live !== true) finish(false, true);
              return;
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (live === true) {
                // Ctrl+Enter bubbles to the panel; a bare Enter creates on its own.
                if (!event.ctrlKey && !event.metaKey) onSubmit?.();
              } else {
                event.stopPropagation();
                finish(true, true);
              }
            }
          }}
          className={cn(
            EDITABLE,
            'block w-full resize-none overflow-hidden bg-transparent px-2 py-0.5 text-ink placeholder:text-ink-subtle',
            'focus:border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          )}
        />
      </div>
      <Saving show={saving} />
    </div>
  );
}

export function DescriptionField({
  value,
  editable,
  live,
  saving,
  onCommit,
}: {
  /** `null` when the card has none. */
  value: string | null;
  editable: boolean;
  live?: boolean;
  saving: boolean;
  onCommit: (next: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const field = useRef<HTMLTextAreaElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const settled = useRef(false);
  const focusBack = useRef(false);
  const open = live === true || editing;

  useAutosize(field, live === true ? (value ?? '') : draft, open);

  useLayoutEffect(() => {
    if (editing) {
      field.current?.focus();
      field.current?.setSelectionRange(draft.length, draft.length);
    } else if (focusBack.current) {
      focusBack.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  const finish = (commit: boolean, returnFocus: boolean): void => {
    if (settled.current) return;
    settled.current = true;
    const next = draft.trim() === '' ? null : draft;
    if (commit && next !== value) onCommit(next);
    focusBack.current = returnFocus;
    setEditing(false);
  };

  if (!editable) {
    return value ? (
      <p className="max-w-[70ch] whitespace-pre-wrap text-body text-ink">{value}</p>
    ) : (
      <p className="text-body text-ink-subtle">{t('board.card.noDescription')}</p>
    );
  }

  if (!open) {
    return (
      <div className="flex items-start gap-2">
        <div className="-mx-2 min-w-0 flex-1">
          <button
            ref={buttonRef}
            type="button"
            data-testid="card-description"
            onClick={() => {
              settled.current = false;
              setDraft(value ?? '');
              setEditing(true);
            }}
            className={cn(
              EDITABLE,
              'block w-full max-w-[70ch] whitespace-pre-wrap px-2 py-1 text-left text-body',
              value ? 'text-ink' : 'text-ink-subtle',
            )}
          >
            {value ?? t('board.card.addDescription')}
          </button>
        </div>
        <Saving show={saving} />
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <div className="-mx-2 min-w-0 flex-1">
        <Textarea
          ref={field}
          rows={3}
          maxLength={10_000}
          data-testid="card-description-input"
          data-editing
          aria-label={t('board.card.description')}
          placeholder={t('board.card.addDescription')}
          value={live === true ? (value ?? '') : draft}
          onChange={(event) => {
            if (live === true) onCommit(event.target.value === '' ? null : event.target.value);
            else setDraft(event.target.value);
          }}
          onBlur={() => {
            if (live !== true) finish(true, false);
          }}
          onKeyDown={(event) => {
            if (swallowEscape(event)) {
              if (live !== true) finish(false, true);
              return;
            }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && live !== true) {
              // The first Ctrl+Enter commits the field; the next one closes the panel.
              event.preventDefault();
              event.stopPropagation();
              finish(true, true);
            }
          }}
          className="block max-w-[70ch] resize-none overflow-hidden"
        />
      </div>
      <Saving show={saving} />
    </div>
  );
}

/** A trigger and its popover: they share the focus hand-back and the Escape. */
function PopoverField({
  label,
  icon,
  text,
  muted,
  editable,
  saving,
  testId,
  children,
}: {
  label: string;
  icon: ReactNode;
  text: string;
  muted: boolean;
  editable: boolean;
  saving: boolean;
  testId: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const textClass = muted ? 'text-ink-subtle' : 'text-ink';

  if (!editable) {
    return (
      <span
        className={cn(
          '-mx-2 inline-flex h-8 items-center gap-2 px-2 font-mono text-mono-sm',
          textClass,
        )}
      >
        {icon}
        {text}
      </span>
    );
  }

  return (
    <div className="-mx-2 flex items-center gap-2">
      <button
        ref={trigger}
        type="button"
        data-testid={testId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen(true)}
        className={cn(TRIGGER, textClass)}
      >
        {icon}
        {text}
      </button>
      <Saving show={saving} />
      <Popover
        open={open}
        onClose={() => {
          setOpen(false);
          restoreFocus(trigger.current);
        }}
        anchor={trigger}
        className="w-70 border-border-strong bg-surface p-1"
      >
        {open
          ? children(() => {
              setOpen(false);
              trigger.current?.focus();
            })
          : null}
      </Popover>
    </div>
  );
}

const ICON = 'size-3 shrink-0 text-ink-subtle';

export function DueField({
  value,
  editable,
  saving,
  onChange,
}: {
  value: string | null;
  editable: boolean;
  saving: boolean;
  onChange: (next: string | null) => void;
}) {
  const current = value === null ? null : new Date(value);
  return (
    <PopoverField
      label={t('board.card.due')}
      icon={<CalendarDays aria-hidden className={ICON} strokeWidth={1.5} />}
      text={value === null ? t('board.card.noDue') : formatDate(value)}
      muted={value === null}
      editable={editable}
      saving={saving}
      testId="card-due"
    >
      {(close) => (
        <div className="p-2">
          <Calendar
            value={current}
            labels={{
              previous: t('board.card.previousMonth'),
              next: t('board.card.nextMonth'),
              clear: t('board.card.clearDue'),
              grid: t('board.card.due'),
            }}
            onSelect={(date) => {
              close();
              // Noon, not midnight: the day survives any timezone it is read in.
              const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
              if (current === null || dayKey(current) !== dayKey(noon))
                onChange(noon.toISOString());
            }}
            onClear={() => {
              close();
              onChange(null);
            }}
          />
        </div>
      )}
    </PopoverField>
  );
}

const NOBODY = '__nobody';

export function AssigneeField({
  assignee,
  label,
  members,
  editable,
  saving,
  onChange,
}: {
  assignee: { id: string; username: string; display_name: string | null } | null;
  /** A v1 display name: shown, not selectable. */
  label: string | null;
  members: Member[];
  editable: boolean;
  saving: boolean;
  onChange: (next: Member | null) => void;
}) {
  // A person is shown by their picture and their name; the handle only stands
  // in when no name was set. A free label is not a person, so it keeps the
  // generic glyph and never gets a face.
  const shown = assignee !== null ? personName(assignee) : (label ?? t('board.card.nobody'));
  return (
    <PopoverField
      label={t('board.card.assignee')}
      icon={
        assignee === null ? (
          <User aria-hidden className={ICON} strokeWidth={1.5} />
        ) : (
          <Avatar username={assignee.username} size={16} />
        )
      }
      text={shown}
      muted={assignee === null && label === null}
      editable={editable}
      saving={saving}
      testId="card-assignee"
    >
      {(close) => (
        <AssigneeList
          assignee={assignee}
          members={members}
          onPick={(member) => {
            close();
            if ((member?.user_id ?? null) !== (assignee?.id ?? null)) onChange(member);
          }}
        />
      )}
    </PopoverField>
  );
}

function AssigneeList({
  assignee,
  members,
  onPick,
}: {
  assignee: { id: string; username: string; display_name: string | null } | null;
  members: Member[];
  onPick: (member: Member | null) => void;
}) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const needle = query.trim().toLowerCase().replace(/^@/, '');

  const tick = (on: boolean): ReactNode => (
    <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden>
      {on ? <Check className="size-4" strokeWidth={1.5} /> : null}
    </span>
  );

  const options: ListboxOption[] = [];
  if (needle === '') {
    options.push({
      id: NOBODY,
      selected: assignee === null,
      content: <span className="text-ink-muted">{t('board.card.nobody')}</span>,
      trailing: tick(assignee === null),
    });
  }
  // The search matches the name as well as the handle: a reader looks for the
  // person they know, and that is the display name.
  const haystack = (member: Member): string =>
    `${member.display_name ?? ''} ${member.username}`.toLowerCase();
  for (const member of members.filter((entry) => haystack(entry).includes(needle))) {
    options.push({
      id: member.user_id,
      selected: member.user_id === assignee?.id,
      content: (
        <span className="flex min-w-0 items-center gap-2">
          <Avatar username={member.username} size={16} />
          <span className="truncate text-body-sm">{personName(member)}</span>
        </span>
      ),
      trailing: tick(member.user_id === assignee?.id),
    });
  }

  // The popover is shown in a layout effect of its own: focus follows in this one.
  useEffect(() => {
    search.current?.focus();
  }, []);

  return (
    <Listbox
      options={options}
      query={query}
      onQueryChange={setQuery}
      searchLabel={t('board.card.searchMembers')}
      listLabel={t('board.card.assignee')}
      notice={options.length === 0 ? t('board.card.noMember') : undefined}
      inputRef={search}
      preferredId={assignee?.id ?? NOBODY}
      onActivate={(id) =>
        onPick(id === NOBODY ? null : (members.find((entry) => entry.user_id === id) ?? null))
      }
    />
  );
}
