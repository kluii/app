// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tags of a card, in place (docs/features/board-interaction.md §2).
 *
 * The row is the card's chips, each with a cross that removes it at once, and a
 * `+ Tag` chip that opens one popover: search the board's tags, click to toggle
 * (it stays open, people add two), or type a name the board does not have and
 * press Enter to create it. A tag belongs to the board, so a new one is born
 * with a preset colour chosen among the least used; recolouring is a quiet
 * second view of the same popover, reached from a row, never a control on the
 * panel itself.
 */
import { Check, ChevronLeft, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { Tag } from '../../api/types';
import { t } from '../../i18n';
import { MAX_CARD_TAGS, type BoardTag } from '../../lib/board-tags';
import { cn } from '../../lib/cn';
import { restoreFocus } from '../../lib/focus';
import { normalizeTag, palette, pickPresetColour } from '../../lib/tag-palette';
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
  onRecolour,
}: {
  tags: Tag[];
  vocabulary: BoardTag[];
  editable: boolean;
  onChange: (next: Tag[]) => void;
  onRecolour: (name: string, color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [colouring, setColouring] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const swatchRef = useRef<HTMLDivElement>(null);

  const full = tags.length >= MAX_CARD_TAGS;
  const carried = new Set(tags.map((tag) => tag.name));

  // Land in the search field when the popover opens, and on the way back from
  // the colour view; land on the tag's current hue when that view opens.
  useEffect(() => {
    if (!open) return;
    if (colouring === null) searchRef.current?.focus();
    else swatchRef.current?.querySelector<HTMLElement>('[aria-pressed="true"], button')?.focus();
  }, [open, colouring]);

  const close = (): void => {
    setOpen(false);
    setColouring(null);
    triggerRef.current?.focus();
  };

  const dismissed = (): void => {
    setOpen(false);
    setColouring(null);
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
    add({ name, color: vocabulary.find((entry) => entry.name === name)?.color ?? null });
  };

  const created = normalizeTag(query);
  const canCreate =
    created !== null && !vocabulary.some((entry) => entry.name === created) && !full;

  const create = (): void => {
    if (created === null || !canCreate) return;
    add({ name: created, color: pickPresetColour(vocabulary.map((entry) => entry.color)) });
    setQuery('');
  };

  const needle = query.trim().toLowerCase();
  const shown = vocabulary.filter((entry) => entry.name.includes(needle));
  const options: ListboxOption[] = shown.map((entry) => ({
    id: `tag:${entry.name}`,
    selected: carried.has(entry.name),
    content: <TagChip tag={{ name: entry.name, color: entry.color }} />,
    trailing: (
      <>
        <span className="min-w-4 text-right font-mono text-mono-sm tabular-nums text-ink-subtle">
          {entry.count}
        </span>
        <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden>
          {carried.has(entry.name) ? <Check className="size-4" strokeWidth={1.5} /> : null}
        </span>
      </>
    ),
    aside: (
      <button
        type="button"
        tabIndex={-1}
        data-compact
        data-testid={`tag-recolour-${entry.name}`}
        aria-label={t('board.tags.recolour', { name: entry.name })}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setColouring(entry.name)}
        className="tag-reveal flex size-8 shrink-0 items-center justify-center rounded-full opacity-0 transition-opacity duration-(--dur-fast) ease-(--ease) group-data-[active=true]:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
      >
        <span
          aria-hidden
          className={cn(
            'tag-swatch inline-flex size-4 items-center justify-center rounded-full',
            entry.color === null && 'border-border-strong bg-surface-2',
          )}
          style={entry.color === null ? undefined : ({ '--tag': entry.color } as CSSProperties)}
        />
      </button>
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
      ? t('board.tags.none')
      : options.length === 0
        ? t('board.tags.noMatch')
        : undefined;

  const onKeyDownActive = (
    event: KeyboardEvent<HTMLInputElement>,
    active: string | null,
  ): boolean => {
    if (
      event.key === 'ArrowRight' &&
      active?.startsWith('tag:') === true &&
      event.currentTarget.selectionStart === event.currentTarget.value.length
    ) {
      event.preventDefault();
      setColouring(active.slice('tag:'.length));
      return true;
    }
    return false;
  };

  const colouringTag =
    colouring === null ? null : vocabulary.find((entry) => entry.name === colouring);

  if (!editable && tags.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1" data-testid="card-tags">
      <ul aria-label={t('board.tags.title')} className="contents">
        {tags.map((tag) => (
          <li
            key={tag.name}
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
                setColouring(null);
                setOpen(true);
              }}
              className="inline-flex h-5 items-center rounded-full border border-dashed border-border-strong px-2 font-mono text-mono-sm text-ink-subtle transition-colors duration-(--dur-fast) ease-(--ease) hover:border-ink-muted hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:border-border-strong aria-disabled:hover:text-ink-subtle"
            >
              {t('board.tags.addChip')}
            </button>
          </Tooltip>
          <Popover
            open={open}
            onClose={dismissed}
            anchor={triggerRef}
            className="popover-rise w-70 border-border-strong bg-surface p-1"
          >
            {colouring === null || colouringTag === undefined || colouringTag === null ? (
              <Listbox
                options={options}
                query={query}
                onQueryChange={setQuery}
                onActivate={(id) => (id === CREATE ? create() : toggle(id.slice('tag:'.length)))}
                searchLabel={t('board.tags.search')}
                listLabel={t('board.tags.title')}
                notice={notice}
                multiple
                preferredId={canCreate ? CREATE : null}
                inputRef={searchRef}
                onKeyDownActive={onKeyDownActive}
              />
            ) : (
              <div
                className="flex flex-col gap-2"
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return;
                  // The platform would close the whole popover; the colour view
                  // is one step in, so Escape steps back out instead.
                  event.preventDefault();
                  event.stopPropagation();
                  setColouring(null);
                }}
              >
                <button
                  type="button"
                  data-compact
                  aria-label={t('board.tags.back')}
                  onClick={() => setColouring(null)}
                  className="flex h-8 items-center gap-2 rounded-sm px-2 text-ink-muted transition-colors duration-(--dur-fast) ease-(--ease) hover:bg-surface-2 hover:text-ink"
                >
                  <ChevronLeft aria-hidden className="size-4" strokeWidth={1.5} />
                  <TagChip tag={{ name: colouringTag.name, color: colouringTag.color }} />
                </button>
                <div
                  ref={swatchRef}
                  role="group"
                  aria-label={t('board.tags.color')}
                  className="grid grid-cols-6 gap-2 px-2 pb-2"
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    const buttons = [...event.currentTarget.querySelectorAll('button')];
                    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                    const next = buttons[index + (event.key === 'ArrowRight' ? 1 : -1)];
                    if (next) {
                      event.preventDefault();
                      next.focus();
                    }
                  }}
                >
                  {palette().map((swatch) => (
                    <button
                      key={swatch.hue}
                      type="button"
                      data-compact
                      data-testid={`tag-hue-${swatch.hue}`}
                      aria-label={t(`board.tags.hue.${swatch.hue}`)}
                      aria-pressed={
                        colouringTag.color?.toLowerCase() === swatch.color.toLowerCase()
                      }
                      onClick={() => {
                        onRecolour(colouringTag.name, swatch.color);
                        setColouring(null);
                      }}
                      className="tag-swatch inline-flex size-6 items-center justify-center rounded-full aria-pressed:border-ink"
                      style={{ '--tag': swatch.color } as CSSProperties}
                    />
                  ))}
                </div>
              </div>
            )}
          </Popover>
        </>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
