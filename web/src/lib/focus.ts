// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Hands focus back to the control that opened a popover, but only when nothing
 * else has claimed it. A light dismiss by clicking another field must not yank
 * the caret back to the trigger the reader just left.
 */
export function restoreFocus(target: HTMLElement | null): void {
  if (target === null || !target.isConnected) return;
  const active = document.activeElement;
  if (active === null || active === document.body || active.closest('[popover]') !== null) {
    target.focus();
  }
}
