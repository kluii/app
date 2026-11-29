// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tag panel of the board settings dialog (docs/api.md §4): the board's
 * vocabulary, one row per tag. Tags are board entities — one name, one colour,
 * every card references the row — so this is the only place a tag is renamed,
 * recoloured or deleted, and the preview is the real `TagChip` the cards use.
 *
 * Rename commits on Enter or blur and answers `tag_exists` as a field error;
 * delete asks once, inline, naming the card count; create is one row with the
 * colour control and the section's only primary button.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pipette, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { failureMessage } from '../../lib/api-error';
import type { BoardTag } from '../../api/types';
import { t } from '../../i18n';
import { nextTagColor, normalizeTag, presetPalette } from '../../lib/tag-palette';
import { queryKeys } from '../../lib/query-client';
import { Button } from '../ui/button';
import { EmptySlot } from '../ui/empty-slot';
import { Input } from '../ui/input';
import { TagChip } from './tag-chip';
import { Popover } from '../ui/popover';
import { cn } from '../../lib/cn';

/**
 * The colour control already shipped for tags: the five presets, the eyedropper
 * for any hex, and `None` for the neutral chip. Shared by the panel's rows, its
 * create row and the card editor's inline creation, so a colour is picked the
 * same way everywhere.
 */
export function TagColorControl({
  color,
  onChange,
  disabled,
  testId,
  label,
  compact = false,
}: {
  color: string | null;
  onChange: (color: string | null) => void;
  disabled?: boolean;
  /** Prefix of the control's data-testids: `tag-row-api` → `tag-row-api-swatch-sky`. */
  testId: string;
  label: string;
  /** Inside a popover: 24 px swatches, no outer border. */
  compact?: boolean;
}) {
  const colorInput = useRef<HTMLInputElement>(null);
  const presets = presetPalette();
  const size = compact ? 'h-6 w-6' : 'h-8 w-8';
  return (
    <div
      className="flex flex-wrap items-center gap-1"
      role="group"
      aria-label={label}
      data-testid={`${testId}-control`}
    >
      {presets.map((preset) => (
        <button
          key={preset.hue}
          type="button"
          disabled={disabled}
          aria-label={preset.hue}
          aria-pressed={color?.toLowerCase() === preset.color.toLowerCase()}
          data-testid={`${testId}-swatch-${preset.hue}`}
          className={cn(size, 'rounded-key border border-border')}
          style={{ backgroundColor: preset.color }}
          onClick={() => onChange(preset.color)}
        />
      ))}
      {/* The eyedropper opens the native picker; the hidden input carries the
          chosen hex back live. */}
      <button
        type="button"
        disabled={disabled}
        aria-label={t('board.tags.customColor')}
        data-testid={`${testId}-pipette`}
        className={cn(
          size,
          'flex items-center justify-center rounded-key border border-border text-ink-muted transition-colors duration-[var(--dur-fast)] hover:bg-surface hover:text-ink',
        )}
        onClick={() => colorInput.current?.click()}
      >
        <Pipette aria-hidden size={compact ? 14 : 16} strokeWidth={1.5} />
      </button>
      <input
        ref={colorInput}
        type="color"
        aria-label={t('board.tags.customColor')}
        data-testid={`${testId}-color-input`}
        className="sr-only"
        value={color ?? presets[0]?.color ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        disabled={disabled}
        aria-pressed={color === null}
        data-testid={`${testId}-none`}
        className="h-9 rounded-sm border border-border px-2 text-body-sm text-ink-muted transition-colors duration-[var(--dur-fast)] hover:bg-surface hover:text-ink"
        onClick={() => onChange(null)}
      >
        {t('board.tags.none')}
      </button>
    </div>
  );
}

/**
 * One colour control per row, not seven.
 *
 * The inline palette made every row two lines of saturated squares, which is a
 * settings dialog shouting the one thing it should whisper: colour belongs to
 * the chip. The trigger is the tag's own swatch; the palette lives behind it.
 */
export function TagColorButton({
  color,
  onChange,
  disabled,
  testId,
  label,
}: {
  color: string | null;
  onChange: (color: string | null) => void;
  disabled?: boolean;
  testId: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-expanded={open}
        data-testid={`${testId}-trigger`}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-sm border border-border transition-colors duration-[var(--dur-fast)] hover:border-border-strong',
          color === null && 'bg-surface',
        )}
        style={color === null ? undefined : { backgroundColor: color }}
        onClick={() => setOpen((value) => !value)}
      >
        {color === null ? (
          <span aria-hidden className="text-mono-sm text-ink-subtle">
            —
          </span>
        ) : null}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} align="end">
        <div className="flex flex-col gap-2 p-2" data-testid={`${testId}-panel`}>
          <TagColorControl
            color={color}
            onChange={(next) => {
              onChange(next);
              setOpen(false);
            }}
            testId={testId}
            label={label}
            compact
          />
        </div>
      </Popover>
    </>
  );
}

