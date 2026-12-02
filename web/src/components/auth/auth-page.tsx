// SPDX-License-Identifier: AGPL-3.0-only
import { Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../../i18n';
import { cn } from '../../lib/cn';
import { useArrival } from '../../lib/entrance';
import { useTheme } from '../../lib/theme';
import whiteLogo from '../../assets/klui-logo-white.png';
import blackLogo from '../../assets/klui-logo-black.png';
import { Button } from '../ui/button';
import { AuthAside, type AuthVariant } from './auth-aside';

/**
 * Auth is one card, not a form floating in a void (DESIGN.md §7): a plate pane
 * and a form pane inside a single bordered surface, centred on the canvas, at
 * most `--width-auth` wide. From 1024 px the plate carries the wordmark, the
 * mood and the product; below it the card is one column, the plate is dropped
 * and the wordmark moves into the form pane, so a phone reader lands on the
 * fields rather than on a poster.
 *
 * The theme control is an icon, not the word `Dark`: it names what the button
 * does, not the state it leaves you in. It sits in the pane's top corner, out of
 * the reading order's way, and is the only chrome the page carries.
 */
export function AuthPage({
  children,
  variant = 'signin',
}: {
  children: ReactNode;
  variant?: AuthVariant;
}) {
  const { theme, toggle } = useTheme();
  const arrived = useArrival();
  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <div className="flex flex-1 items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        <div
          className={cn(
            'grid w-full max-w-auth grid-cols-1 overflow-hidden rounded-sm border border-border bg-surface',
            'lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]',
            arrived && 'enter',
          )}
        >
          <aside data-testid="auth-plate" className="hidden bg-plate p-10 text-plate-ink lg:flex">
            <AuthAside variant={variant} />
          </aside>

          <main
            id="main-content"
            tabIndex={-1}
            className="relative flex flex-col p-6 focus:outline-none sm:p-10 lg:justify-center"
          >
            <div className="mb-8 flex items-center justify-between lg:absolute lg:right-5 lg:top-4 lg:mb-0">
              <img
                src={theme === 'dark' ? whiteLogo : blackLogo}
                alt={t('common.app.name')}
                className="h-6 w-auto lg:hidden"
              />
              <Button variant="ghost" size="icon" onClick={toggle} aria-label={t('theme.toggle')}>
                {theme === 'dark' ? (
                  <Sun aria-hidden="true" size={16} strokeWidth={1.5} />
                ) : (
                  <Moon aria-hidden="true" size={16} strokeWidth={1.5} />
                )}
              </Button>
            </div>
            {/* One column of 400 px, centred in the pane: a form stretched to a
                550 px pane is a wall of inputs, and the dialog that inspired the
                card keeps its own margin for the same reason. */}
            <div className="mx-auto flex w-full max-w-100 flex-col">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}
