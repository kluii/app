// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tags of a card, in place (docs/features/board-interaction.md §2).
 *
 * The row is the card's chips, each with a cross that removes it at once, and a
 * `+ Tag` chip that opens one popover: search the board's tags, click to toggle
 * (it stays open, people add two), or type a name the board does not have and
 * press Enter to create it. A tag belongs to the board, so creating one asks the
 * server — which gives it a colour — and the row shows the answer. Colour is
 * edited in the board's Tags panel, never here.
 */
import { Check, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Tag } from '../../api/types';
import { t } from '../../i18n';
import { MAX_CARD_TAGS, type BoardTag } from '../../lib/board-tags';
import { restoreFocus } from '../../lib/focus';
import { normalizeTag } from '../../lib/tag-palette';
import { Listbox, type ListboxOption } from '../ui/listbox';
import { Popover } from '../ui/popover';
import { Tooltip } from '../ui/tooltip';
import { TagChip } from './tag-chip';

const CREATE = '__create';

export function TagPicker({
  tags,
  vocabulary,
  editable,
  onChange,
  onCreate,
}: {
  tags: Tag[];
  vocabulary: BoardTag[];
  editable: boolean;
  onChange: (next: Tag[]) => void;
  /** Creates the tag on the board and answers the row it made, colour included. */
  onCreate: (name: string) => Promise<Tag | null>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [pending, setPending] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const full = tags.length >= MAX_CARD_TAGS;
  const carried = new Set(tags.map((tag) => tag.name));

  // Land in the search field when the popover opens.
  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  const close = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const dismissed = (): void => {
    setOpen(false);
    restoreFocus(triggerRef.current);
  };

  const add = (tag: Tag): void => {
    const next = [...tags, tag];
    onChange(next);
    setAnnouncement(t('board.tags.added', { name: tag.name }));
    if (next.length >= MAX_CARD_TAGS) close();
  };

  const remove = (name: string): void => {
    onChange(tags.filter((tag) => tag.name !== name));
    setAnnouncement(t('board.tags.removed', { name }));
  };

  const toggle = (name: string): void => {
    if (carried.has(name)) {
      remove(name);
      return;
    }
    if (full) return;
    const row = vocabulary.find((entry) => entry.name === name);
    add({ id: row?.id ?? name, name, color: row?.color ?? null });
  };

  const created = normalizeTag(query);
  const canCreate =
    created !== null && !vocabulary.some((entry) => entry.name === created) && !full;

  const create = async (): Promise<void> => {
    if (created === null || !canCreate || pending) return;
    setPending(true);
    try {
      const tag = await onCreate(created);
      if (tag !== null) add(tag);
      setQuery('');
    } finally {
      setPending(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const shown = vocabulary.filter((entry) => entry.name.includes(needle));
  const options: ListboxOption[] = shown.map((entry) => ({
    id: `tag:${entry.name}`,
    selected: carried.has(entry.name),
    content: <TagChip tag={{ id: entry.id, name: entry.name, color: entry.color }} />,
    trailing: (
      <>
        <span className="min-w-4 text-right font-mono text-mono-sm tabular-nums text-ink-subtle">
          {entry.card_count}
        </span>
        <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden>
          {carried.has(entry.name) ? <Check className="size-4" strokeWidth={1.5} /> : null}
        </span>
      </>
    ),
  }));
  if (canCreate && created !== null) {
    options.push({
      id: CREATE,
      separatorBefore: options.length > 0,
      content: (
        <>
          <Plus aria-hidden className="size-4 shrink-0 text-ink-muted" strokeWidth={1.5} />
          <span className="truncate">{t('board.tags.create', { name: created })}</span>
        </>
      ),
    });
  }

  const notice =
    vocabulary.length === 0
      ? t('board.tags.empty')
      : options.length === 0
        ? t('board.tags.noMatch')
        : undefined;

  const onKeyDownActive = (
    event: KeyboardEvent<HTMLInputElement>,
    active: string | null,
  ): boolean => {
    if (event.key === 'Enter' && active === CREATE) {
      event.preventDefault();
      void create();
      return true;
    }
    return false;
  };

  if (!editable && tags.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1" data-testid="card-tags">
      <ul aria-label={t('board.tags.title')} className="contents">
        {tags.map((tag) => (
          <li
            key={tag.id}
            className="group/chip relative inline-flex"
            data-testid={`card-tag-${tag.name}`}
          >
            <TagChip tag={tag} className={editable ? 'pr-5' : undefined} />
            {editable ? (
              <button
                type="button"
                data-compact
                data-testid={`tag-remove-${tag.name}`}
                aria-label={t('board.tags.removeNamed', { name: tag.name })}
                onClick={() => remove(tag.name)}
                className="tag-reveal absolute right-0.5 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted opacity-0 transition-opacity duration-(--dur-fast) ease-(--ease) hover:text-ink focus-visible:opacity-100 group-hover/chip:opacity-100"
              >
                <X aria-hidden className="size-3" strokeWidth={1.5} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      {editable ? (
        <>
          <Tooltip label={t('board.tags.max')} disabled={!full}>
            <button
              ref={triggerRef}
              type="button"
              data-testid="tag-picker-open"
              aria-haspopup="listbox"
              aria-expanded={open}
              aria-disabled={full}
              onClick={() => {
                if (full) return;
                setQuery('');
                setOpen(true);
              }}
              className="inline-flex h-5 items-center rounded-key border border-dashed border-border-strong px-2 font-mono text-mono-sm text-ink-subtle transition-colors duration-(--dur-fast) ease-(--ease) hover:border-ink-muted hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:border-border-strong aria-disabled:hover:text-ink-subtle"
            >
              {t('board.tags.addChip')}
            </button>
          </Tooltip>
          <Popover
            open={open}
            onClose={dismissed}
            anchor={triggerRef}
            className="w-70 border-border-strong bg-surface p-1"
          >
            <Listbox
              options={options}
              query={query}
              onQueryChange={setQuery}
              onActivate={(id) => {
                if (id === CREATE) void create();
                else toggle(id.slice('tag:'.length));
              }}
              searchLabel={t('board.tags.search')}
              listLabel={t('board.tags.title')}
              notice={notice}
              multiple
              preferredId={canCreate ? CREATE : null}
              inputRef={searchRef}
              onKeyDownActive={onKeyDownActive}
            />
          </Popover>
        </>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