/** A tag write refreshes the vocabulary, the board (its cards render the chips) and the list. */
function useTagRefresh(boardId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.tags(boardId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.board(boardId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.boards }),
    ]);
  };
}

export function TagSettings({ boardId }: { boardId: string }) {
  const tags = useQuery({
    queryKey: queryKeys.tags(boardId),
    queryFn: () => api.listTags(boardId),
  });
  const refresh = useTagRefresh(boardId);
  const [newName, setNewName] = useState('');
  // `undefined` means "nobody chose", `null` means "the None swatch": the first
  // gets the board's least-used preset, the second creates the neutral chip.
  // Collapsing them into one state made the neutral chip unreachable here.
  const [newColor, setNewColor] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const items = tags.data?.items ?? [];

  /**
   * The colour a tag will get if nobody picks one. It is drawn ONCE per
   * vocabulary (memoised on `items`) and read by both the swatch and the
   * mutation: calling the random picker in both places made the preview flicker
   * per keystroke and the created tag a different colour from the previewed one.
   */
  const suggestion = useMemo(() => nextTagColor(items), [items]);

  const create = useMutation({
    // The colour arrives decided: `null` is the neutral chip, a hex is a choice
    // (the reader's, or the board's least-used preset shown in the swatch).
    mutationFn: (input: { name: string; color: string | null }) =>
      api.createTag(
        boardId,
        input.color === null ? { name: input.name } : { name: input.name, color: input.color },
      ),
    onSuccess: async () => {
      setNewName('');
      setNewColor(undefined);
      setError(null);
      await refresh();
    },
    onError: (cause) => setError(failureMessage(cause)),
  });

  const submit = (): void => {
    const name = normalizeTag(newName);
    if (name === null || create.isPending) return;
    create.mutate({ name, color: newColor === undefined ? suggestion : newColor });
  };

  return (
    <section
      className="flex flex-col gap-3 border-t border-border pt-4"
      aria-labelledby="tag-settings-title"
      data-testid="tag-settings"
    >
      <div className="flex flex-col gap-1">
        <h3 id="tag-settings-title" className="text-h3">
          {t('board.tags.panel.title')}
        </h3>
        <p className="text-body-sm text-ink-muted">{t('board.tags.panel.rule')}</p>
      </div>

      {tags.isPending ? (
        <p className="text-body-sm text-ink-subtle">{t('common.label.loading')}</p>
      ) : items.length === 0 ? (
        <EmptySlot
          title={t('board.tags.panel.emptyTitle')}
          body={t('board.tags.panel.emptyBody')}
        />
      ) : (
        <ul className="flex flex-col">
          {items.map((tag) => (
            <TagSettingsRow key={tag.id} boardId={boardId} tag={tag} />
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={newName}
            maxLength={24}
            placeholder={t('board.tags.addPlaceholder')}
            aria-label={t('board.tags.panel.create')}
            data-testid="tag-create-input"
            disabled={create.isPending}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
            className="w-40 font-mono text-mono-sm"
          />
          <TagColorButton
            // The trigger previews the colour the create will actually use, so
            // "no choice yet" shows the preset rather than an empty swatch — the
            // same value `submit` sends.
            color={newColor === undefined ? suggestion : newColor}
            onChange={setNewColor}
            disabled={create.isPending}
            testId="tag-create"
            label={t('board.tags.color')}
          />
          <Button
            variant="primary"
            size="sm"
            loading={create.isPending}
            disabled={normalizeTag(newName) === null}
            data-testid="tag-create-submit"
            onClick={submit}
          >
            {t('common.action.create')}
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-body-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** One board tag: the real chip, its card count, then rename, colour and delete. */
function TagSettingsRow({ boardId, tag }: { boardId: string; tag: BoardTag }) {
  const refresh = useTagRefresh(boardId);
  const [name, setName] = useState(tag.name);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // A rename that landed re-renders the row with the new name; the draft and
  // any stale error follow the server's answer, not the keystroke.
  useEffect(() => {
    setName(tag.name);
    setError(null);
    setConfirming(false);
  }, [tag.id, tag.name]);

  const rename = useMutation({
    mutationFn: (next: string) => api.updateTag(tag.id, { name: next }),
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: (cause) => {
      setName(tag.name);
      setError(
        cause instanceof ApiError && cause.code === 'tag_exists'
          ? t('board.tags.exists')
          : failureMessage(cause),
      );
    },
  });

  const recolor = useMutation({
    mutationFn: (color: string | null) => api.updateTag(tag.id, { color }),
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: (cause) => setError(failureMessage(cause)),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteTag(tag.id),
    onSuccess: async () => {
      setConfirming(false);
      await refresh();
    },
    onError: (cause) => {
      setConfirming(false);
      setError(failureMessage(cause));
    },
  });

  const busy = rename.isPending || recolor.isPending || remove.isPending;

  /** Enter or blur commits; an unchanged or empty draft just resets. */
  const commit = (): void => {
    const next = normalizeTag(name);
    if (next === null || next === tag.name) {
      setName(tag.name);
      return;
    }
    rename.mutate(next);
  };

  return (
    <li
      className="flex flex-col gap-2 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0"
      data-testid={`tag-row-${tag.name}`}
    >
      <div className="grid grid-cols-[minmax(0,7rem)_2.5rem_minmax(0,1fr)_2rem_2rem] items-center gap-2">
        <span className="min-w-0 overflow-hidden">
          <TagChip tag={tag} />
        </span>
        <span
          className="font-mono text-mono-sm tabular-nums text-ink-subtle"
          data-testid={`tag-count-${tag.name}`}
        >
          {tag.card_count}
        </span>
        <Input
          value={name}
          maxLength={24}
          aria-label={t('board.tags.panel.renameOf', { name: tag.name })}
          data-testid={`tag-rename-${tag.name}`}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            } else if (event.key === 'Escape') {
              setName(tag.name);
            }
          }}
          className="w-full font-mono text-mono-sm"
        />
        <TagColorButton
          color={tag.color}
          onChange={(color) => recolor.mutate(color)}
          disabled={busy}
          testId={`tag-row-${tag.name}`}
          label={t('board.tags.color')}
        />
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label={t('board.tags.panel.deleteOf', { name: tag.name })}
          data-testid={`tag-delete-${tag.name}`}
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          <Trash2 aria-hidden size={16} strokeWidth={1.5} />
        </Button>
      </div>
      {confirming ? (
        <div
          className="flex flex-wrap items-center gap-2"
          data-testid={`tag-delete-confirm-${tag.name}`}
        >
          <p className="text-body-sm text-ink-muted">
            {t('board.tags.panel.deleteConfirm', { name: tag.name, count: tag.card_count })}
          </p>
          <Button
            size="sm"
            variant="danger"
            loading={remove.isPending}
            data-testid={`tag-delete-yes-${tag.name}`}
            onClick={() => remove.mutate()}
          >
            {t('common.action.delete')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            {t('common.action.cancel')}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}
