// SPDX-License-Identifier: AGPL-3.0-only
import { Bot, Plus, SquareKanban, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../../i18n';
import { cn } from '../../lib/cn';
import { useTheme } from '../../lib/theme';
import type { Tag } from '../../api/types';
import blackLogo from '../../assets/klui-logo-black.png';
import whiteLogo from '../../assets/klui-logo-white.png';
import { TagChip } from '../board/tag-chip';

export type AuthVariant = 'signin' | 'signup' | 'reset';

/**
 * The left pane of the auth card: the plate, warm in dark and ink in light, the
 * one signature surface of the page (DESIGN.md §7). It carries the wordmark,
 * the mood in one serif line, and then either the three steps of a new account
 * (sign up) or a 16:10 crop of the board itself (sign in, reset) — the same
 * crop the landing's hero prints, not a second illustration drawn for the form.
 *
 * It is hidden below 1024 px, where the card is one column and the wordmark
 * moves into the form pane: a page phone readers scroll through should not open
 * on a poster they cannot act on.
 */
export function AuthAside({ variant }: { variant: AuthVariant }) {
  // The plate inverts in the light theme, so the wordmark printed on it
  // inverts with it: black on parchment in dark, white on ink in light.
  const { theme } = useTheme();
  // Three literal keys per variant rather than a template: `web/test/i18n.test.ts`
  // reads every quoted t() call site, and a key assembled at runtime is one it
  // cannot see — a missing translation would ship as the key itself.
  const copy = {
    signin: {
      eyebrow: t('auth.aside.eyebrow.signin'),
      title: t('auth.aside.title.signin'),
      lead: t('auth.aside.lead.signin'),
    },
    signup: {
      eyebrow: t('auth.aside.eyebrow.signup'),
      title: t('auth.aside.title.signup'),
      lead: t('auth.aside.lead.signup'),
    },
    reset: {
      eyebrow: t('auth.aside.eyebrow.reset'),
      title: t('auth.aside.title.reset'),
      lead: t('auth.aside.lead.reset'),
    },
  }[variant];
  return (
    <div className="flex h-full w-full flex-col justify-center gap-10">
      <div className="flex flex-col gap-8">
        {/* `self-start` keeps the wordmark at its own 808:490 ratio: as a
            stretched flex child it would fill the pane's width. */}
        <img
          src={theme === 'dark' ? blackLogo : whiteLogo}
          alt={t('common.app.name')}
          className="h-6 w-auto self-start"
        />
        <div className="flex flex-col gap-3">
          <span className="font-mono text-mono-xs uppercase tracking-label text-plate-muted">
            {copy.eyebrow}
          </span>
          <h2 className="max-w-[22ch] font-display text-h1 text-balance">{copy.title}</h2>
          <p className="max-w-[36ch] text-body-sm text-plate-muted">{copy.lead}</p>
        </div>
      </div>

      {variant === 'signup' ? <Steps /> : <BoardMock />}
    </div>
  );
}

/**
 * Three rows, the shape the new-board dialog already uses for its templates:
 * an icon in a bordered square, a name, a sentence. The first step is the one
 * this page performs, so it is printed on the plate inverted and the two that
 * follow sit back — a checklist that states where the reader is, not a tour.
 */
function Steps() {
  const steps = [
    {
      icon: <UserPlus size={16} strokeWidth={1.5} aria-hidden="true" />,
      name: t('auth.steps.account'),
      hint: t('auth.steps.accountHint'),
    },
    {
      icon: <SquareKanban size={16} strokeWidth={1.5} aria-hidden="true" />,
      name: t('auth.steps.board'),
      hint: t('auth.steps.boardHint'),
    },
    {
      icon: <Bot size={16} strokeWidth={1.5} aria-hidden="true" />,
      name: t('auth.steps.agents'),
      hint: t('auth.steps.agentsHint'),
    },
  ];
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((step, index) => {
        const current = index === 0;
        return (
          <li
            key={step.name}
            data-current={current ? 'true' : 'false'}
            className={cn(
              'flex items-start gap-3 rounded-sm border p-3',
              current
                ? 'border-transparent bg-plate-ink text-plate'
                : 'border-plate-rule text-plate-ink',
            )}
          >
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-key border',
                current ? 'border-transparent bg-plate text-plate-ink' : 'border-plate-rule',
              )}
            >
              {step.icon}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-body-sm font-medium">{step.name}</span>
              <span className={cn('text-body-sm', current ? 'opacity-75' : 'text-plate-muted')}>
                {step.hint}
              </span>
            </span>
            <span
              aria-hidden="true"
              className={cn(
                'ml-auto font-mono text-mono-xs tabular-nums',
                current ? 'opacity-75' : 'text-plate-muted',
              )}
            >
              {String(index + 1).padStart(2, '0')}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A 16:10 crop of the board, not a frame stretched to fill the pane: the mock
 * inside is anchored at the top left and clipped by the frame's edges, like a
 * board wider than the mat. Decorative — `aria-hidden`, nothing focusable in it
 * — and the caption under it carries its meaning for screen readers.
 */
function BoardMock() {
  return (
    <figure className="flex flex-col gap-3">
      <div
        aria-hidden="true"
        className="aspect-[16/10] w-full overflow-hidden rounded-key border border-plate-rule bg-canvas"
      >
        <div className="relative h-full">
          <div className="absolute left-4 top-4 flex items-start gap-3">
            <MockColumn title={t('auth.preview.column.todo')}>
              <MockCard title={t('auth.preview.card.copy')} />
              <MockCard title={t('auth.preview.card.legal')} />
            </MockColumn>
            <MockColumn title={t('auth.preview.column.doing')}>
              <MockCard
                title={t('auth.preview.card.photos')}
                tags={[
                  {
                    id: 'tag_preview_photo',
                    name: t('auth.preview.tag.photo'),
                    color: 'var(--tag-sky)',
                  },
                  { id: 'tag_preview_copy', name: t('auth.preview.tag.copy'), color: null },
                ]}
              />
              <MockCard title={t('auth.preview.card.import')} />
            </MockColumn>
            {/* A third column, clipped by the frame: the crop is the point. A
                board that ends exactly at the mat's edge reads as a diagram;
                one that runs past it reads as a screenshot of a wider board. */}
            <MockColumn title={t('auth.preview.column.done')}>
              <MockCard title={t('auth.preview.card.ship')} />
            </MockColumn>
          </div>
        </div>
      </div>
      <figcaption className="font-mono text-mono-xs text-plate-muted">
        {t('auth.preview.caption')}
      </figcaption>
    </figure>
  );
}

/**
 * A board at 152 px a column, not the app's 288: the pane is narrower than the
 * board is wide, and one full column plus a 20 px sliver of the next reads as a
 * rendering fault rather than as a crop. Two columns at this scale fit the
 * frame with their footers intact, which is what makes the mock legible as a
 * board and not as a picture of boxes.
 */
function MockColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    // Plain divs, not landmarks: the mock is aria-hidden, and a named <section>
    // would surface as a region to axe anyway.
    <div className="flex w-[152px] shrink-0 flex-col gap-1.5 rounded-sm border border-border bg-column p-1.5">
      <div className="flex h-7 items-center justify-between gap-1 px-1">
        <h3 className="truncate text-mono-sm font-medium text-ink">{title}</h3>
        <span className="font-mono text-mono-xs tabular-nums text-ink-subtle">2</span>
      </div>
      <ul className="flex flex-col gap-1.5">{children}</ul>
      {/* The real column footer (board-view.tsx): a Plus and Add card — but a
          plain div, because the plate is aria-hidden and holds nothing
          focusable. */}
      <div className="flex h-7 w-full items-center gap-1 px-1 text-mono-xs text-ink-subtle">
        <Plus size={12} strokeWidth={1.5} aria-hidden="true" />
        {t('board.card.add')}
      </div>
    </div>
  );
}

function MockCard({ title, tags }: { title: string; tags?: Tag[] }) {
  return (
    <li className="flex w-full flex-col gap-1.5 rounded-key border border-border bg-card p-2">
      <span className="line-clamp-3 text-mono-xs font-medium text-ink">{title}</span>
      {tags && tags.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <TagChip key={tag.id} tag={tag} />
          ))}
        </span>
      ) : null}
    </li>
  );
}
