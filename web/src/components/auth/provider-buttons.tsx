// SPDX-License-Identifier: AGPL-3.0-only
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { t } from '../../i18n';
import { queryKeys } from '../../lib/query-client';
import { markFor } from './provider-mark';

/**
 * The instance's OIDC providers, offered above the password form with the
 * "or" that separates them from it — the order a reader who came for SSO
 * expects, and the one the reference screens use. An instance with no provider
 * configured renders nothing at all, rule included: an empty `or` would be a
 * promise of a second way in.
 *
 * The list is the same one the admin enables in Settings; each button starts
 * the real authorize flow, so no provider is advertised without a route behind
 * it.
 */
export function AuthProviders() {
  const providers = useQuery({
    queryKey: queryKeys.oidcProviders,
    queryFn: api.oidcProviders,
    retry: false,
    staleTime: 60_000,
  });

  const items = providers.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <div className="mt-6 flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {items.map((provider) => (
          <a
            key={provider.slug}
            href={`/api/v1/auth/oidc/${encodeURIComponent(provider.slug)}/start`}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-sm border border-border bg-surface-2 px-3 text-label font-medium text-ink transition-colors duration-[var(--dur-fast)] hover:bg-surface-muted"
          >
            <span className="text-ink-muted">{markFor(provider.slug, provider.name)}</span>
            {t('oidc.login.continueWith', { provider: provider.name })}
          </a>
        ))}
      </div>
      {/* Decorative: "or" is a separator drawn for the eye, and a screen reader
          already hears the two paths as two groups. */}
      <div aria-hidden="true" className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="font-mono text-mono-xs uppercase tracking-label text-ink-subtle">
          {t('auth.form.or')}
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
