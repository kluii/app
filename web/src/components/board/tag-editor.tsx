// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tag editor of the card panel, rebuilt around the board's vocabulary
 * (docs/api.md §4): the picker lists the board's tags as toggleable chips —
 * selected is the filled `TagChip`, unselected is the outline — and a search
 * field filters them by name, so adding an existing tag is one click. A name
 * the board does not have yet is created inline with a colour and becomes a
 * board tag immediately.
 *
 * A colour is a board property now: there is no per-card override, no
 * "use on every card" action, and `TagDraft` carries no colour — the card
 * write passes names and the server resolves them against the board's rows.
 * Eight tags per card stays a card-level cap.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import { failureMessage } from '../../lib/api-error';
import type { Tag } from '../../api/types';
import { t } from '../../i18n';
import { normalizeTag } from '../../lib/tag-palette';
import { queryKeys } from '../../lib/query-client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { TagChip } from './tag-chip';
import { TagColorButton } from './tag-settings';

/** A tag on the card's draft: the board tag's name, nothing else. */
export type TagDraft = { name: string };

/** A card carries at most eight tags — a card-level cap, not a board one. */
export const MAX_TAGS = 8;

export function TagEditor({
  boardId,
  tags,
  boardTags,
  onChange,
  disabled,
}: {
  boardId: string;
  tags: TagDraft[];
  /** The board's vocabulary: every tag a card can pick from. */
  boardTags: Tag[];
  onChange: (tags: TagDraft[]) => void;
  disabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = new Set(tags.map((tag) => tag.name));
  const atCap = tags.length >= MAX_TAGS;
  const needle = query.trim().toLowerCase();
  const visible = boardTags.filter((tag) => tag.name.includes(needle));

  const toggle = (name: string): void => {
    if (selected.has(name)) {
      onChange(tags.filter((tag) => tag.name !== name));
    } else if (!atCap) {
      onChange([...tags, { name }]);
    }
  };

  const create = useMutation({
    mutationFn: (input: { name: string; color: string | null }) =>
      // No colour chosen means no `color` field: the server gives the tag one
      // of the presets, least-used first, rather than a neutral chip.
      api.createTag(boardId, input.color === null ? { name: input.name } : input),
    onSuccess: async (tag) => {
      setNewColor(null);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tags(boardId) });
      if (!selected.has(tag.name) && !atCap) onChange([...tags, { name: tag.name }]);
    },
    onError: (cause) => setError(failureMessage(cause)),
  });

  /** A name the board already has is only picked; a new one is created with the chosen colour. */
  const submitNew = (): void => {
    const name = normalizeTag(newName);
    setNewName('');
    if (name === null || atCap) return;
    if (selected.has(name)) return;
    if (boardTags.some((tag) => tag.name === name)) {
      onChange([...tags, { name }]);
      return;
    }
    create.mutate({ name, color: newColor });
  };

  const busy = disabled === true || create.isPending;

  return (
    <div className="flex flex-col gap-2" data-testid="tag-editor">
      <Input
        value={query}
        aria-label={t('board.tags.search')}
        placeholder={t('board.tags.search')}
        data-testid="tag-search"
        disabled={busy}
        onChange={(event) => setQuery(event.target.value)}
        className="font-mono text-mono-sm"
      />

      {visible.length > 0 ? (
        <ul className="flex flex-wrap items-center gap-1" data-testid="tag-picker">
          {visible.map((tag) => {
            const on = selected.has(tag.name);
            return (
              <li key={tag.id}>
                <button
                  type="button"
                  disabled={busy || (!on && atCap)}
                  aria-pressed={on}
                  data-testid={`tag-option-${tag.name}`}
                  onClick={() => toggle(tag.name)}
                  className="rounded-key"
                >
                  {on ? (
                    <TagChip tag={tag} />
                  ) : (
                    <span className="inline-flex h-5 items-center rounded-key border border-dashed border-border px-2 font-mono text-mono-sm text-ink-subtle transition-colors duration-[var(--dur-fast)] hover:border-border-strong hover:text-ink">
                      {tag.name}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {atCap ? (
        <p role="status" className="text-body-sm text-ink-subtle" data-testid="tag-cap">
          {t('board.tags.max')}
        </p>
      ) : null}

      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={newName}
            maxLength={24}
            placeholder={t('board.tags.addPlaceholder')}
            aria-label={t('board.tags.panel.create')}
            data-testid="tag-add-input"
            disabled={busy}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              // Enter must add the tag, not submit the modal's form.
              if (event.key === 'Enter') {
                event.preventDefault();
                submitNew();
              }
            }}
            className="w-40 font-mono text-mono-sm"
          />
          <TagColorButton
            color={newColor}
            onChange={setNewColor}
            disabled={busy}
            testId="tag-new"
            label={t('board.tags.color')}
          />
          <Button
            variant="secondary"
            size="sm"
            data-testid="tag-add-submit"
            disabled={busy || atCap || normalizeTag(newName) === null}
            onClick={submitNew}
          >
            {t('common.action.create')}
          </Button>
        </div>
        {normalizeTag(newName) === null ? null : (
          <p className="text-body-sm text-ink-subtle">{t('board.tags.newHint')}</p>
        )}
        {error ? (
          <p role="alert" className="text-body-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function tagsToDraft(tags: Tag[]): TagDraft[] {
  return tags.map((tag) => ({ name: tag.name }));
}

/** The API's tag input: names only, the server resolves them against the board's rows. */
export function draftToTags(drafts: TagDraft[]): string[] {
  return drafts.map((draft) => draft.name);
}
