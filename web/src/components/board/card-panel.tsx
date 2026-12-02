// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The card panel: one dialog that reads a card, edits it in place, and creates a
 * new one (docs/features/board-interaction.md §2). The blocks and their order are
 * the same in every mode — tags, description, due date and assignee, meta — so
 * nothing moves when a reader becomes an editor. Only the footer and the labels
 * change: reading closes, creating creates.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../../api/client';
import type { BoardState, Card, Column, Member, Tag } from '../../api/types';
import { t } from '../../i18n';
import { errorMessage } from '../../lib/api-error';
import type { BoardTag } from '../../lib/board-tags';
import { formatDate } from '../../lib/format';
import { nextTagColor } from '../../lib/tag-palette';
import { queryKeys } from '../../lib/query-client';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Dialog } from '../ui/dialog';
import { AssigneeField, DescriptionField, DueField, TitleField } from './card-fields';
import { TagPicker } from './tag-picker';
import { useCardPatch, type SaveField } from './use-card-patch';
import { useToggleDone } from './use-toggle-done';

type PanelProps = {
  boardId: string;
  boardState: BoardState;
  onClose: () => void;
} & ({ mode: 'read'; card: Card } | { mode: 'create'; column: Column });

export function CardPanel(props: PanelProps) {
  return props.mode === 'read' ? (
    <ReadPanel
      boardId={props.boardId}
      boardState={props.boardState}
      card={props.card}
      onClose={props.onClose}
    />
  ) : (
    <CreatePanel
      boardId={props.boardId}
      boardState={props.boardState}
      column={props.column}
      onClose={props.onClose}
    />
  );
}

/** The board state a panel needs, or nothing while the first fetch is in flight. */
export function cardFromState(state: BoardState | undefined, cardId: string): Card | null {
  return state?.cards.find((card) => card.id === cardId) ?? null;
}

/**
 * The board's vocabulary, from `GET /boards/:id/tags`: one row per tag, colour
 * included. The panel never derives it from the cards it can see — a tag that no
 * card wears yet is still part of the board.
 */
function useVocabulary(boardId: string): BoardTag[] {
  const query = useQuery({
    queryKey: queryKeys.tags(boardId),
    queryFn: () => api.listTags(boardId),
    staleTime: 30_000,
  });
  return query.data?.items ?? [];
}

type Values = {
  description: string | null;
  tags: Tag[];
  due_at: string | null;
  assignee: { id: string; username: string; display_name: string | null } | null;
  assignee_label: string | null;
};

type Changes = {
  onDescription: (next: string | null) => void;
  onTags: (next: Tag[]) => void;
  onDue: (next: string | null) => void;
  onAssignee: (next: Member | null) => void;
  onCreateTag: (name: string) => Promise<Tag | null>;
};

/** Blocks 1 to 3, shared by every mode so they cannot drift apart. */
function PanelFields({
  values,
  changes,
  editable,
  live,
  slow,
  vocabulary,
  members,
}: {
  values: Values;
  changes: Changes;
  editable: boolean;
  live?: boolean;
  slow: ReadonlySet<SaveField>;
  vocabulary: BoardTag[];
  members: Member[];
}) {
  return (
    <>
      <TagPicker
        tags={values.tags}
        vocabulary={vocabulary}
        editable={editable}
        onChange={changes.onTags}
        onCreate={changes.onCreateTag}
      />
      <DescriptionField
        value={values.description}
        editable={editable}
        live={live}
        saving={slow.has('description')}
        onCommit={changes.onDescription}
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <DueField
          value={values.due_at}
          editable={editable}
          saving={slow.has('due')}
          onChange={changes.onDue}
        />
        <AssigneeField
          assignee={values.assignee}
          label={values.assignee_label}
          members={members}
          editable={editable}
          saving={slow.has('assignee')}
          onChange={changes.onAssignee}
        />
      </div>
    </>
  );
}

/** Ctrl or Cmd with Enter, unless it came from inside a popover's own list. */
function isChord(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    event.key === 'Enter' &&
    !(event.target instanceof Element && event.target.closest('[popover]'))
  );
}

