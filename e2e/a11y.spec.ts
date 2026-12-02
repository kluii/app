// SPDX-License-Identifier: AGPL-3.0-only
/**
 * K2-15 — the accessibility close.
 *
 * Two exits: axe reports zero violations on every route, and a keyboard-only
 * journey reaches and operates every control on the board. The second is the
 * one that catches a real defect: axe cannot see a button that is unreachable
 * because an earlier element swallowed Tab.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { PASSWORD, openBoard, patch, uniqueUsername } from './support';

const ROUTES = ['/login', '/signup', '/reset'];

for (const theme of ['light', 'dark'] as const) {
  test(`axe is clean on the public routes in ${theme}`, async ({ page }) => {
    await page.addInitScript((value) => {
      window.localStorage.setItem('klui-theme', value);
    }, theme);
    for (const route of ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.map((violation) => violation.id),
        route,
      ).toEqual([]);
    }
  });
}

test('axe is clean on the signed-in routes', async ({ page, request }) => {
  const username = uniqueUsername('axe-routes');
  const { boardId, cards } = await openBoard(page, request, username, ['Alpha', 'Bravo']);
  await patch(request, `/api/v1/boards/${boardId}`, { visibility: 'public' });
  // A tag on a card, so the board settings dialog's tag panel renders a row,
  // not only its empty state.
  const card = cards[0];
  if (card) await patch(request, `/api/v1/cards/${card.id}`, { tags: ['axe'] });

  for (const route of [
    '/boards',
    `/boards/${boardId}`,
    '/settings',
    '/styleguide',
    `/${username}`,
    `/${username}/board-under-test`,
  ]) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main')).toBeVisible();
    // The board draws its h1 once its state arrives: waiting for the heading is
    // the same claim axe makes (`page-has-heading-one`), not a weaker one, and
    // it stops the scan from racing the first paint.
    await expect(page.locator('main h1').first()).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.map((violation) => violation.id),
      route,
    ).toEqual([]);
  }

  // The board settings dialog with its tag panel open is part of the same
  // surface: the panel's rows, rename fields, colour control and delete
  // confirmation are all reachable and labelled there.
  await page.goto('/boards', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.getByTestId(`board-edit-${boardId}`).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('tag-settings')).toBeVisible();
  await expect(dialog.getByTestId('tag-row-axe')).toBeVisible();
  // The dialog's 180 ms reveal fades the panel in; scanning mid-fade measures
  // the scrim through the text, so the scan waits for the frame to settle.
  await expect(dialog.locator('.dialog-body')).toHaveCSS('opacity', '1');
  const panelResults = await new AxeBuilder({ page }).analyze();
  expect(
    panelResults.violations.map((violation) => violation.id),
    'board settings dialog with the tag panel open',
  ).toEqual([]);
});

test('the first Tab stop is a skip link, and it moves focus into main', async ({
  page,
  request,
}) => {
  const { boardId } = await openBoard(page, request, uniqueUsername('skip'), ['Alpha']);

  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('body').press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await skip.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
});

test('a keyboard-only journey opens a card and edits the title in place', async ({
  page,
  request,
}) => {
  const { boardId } = await openBoard(page, request, uniqueUsername('keyboard'), ['Alpha']);

  await page.goto(`/boards/${boardId}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('board-scroll')).toBeVisible();

  // Tab until the card's own button has focus — no mouse anywhere.
  const cardButton = page.getByRole('button', { name: /Open Alpha/u });
  for (let step = 0; step < 40; step += 1) {
    if (await cardButton.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(cardButton).toBeFocused();

  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The panel opens on Close, not in a field (K2-07).
  const firstFocused = await page.evaluate(() => document.activeElement?.textContent ?? '');
  expect(firstFocused).toContain('Close');

  // Escape closes and returns focus to the card that opened it.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(cardButton).toBeFocused();

  // Open it again and walk back to the title with Shift+Tab: every field is a
  // tab stop, in the order it reads.
  await page.keyboard.press('Enter');
  const reader = page.getByRole('dialog');
  const titleButton = reader.getByTestId('card-title');
  for (let step = 0; step < 20; step += 1) {
    if (await titleButton.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Shift+Tab');
  }
  await expect(titleButton).toBeFocused();
  await page.keyboard.press('Enter');
  const title = reader.getByLabel('Card title');
  await title.fill('Renamed by keyboard');
  await title.press('Enter');
  await expect(reader.getByRole('heading', { name: 'Renamed by keyboard' })).toBeVisible();
  // Saving the field hands the focus back to it, not to the page.
  await expect(reader.getByTestId('card-title')).toBeFocused();

  // Ctrl+Enter closes a panel that is being read.
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(reader).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe is clean with the card panel open in each mode, in ${theme}`, async ({
    page,
    request,
  }) => {
    await page.addInitScript((value) => {
      window.localStorage.setItem('klui-theme', value);
    }, theme);
    const { cards, columns } = await openBoard(page, request, uniqueUsername(`axe-${theme}`), [
      'Alpha',
    ]);
    const card = cards[0];
    const [toDo] = columns;
    if (!card || !toDo) throw new Error('no card');
    await patch(request, `/api/v1/cards/${card.id}`, {
      description: 'Something worth reading.',
      tags: [{ name: 'api', color: '#2563EB' }, { name: 'docs' }],
    });
    await page.reload({ waitUntil: 'domcontentloaded' });

    const scan = async (mode: string): Promise<void> => {
      // Axe reads computed colours; scanning mid-reveal scores a half-faded
      // panel against the scrim and reports contrast that never exists on
      // screen. Wait for the panel's own animation to finish first.
      await page.evaluate(async () => {
        await Promise.all(
          document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
        );
      });
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
        mode,
      ).toEqual([]);
    };

    // Reading.
    await page.getByTestId(`card-${card.id}`).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { level: 2, name: 'Alpha' })).toBeVisible();
    await scan('reading');

    // Editing a field in place.
    await dialog.getByTestId('card-description').click();
    await expect(dialog.getByLabel('Description')).toBeFocused();
    await scan('editing the description');
    await page.keyboard.press('Escape');

    // The tag popover and the calendar are part of the panel.
    await dialog.getByTestId('tag-picker-open').click();
    await expect(page.getByRole('combobox', { name: 'Search tags' })).toBeFocused();
    await scan('the tag popover');
    await page.keyboard.press('Escape');
    await dialog.getByTestId('card-due').click();
    await expect(page.getByRole('grid')).toBeVisible();
    await scan('the calendar');
    await page.keyboard.press('Escape');
    await dialog.getByRole('button', { name: 'Close' }).click();

    // Creating.
    await page.getByTestId(`column-${toDo.id}`).getByRole('button', { name: 'Add card' }).click();
    await expect(page.getByRole('dialog').getByLabel('Card title')).toBeFocused();
    await scan('creating');
  });
}

test('reduced motion collapses every animation to a static frame', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openBoard(page, request, uniqueUsername('motion'), ['Alpha']);

  const durations = await page.evaluate(() => {
    const sample = document.querySelector('[data-testid="board-scroll"]');
    if (!sample) return null;
    const style = getComputedStyle(sample);
    return { animation: style.animationDuration, transition: style.transitionDuration };
  });
  // The tokens collapse to 0.01 ms under `reduce`, not to 0: a transition of
  // exactly zero fires no `transitionend`, and some components wait for one.
  const milliseconds = (value: string | undefined): number => {
    if (value === undefined || value === '') return 0;
    const number = Number.parseFloat(value);
    return value.trim().endsWith('ms') ? number : number * 1000;
  };
  expect(milliseconds(durations?.animation)).toBeLessThan(1);
  expect(milliseconds(durations?.transition)).toBeLessThan(1);
});

test('the sign-in form can be completed with the keyboard only', async ({ page, request }) => {
  const username = uniqueUsername('keysignin');
  await request.post('/api/v1/auth/signup', {
    data: { email: `${username}@klui.test`, username, password: PASSWORD },
  });

  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel(/email or username/iu).focus();
  await page.keyboard.type(username);
  await page.keyboard.press('Tab');
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/boards/u);
});
