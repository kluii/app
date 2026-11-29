// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving a card one field at a time (docs/features/board-interaction.md §2).
 *
 * Every committed field is its own partial `PATCH`. The board cache is painted
 * first and put back if the write fails; writes to one card go out in order, each
 * reading the card's `updated_at` at the moment it is sent, so two quick edits
 * never conflict with each other. A `409` is a real conflict: the field takes the
 * server's value back and the panel offers Reload or Overwrite, still open.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { BoardState, Card } from '../../api/types';
import { errorMessage } from '../../lib/api-error';
import { queryKeys } from '../../lib/query-client';

export type SaveField = 'title' | 'description' | 'tags' | 'due' | 'assignee';

export type SaveRequest = {
  field: SaveField;
  /** The wire body, without `expected_updated_at`. */
  patch: Record<string, unknown>;
  /** The same change as it reads on a `Card`, painted before the answer. */
  optimistic: Partial<Card>;
};

/** Nothing on screen under this; past it the field says it is saving. */
export const SAVING_DELAY_MS = 400;

export function useCardPatch(boardId: string, cardId: string) {
  const queryClient = useQueryClient();
  const key = queryKeys.board(boardId);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const timers = useRef(new Map<SaveField, number>());
  const [slow, setSlow] = useState<ReadonlySet<SaveField>>(new Set());
  const [conflict, setConflict] = useState<SaveRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer);
    },
    [],
  );

  const latest = (): Card | undefined =>
    queryClient.getQueryData<BoardState>(key)?.cards.find((card) => card.id === cardId);

  const paint = (change: (card: Card) => Card): void => {
    queryClient.setQueryData<BoardState>(key, (state) =>
      state === undefined
        ? state
        : {
            ...state,
            cards: state.cards.map((card) => (card.id === cardId ? change(card) : card)),
          },
    );
  };

  const begin = (field: SaveField): void => {
    timers.current.set(
      field,
      window.setTimeout(() => setSlow((previous) => new Set(previous).add(field)), SAVING_DELAY_MS),
    );
  };

  const end = (field: SaveField): void => {
    const timer = timers.current.get(field);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(field);
    setSlow((previous) => {
      const next = new Set(previous);
      next.delete(field);
      return next;
    });
  };

  const run = (request: SaveRequest, overwrite: boolean): void => {
    const before = latest();
    if (before === undefined) return;
    const keys = Object.keys(request.optimistic) as (keyof Card)[];
    const previous = Object.fromEntries(keys.map((name) => [name, before[name]])) as Partial<Card>;

    setError(null);
    setConflict(null);
    paint((card) => ({ ...card, ...request.optimistic }));
    begin(request.field);
    pending.current += 1;

    chain.current = chain.current.then(async () => {
      try {
        const current = latest();
        const saved = await api.updateCard(cardId, {
          ...request.patch,
          ...(overwrite || current === undefined
            ? {}
            : { expected_updated_at: current.updated_at }),
        });
        // Only what this write touched, and the new version: the server's whole
        // card would put back a field the reader has since changed.
        const confirmed = Object.fromEntries(
          keys.map((name) => [name, saved[name]]),
        ) as Partial<Card>;
        paint((card) => ({ ...card, ...confirmed, updated_at: saved.updated_at }));
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === 'conflict') {
          setConflict(request);
          await queryClient.invalidateQueries({ queryKey: key });
        } else {
          paint((card) => ({ ...card, ...previous }));
          setError(errorMessage(cause));
        }
      } finally {
        end(request.field);
        pending.current -= 1;
        if (pending.current === 0) {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: key }),
            queryClient.invalidateQueries({ queryKey: queryKeys.tagColors(boardId) }),
            queryClient.invalidateQueries({ queryKey: ['activity', boardId] }),
          ]);
        }
      }
    });
  };

  return {
    save: (request: SaveRequest): void => run(request, false),
    slow,
    conflict,
    error,
    /** Keep the server's value: it is already back in the cache. */
    reload: (): void => {
      setConflict(null);
      void queryClient.invalidateQueries({ queryKey: key });
    },
    /** Write the reader's value anyway, deliberately and without the version check. */
    overwrite: (): void => {
      if (conflict !== null) run(conflict, true);
    },
  };
}