function ReadPanel({
  boardId,
  boardState,
  card,
  onClose,
}: {
  boardId: string;
  boardState: BoardState;
  card: Card;
  onClose: () => void;
}) {
  const { caller } = boardState;
  const editable = caller.can_write;
  const patch = useCardPatch(boardId, card.id);
  const done = useToggleDone(boardId);
  const queryClient = useQueryClient();
  const vocabulary = useVocabulary(boardId);
  const createTag = async (name: string): Promise<Tag | null> => {
    const color = nextTagColor(vocabulary);
    const tag = await api.createTag(boardId, color === null ? { name } : { name, color });
    await queryClient.invalidateQueries({ queryKey: queryKeys.tags(boardId) });
    return tag;
  };
  const closeRef = useRef<HTMLButtonElement>(null);
  const doneId = useId();
  const canToggleDone = caller.can_write && (caller.actor_kind !== 'anon' || card.mine);

  // Escape reverts the field being edited; it only closes the panel from rest.
  const requestClose = (): void => {
    if (document.activeElement?.closest('[data-editing]')) return;
    onClose();
  };

  const changes: Changes = {
    onDescription: (next) =>
      patch.save({
        field: 'description',
        patch: { description: next },
        optimistic: { description: next },
      }),
    onTags: (next) =>
      patch.save({
        field: 'tags',
        patch: { tags: next.map((tag) => tag.name) },
        optimistic: { tags: next },
      }),
    onDue: (next) =>
      patch.save({ field: 'due', patch: { due_at: next }, optimistic: { due_at: next } }),
    onAssignee: (member) =>
      patch.save({
        field: 'assignee',
        patch: {
          assignee: member?.user_id ?? null,
          ...(card.assignee_label ? { assignee_label: null } : {}),
        },
        optimistic: {
          assignee:
            member === null
              ? null
              : {
                  id: member.user_id,
                  username: member.username,
                  display_name: member.display_name,
                },
          assignee_label: null,
        },
      }),
    onCreateTag: createTag,
  };

  return (
    <Dialog
      open
      onClose={requestClose}
      initialFocus={closeRef}
      title={card.title}
      wide
      onKeyDown={(event) => {
        if (!isChord(event)) return;
        event.preventDefault();
        onClose();
      }}
      titleContent={
        <TitleField
          value={card.title}
          editable={editable}
          done={card.done}
          saving={patch.slow.has('title')}
          onCommit={(next) =>
            patch.save({ field: 'title', patch: { title: next }, optimistic: { title: next } })
          }
        />
      }
      footer={
        <div className="flex w-full items-center justify-between gap-2 print:hidden">
          {canToggleDone ? (
            <Checkbox
              id={doneId}
              label={card.done ? t('board.card.reopen') : t('board.card.markDone')}
              checked={card.done}
              disabled={done.isPending}
              onChange={() => done.mutate({ cardId: card.id, done: !card.done })}
            />
          ) : (
            <span />
          )}
          <Button ref={closeRef} variant="secondary" onClick={onClose}>
            {t('common.action.close')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <PanelFields
          values={card}
          changes={changes}
          editable={editable}
          slow={patch.slow}
          vocabulary={vocabulary}
          members={boardState.members}
        />

        {patch.conflict ? (
          <div role="alert" className="flex flex-col gap-2 rounded-sm border border-danger p-3">
            <p className="text-body-sm text-danger">{t('board.card.conflict')}</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={patch.reload}>
                {t('board.card.reload')}
              </Button>
              <Button variant="danger" size="sm" onClick={patch.overwrite}>
                {t('board.card.overwrite')}
              </Button>
            </div>
          </div>
        ) : patch.error ? (
          <p role="alert" className="text-body-sm text-danger">
            {patch.error}
          </p>
        ) : null}
        {done.isError ? (
          <p role="alert" className="text-body-sm text-danger">
            {errorMessage(done.error)}
          </p>
        ) : null}

        <p className="font-mono text-mono-sm tabular-nums text-ink-subtle">
          {card.actor_label
            ? t('board.card.metaBy', { date: formatDate(card.created_at), label: card.actor_label })
            : t('board.card.meta', { date: formatDate(card.created_at) })}
        </p>
      </div>
    </Dialog>
  );
}

type Draft = Values & { title: string; member: Member | null };

function CreatePanel({
  boardId,
  boardState,
  column,
  onClose,
}: {
  boardId: string;
  boardState: BoardState;
  column: Column;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const vocabulary = useVocabulary(boardId);
  const createTag = async (name: string): Promise<Tag | null> => {
    const color = nextTagColor(vocabulary);
    const tag = await api.createTag(boardId, color === null ? { name } : { name, color });
    await queryClient.invalidateQueries({ queryKey: queryKeys.tags(boardId) });
    return tag;
  };
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState<Draft>({
    title: '',
    description: null,
    tags: [],
    due_at: null,
    assignee: null,
    assignee_label: null,
    member: null,
  });
  const set = (change: Partial<Draft>): void =>
    setDraft((previous) => ({ ...previous, ...change }));

  const create = useMutation({
    mutationFn: () =>
      api.createCard(boardId, {
        column: column.id,
        title: draft.title.trim(),
        ...(draft.description === null || draft.description.trim() === ''
          ? {}
          : { description: draft.description }),
        ...(draft.tags.length === 0 ? {} : { tags: draft.tags.map((tag) => tag.name) }),
        ...(draft.due_at === null ? {} : { due_at: draft.due_at }),
        ...(draft.member === null ? {} : { assignee: draft.member.user_id }),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.board(boardId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tags(boardId) }),
        queryClient.invalidateQueries({ queryKey: ['activity', boardId] }),
      ]);
      onClose();
    },
  });

  const submit = (): void => {
    if (draft.title.trim() === '' || create.isPending) return;
    create.mutate();
  };

  const changes: Changes = {
    onDescription: (next) => set({ description: next }),
    onTags: (next) => set({ tags: next }),
    onDue: (next) => set({ due_at: next }),
    onAssignee: (member) =>
      set({
        member,
        assignee:
          member === null
            ? null
            : {
                id: member.user_id,
                username: member.username,
                display_name: member.display_name,
              },
      }),
    onCreateTag: createTag,
  };

  return (
    <Dialog
      open
      onClose={onClose}
      initialFocus={titleRef}
      title={t('board.card.new')}
      wide
      onKeyDown={(event) => {
        if (!isChord(event)) return;
        event.preventDefault();
        submit();
      }}
      titleContent={
        <>
          <span className="sr-only">{t('board.card.new')}</span>
          <TitleField
            live
            editable
            value={draft.title}
            saving={false}
            inputRef={titleRef}
            onCommit={(next) => set({ title: next })}
            onSubmit={submit}
          />
        </>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.action.cancel')}
          </Button>
          <Button
            variant="primary"
            loading={create.isPending}
            disabled={draft.title.trim() === ''}
            onClick={submit}
          >
            {t('common.action.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <p className="-mt-2 font-mono text-mono-sm text-ink-subtle">
          {t('board.card.createIn', { column: column.name })}
        </p>
        <PanelFields
          live
          values={draft}
          changes={changes}
          editable
          slow={new Set()}
          vocabulary={vocabulary}
          members={boardState.members}
        />
        {create.isError ? (
          <p role="alert" className="text-body-sm text-danger">
            {errorMessage(create.error)}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
