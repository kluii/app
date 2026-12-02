// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's picture, everywhere a person is named.
 *
 * It is the same identity the account menu shows — a deterministic identicon
 * seeded by the username — so the face beside a card and the face in the
 * header are the same person. Grey on purpose (saturation 0): the app spends
 * its hues on tags and on the plate, never on identity.
 */
import { minidenticon } from '../../lib/identicon';
import { cn } from '../../lib/cn';

export function Avatar({
  username,
  size = 16,
  className,
}: {
  username: string;
  /** The box in px: 14 on a card, 16 in the panel, 20 in a member list. */
  size?: 14 | 16 | 20;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid="avatar"
      style={{ width: size, height: size }}
      className={cn(
        'inline-flex shrink-0 overflow-hidden rounded-full border border-border-strong bg-surface-2',
        className,
      )}
    >
      <span
        className="block h-full w-full"
        dangerouslySetInnerHTML={{ __html: minidenticon(username, 0, 50) }}
      />
    </span>
  );
}

/**
 * What a person is called on a card: their name, and the handle only when they
 * have not set one. A free label an anonymous author typed is not a person and
 * never carries an avatar.
 */
export function personName(
  person: { username: string; display_name: string | null } | null,
): string {
  if (person === null) return '';
  return person.display_name ?? `@${person.username}`;
}
