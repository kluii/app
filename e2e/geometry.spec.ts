// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The board's geometry, measured instead of assumed (redesign brief §8).
 *
 * Every value here is an exact equality: a screen that drifts by 2 px fails this
 * file, not a screenshot review. The board's live stream keeps a socket open, so
 * `networkidle` never fires — `openBoard` waits for `domcontentloaded` plus the
 * board heading, and every number below is read from `getBoundingClientRect()`
 * or `getComputedStyle()`.
 *
 * Phase 1 covers the 4 px grid: the bar's height, a card's padding, the gap
 * between two cards, the gap between two columns. The rest of the plan, added by
 * the phase that builds it:
 *   - shell header 56, logo 24, no bottom border on the board route;
 *   - 390 × 844: `documentElement.scrollWidth` ≤ 390, the second column starts
 *     before x = 390, the board bar is two rows of 48 and 40;
 *   - 1440 × 900 on `/boards` with four boards: four tiles on one row, equal
 *     heights.
 *
 * Phase 6 (board layout) adds the board half of that plan: first column at
 * x = 24, column width 288, card width 270 on top of the phase 1 measurements.
 *
 * Phase 6b (the other screens) adds the shell — 56 px, a 24 px wordmark, no
 * hairline of its own on a board route — and the boards grid: four tiles on one
 * row, equal heights.
 */
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { PASSWORD, openBoard, post, uniqueUsername } from './support';

test.use({ viewport: { width: 1440, height: 900 } });

type Box = { x: number; y: number; width: number; height: number; right: number; bottom: number };

async function box(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const { x, y, width, height, right, bottom } = rect;
    return { x, y, width, height, right, bottom };
  });
}

/** A signed-in browser whose session lives in the API context's cookies. */
async function signedIn(page: Page, request: APIRequestContext, username: string): Promise<void> {
  await request.post('/api/v1/auth/signup', {
    data: { email: `${username}@klui.test`, username, password: PASSWORD },
  });
  await page.context().addCookies((await request.storageState()).cookies);
}

test('the board is drawn on the 4 px grid', async ({ page, request }) => {
  const { cards, columns } = await openBoard(page, request, uniqueUsername('geometry'));
  const [toDo, doing] = columns;
  const [first, second] = cards;
  if (!toDo || !doing || !first || !second) throw new Error('seed failed');

  // The bar is one 56 px row above the rail.
  expect((await box(page.getByTestId('board-bar'))).height, 'board bar height').toBe(56);

  // The rail starts at its 24 px padding: the first column sits at x = 24 and
  // is 288 wide, so the card inside it (2 px of column border, 16 px of column
  // padding) is 270 wide.
  const leftColumn = await box(page.getByTestId(`column-${toDo.id}`));
  const rightColumn = await box(page.getByTestId(`column-${doing.id}`));
  expect(leftColumn.x, 'first column x').toBe(24);
  expect(leftColumn.width, 'column width').toBe(288);

  // A card is padded 12 on all four sides. The row is the card's box: its only
  // child is the surface that carries the padding.
  const firstRow = page.getByTestId(`card-${first.id}`).locator('..');
  const secondRow = page.getByTestId(`card-${second.id}`).locator('..');
  expect((await box(firstRow)).width, 'card width').toBe(270);
  const padding = await firstRow.evaluate((row) => {
    const body = row.firstElementChild;
    if (body === null) throw new Error('the card has no body');
    const style = getComputedStyle(body);
    return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
  });
  expect(padding, 'card padding, clockwise from the top').toEqual(['12px', '12px', '12px', '12px']);

  // Two cards stacked in one column sit 8 apart.
  expect((await box(secondRow)).y - (await box(firstRow)).bottom, 'gap between two cards').toBe(8);

  // Two columns side by side sit 16 apart.
  expect(rightColumn.x - leftColumn.right, 'gap between two columns').toBe(16);
});

/**
 * Fix pass — the dialog is centred, and the card panel is the wide one.
 * Tailwind v4's preflight zeroes `margin` on every element, which overrode the
 * UA's `margin: auto` on a modal `<dialog>`: with `inset: 0` and no auto
 * margin the panel pinned to the top-left corner. Measured on the rect at
 * 1440 × 900, not on a screenshot.
 */
test('the card dialog is centred in the viewport and 640 wide', async ({ page, request }) => {
  const { cards, columns } = await openBoard(page, request, uniqueUsername('geometry-dialog'), [
    'Centred',
  ]);
  const [card] = cards;
  const [toDo] = columns;
  if (!card || !toDo) throw new Error('seed failed');

  await page.getByTestId(`card-${card.id}`).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  const rect = await box(dialog);
  // The viewport is 1440 × 900, so its centre is (720, 450).
  expect(Math.abs(rect.x + rect.width / 2 - 720), 'dialog centre x').toBeLessThanOrEqual(1);
  expect(Math.abs(rect.y + rect.height / 2 - 450), 'dialog centre y').toBeLessThanOrEqual(1);
  expect(rect.width, 'the card panel is the wide one').toBe(640);
  expect(rect.y, 'the dialog is not pinned to the top edge').toBeGreaterThan(0);
  expect(await dialog.getAttribute('class'), 'the wide class is on the card dialog').toContain(
    'dialog-wide',
  );

  // Creating is the same panel, so it is the same width: one surface, one size.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByTestId(`column-${toDo.id}`).getByRole('button', { name: 'Add card' }).click();
  const create = page.getByRole('dialog');
  await expect(create).toBeVisible();
  expect((await box(create)).width, 'the create dialog is the same 640 panel').toBe(640);
  expect(await create.getAttribute('class'), 'the create dialog is the wide panel').toContain(
    'dialog-wide',
  );
});

/**
 * The band between the header and the bar. The board is a normal page: 12 px of
 * canvas sit above the bar and under the 56 px header, at both widths. A short
 * board leaves the document exactly as tall as the viewport — the page only
 * scrolls when a column is taller than what the viewport leaves — and it never
 * scrolls sideways; only the rail does.
 */
test.describe('the band above the board bar', () => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`is 12 px of canvas at ${viewport.width} × ${viewport.height}`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize(viewport);
      await openBoard(page, request, uniqueUsername(`band-${viewport.width}`));

      const header = await box(page.locator('header[data-app-chrome="true"]'));
      const bar = await box(page.getByTestId('board-bar'));
      expect(header.height, 'header height').toBe(56);
      expect(bar.y - header.bottom, 'band between the header and the bar').toBe(12);

      // A short board does not overflow the document, and the page itself
      // never grows wider than the viewport.
      const measured = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        scrollWidth: document.documentElement.scrollWidth,
        innerHeight: window.innerHeight,
        innerWidth: window.innerWidth,
      }));
      expect(measured.scrollHeight, 'a short board does not scroll the page').toBe(
        measured.innerHeight,
      );
      expect(measured.scrollWidth, 'the page never scrolls sideways').toBeLessThanOrEqual(
        measured.innerWidth,
      );
    });
  }
});

/**
 * The board scrolls as one page, not per column.
 *
 * The shell is a document again — no `h-dvh` frame, no per-column scrollport —
 * so with 12 cards in one column the document is taller than the viewport and
 * `window.scrollTo` moves the page, columns together. The column itself is not
 * a scrollport: it neither owns the overflow nor has anything to scroll, and
 * its header is a normal header in the flow. The rail keeps the horizontal
 * scroll, and the page never scrolls sideways.
 */
test.describe('the board page scrolls as one, not per column', () => {
  const twelve = Array.from({ length: 12 }, (_, index) => `Card number ${index + 1}`);
  // A card's height is its title plus its snippet: a title-only card is 47 px,
  // and twelve of those would fit a 900 px viewport. The 120-character
  // description is what makes the column taller than the page.
  const snippet =
    'Ask the owner whether the digest ships this week or next, then move the two open questions from the standup into the retro notes before Friday.';

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`the twelfth card is reached by scrolling the page at ${viewport.width} × ${viewport.height}`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize(viewport);
      const { cards, columns } = await openBoard(
        page,
        request,
        uniqueUsername(`page-scroll-${viewport.width}`),
        twelve,
        snippet,
      );
      const [toDo] = columns;
      const [last] = cards.slice(-1);
      if (!toDo || !last) throw new Error('seed failed');

      const column = page.getByTestId(`column-${toDo.id}`);
      await expect(column.getByTestId('card-title')).toHaveCount(12);

      // One scrollbar for the whole board: the document is taller than the
      // viewport, and it never grows wider than it.
      const frame = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        scrollWidth: document.documentElement.scrollWidth,
        innerHeight: window.innerHeight,
        innerWidth: window.innerWidth,
      }));
      expect(frame.scrollHeight, 'the board grows past the viewport').toBeGreaterThan(
        frame.innerHeight,
      );
      expect(frame.scrollWidth, 'the page never scrolls sideways').toBeLessThanOrEqual(
        frame.innerWidth,
      );

      // A 400 px scroll moves the page itself by 400 px: the columns travel
      // with it, there is no per-column scroll to race against.
      const moved = await page.evaluate(() => {
        window.scrollTo(0, 400);
        return window.scrollY;
      });
      expect(moved, 'window.scrollTo moves the page').toBeCloseTo(400, 0);

      // The column is not a scrollport: it does not own the vertical overflow,
      // and its content height is its box height.
      const measured = await column.evaluate((element) => ({
        client: element.clientHeight,
        scroll: element.scrollHeight,
        overflowY: getComputedStyle(element).overflowY,
      }));
      expect(measured.overflowY, 'the column does not scroll itself').not.toBe('auto');
      expect(measured.scroll, 'the column has nothing of its own to scroll').toBe(measured.client);

      // At the bottom of the page, the last card sits inside the viewport.
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      const lastCard = await box(page.getByTestId(`card-${last.id}`));
      expect(
        lastCard.bottom,
        'the last card is inside the viewport at the page bottom',
      ).toBeLessThanOrEqual(viewport.height);
    });
  }

  test('a short board leaves the page as tall as the viewport, and a column hugs its content', async ({
    page,
    request,
  }) => {
    const { cards, columns } = await openBoard(page, request, uniqueUsername('page-short'), [
      'Alpha',
      'Bravo',
    ]);
    const [toDo] = columns;
    if (!toDo || cards.length !== 2) throw new Error('seed failed');

    const column = page.getByTestId(`column-${toDo.id}`);
    const [columnHeight, columnScroll, railHeight, frame] = await Promise.all([
      column.evaluate((element) => element.clientHeight),
      column.evaluate((element) => element.scrollHeight),
      page.locator('.board-rail').evaluate((element) => element.clientHeight),
      page.evaluate(() => ({
        scroll: document.documentElement.scrollHeight,
        inner: window.innerHeight,
      })),
    ]);
    // Nothing is padded or stretched: the column is its content, shorter than
    // the rail, and has nothing to scroll.
    expect(columnHeight, 'a short column is shorter than the rail').toBeLessThan(railHeight);
    expect(columnScroll, 'a short column has nothing to scroll').toBe(columnHeight);
    // Two cards do not make the document taller than the viewport: the page
    // only scrolls when the board is.
    expect(frame.scroll, 'two cards do not scroll the page').toBe(frame.inner);
  });
});

test.describe('at 390 × 844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the bar stacks on two rows and the next column peeks', async ({ page, request }) => {
    const { columns } = await openBoard(page, request, uniqueUsername('geometry-mobile'));
    const [toDo, doing] = columns;
    if (!toDo || !doing) throw new Error('seed failed');

    // Only the rail scrolls sideways: the page itself is exactly 390 wide.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      'document scroll width',
    ).toBeLessThanOrEqual(390);

    // The rail is padded 12 on a phone, so the first column ends at
    // x = 300 and the second one starts at 12 + 288 + 16 = 316: it peeks.
    const firstColumn = await box(page.getByTestId(`column-${toDo.id}`));
    const secondColumn = await box(page.getByTestId(`column-${doing.id}`));
    expect(firstColumn.x, 'first column x on a phone').toBe(12);
    expect(firstColumn.right, 'first column ends at 300').toBe(300);
    expect(secondColumn.x, 'the second column peeks into view').toBe(316);
    expect(secondColumn.x).toBeLessThan(390);

    // The bar is two rows — 48 with the name and the gear, 40 with the meta
    // and the filters — closed by a single hairline.
    expect((await box(page.getByTestId('board-bar-row1'))).height, 'bar row 1 height').toBe(48);
    expect((await box(page.getByTestId('board-bar-row2'))).height, 'bar row 2 height').toBe(40);
  });

  test('the card dialog is still a bottom sheet, not a centred panel', async ({
    page,
    request,
  }) => {
    const { cards } = await openBoard(page, request, uniqueUsername('geometry-dialog-mobile'), [
      'On a phone',
    ]);
    const [card] = cards;
    if (!card) throw new Error('seed failed');

    await page.getByTestId(`card-${card.id}`).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // The wide class is on the card dialog, but the phone media query in
    // app.css still wins: full width, pinned to the bottom (`margin: auto 0 0`).
    expect(await dialog.getAttribute('class')).toContain('dialog-wide');
    const rect = await box(dialog);
    expect(rect.width, 'the sheet spans the 390 px viewport').toBe(390);
    expect(rect.x, 'the sheet starts at the left edge').toBe(0);
    expect(rect.bottom, 'the sheet sits on the bottom edge').toBe(844);
    const margin = await dialog.evaluate((element) => {
      const style = getComputedStyle(element);
      return { top: style.marginTop, bottom: style.marginBottom };
    });
    expect(margin.bottom, 'the bottom margin is zero, not auto').toBe('0px');
    expect(Number.parseFloat(margin.top), 'the top margin is auto, resolved').toBeGreaterThan(0);
  });
});

test.describe('the shell', () => {
  test('is 56 px tall with a 24 px wordmark, and rules itself once', async ({ page, request }) => {
    await signedIn(page, request, uniqueUsername('geometry-shell'));
    await page.goto('/boards', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();

    const header = page.locator('header[data-app-chrome="true"]');
    expect((await box(header)).height, 'header height').toBe(56);
    expect((await box(header.locator('img'))).height, 'wordmark height').toBe(24);
    const geometry = await header.evaluate((element) => {
      const style = getComputedStyle(element);
      return { left: style.paddingLeft, right: style.paddingRight, rule: style.borderBottomWidth };
    });
    expect(geometry.left, 'header padding left').toBe('24px');
    expect(geometry.right, 'header padding right').toBe('24px');
    expect(geometry.rule, 'header hairline off the board').toBe('1px');
  });

  test('leaves the hairline to the board bar on a board route', async ({ page, request }) => {
    await openBoard(page, request, uniqueUsername('geometry-shell-board'), ['Alpha']);

    const rule = await page
      .locator('header[data-app-chrome="true"]')
      .evaluate((element) => getComputedStyle(element).borderBottomWidth);
    expect(rule, 'no second hairline above the board bar').toBe('0px');
    // The one rule on the page is the bar's own.
    expect(
      await page
        .getByTestId('board-bar')
        .evaluate((element) => getComputedStyle(element).borderBottomWidth),
    ).toBe('1px');
  });
});

test('four boards are four tiles on one row, all the same height', async ({ page, request }) => {
  await signedIn(page, request, uniqueUsername('geometry-grid'));
  for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta']) {
    await post(request, '/api/v1/boards', { name });
  }

  await page.goto('/boards', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();

  // The tile is the link (`board-<id>`); its corner actions carry
  // `board-edit-<id>` / `board-delete-<id>`, so the tiles are the anchors.
  const tiles = page.locator('a[data-testid^="board-"]');
  await expect(tiles).toHaveCount(4);
  const boxes = await Promise.all(Array.from({ length: 4 }, (_, index) => box(tiles.nth(index))));

  const [first, second, , last] = boxes;
  if (!first || !second || !last) throw new Error('expected four tiles');

  // One row: one y, one height, and 16 between two neighbours.
  expect(new Set(boxes.map((tile) => tile.y)).size, 'tiles share one row').toBe(1);
  expect(new Set(boxes.map((tile) => tile.height)).size, 'tiles share one height').toBe(1);
  // 96 is the floor (DESIGN.md §7), not the height: a tile that states its card
  // and member counts carries one more line than the tile the floor was drawn
  // for, and the four still have to agree with each other.
  expect(first.height, 'tile height').toBeGreaterThanOrEqual(96);
  expect(second.x - first.right, 'gap between two tiles').toBe(16);
  expect(last.right - first.x, 'four tiles fit the content width').toBe(1392);
});

/**
 * Phase 8 — the plate (brief §8). The plate is the app's one signature
 * surface: a card being held (here, lifted with Space) and the auth mat from
 * 1024 px. At most one rendered element on screen carries `--plate` as its
 * computed background. The count runs in the dark theme, where `--plate` is a
 * colour no other token shares; in the light theme the plate is the inverted
 * ink and collides with `--primary` by design.
 */
test.describe('phase 8 — the plate', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  /** The computed `--plate` colour in the page's current theme. */
  async function plateColour(page: Page): Promise<string> {
    return page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = 'var(--plate)';
      document.body.appendChild(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    });
  }

  /** How many rendered elements on the page are painted with `--plate`. */
  async function plateCount(page: Page): Promise<number> {
    const plate = await plateColour(page);
    return page.evaluate(
      (target) =>
        [...document.querySelectorAll('*')].filter(
          (element) =>
            element.getClientRects().length > 0 &&
            getComputedStyle(element).backgroundColor === target,
        ).length,
      plate,
    );
  }

  for (const theme of ['dark', 'light'] as const) {
    test(`a card lifted with Space is printed on the plate in ${theme}, and Esc restores it`, async ({
      page,
      request,
    }) => {
      await page.addInitScript((value) => {
        localStorage.setItem('klui-theme', value);
      }, theme);
      const { cards } = await openBoard(page, request, uniqueUsername(`plate-lift-${theme}`));
      const [alpha] = cards;
      if (!alpha) throw new Error('seed failed');

      const card = page.getByTestId(`card-${alpha.id}`);
      await card.focus();
      await page.keyboard.press('Space');

      // Exactly one plate: the lifted card's own surface. The card's
      // background transitions over 140 ms, so poll until it settles.
      const plate = page.locator('.card-plate');
      await expect(plate, 'one held card on the plate').toHaveCount(1);
      await expect
        .poll(() => plate.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe(theme === 'dark' ? 'rgb(233, 229, 221)' : 'rgb(20, 18, 15)');
      expect(await plate.evaluate((el) => getComputedStyle(el).color), 'lifted card ink').toBe(
        theme === 'dark' ? 'rgb(20, 18, 15)' : 'rgb(245, 245, 245)',
      );

      await page.keyboard.press('Escape');
      await expect(page.locator('.card-plate'), 'the plate is gone after Esc').toHaveCount(0);
      // The background transitions back over 140 ms; poll until it settles.
      await expect
        .poll(() =>
          card.locator('..').evaluate((row) => {
            const body = row.firstElementChild;
            if (!(body instanceof HTMLElement)) throw new Error('the card has no body');
            return getComputedStyle(body).backgroundColor;
          }),
        )
        .toBe(theme === 'dark' ? 'rgb(30, 30, 31)' : 'rgb(255, 255, 255)');

      if (theme === 'dark') {
        // No plate at rest on the board, exactly one during the lift.
        expect(await plateCount(page), 'plates at rest on the board').toBe(0);
        await card.focus();
        await page.keyboard.press('Space');
        await expect.poll(() => plateCount(page), 'plate-painted elements during the lift').toBe(1);
        await page.keyboard.press('Escape');
        await expect.poll(() => plateCount(page), 'plates after Esc').toBe(0);
      }
    });
  }

  /**
   * The auth page is one card, two panes (DESIGN.md §7). Measured, not assumed:
   * the card is at most --size-auth wide and centred, the plate pane paints the
   * plate colour and inverts with the theme, the two panes share one height,
   * the form column is 400 wide inside its pane, and below 1024 px the plate is
   * dropped entirely and the wordmark moves into the form pane.
   */
  test('the auth card is two panes of one surface at 1280 px', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('klui-theme', 'dark');
    });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    const plate = page.getByTestId('auth-plate');
    await expect(plate, 'the plate pane is rendered from 1024 px').toBeVisible();

    const card = plate.locator('..');
    const cardBox = await box(card);
    expect(cardBox.width, 'the card is at most 1040 wide').toBeLessThanOrEqual(1040);
    expect(cardBox.width, 'the card keeps a readable width').toBeGreaterThanOrEqual(1000);
    expect(
      Math.abs(cardBox.x + cardBox.width / 2 - 640),
      'the card is centred on the canvas',
    ).toBeLessThanOrEqual(1);

    const plateBox = await box(plate);
    const mainBox = await box(page.locator('main'));
    expect(
      Math.abs(plateBox.height - mainBox.height),
      'the two panes share one height (grid stretches both)',
    ).toBeLessThanOrEqual(1);

    expect(
      await plate.evaluate((element) => getComputedStyle(element).backgroundColor),
      'the plate pane paints the plate',
    ).toBe('rgb(233, 229, 221)');

    // The plate carries real copy now, so it is not aria-hidden; the board
    // mock inside it is, and holds nothing focusable.
    const mock = plate.locator('figure > div').first();
    expect(await mock.getAttribute('aria-hidden'), 'the mock is hidden from AT').toBe('true');
    expect(
      await mock.evaluate(
        (element) =>
          element.querySelectorAll('a, button, input, select, textarea, summary, [tabindex]')
            .length,
      ),
      'focusable descendants inside the mock',
    ).toBe(0);

    // The wordmark keeps its 808:490 ratio instead of stretching across the pane.
    const logo = await box(plate.locator('img'));
    expect(logo.height, 'wordmark height').toBe(24);
    expect(
      Math.abs(logo.width / logo.height - 808 / 490),
      'wordmark keeps the 808:490 ratio',
    ).toBeLessThanOrEqual(0.05);

    // The board mock is a 16:10 crop, and the crop is the point: the columns
    // inside are wider than the frame, so the third runs past its edge.
    const frame = await box(mock);
    expect(
      Math.abs(frame.width / frame.height - 16 / 10),
      'the mock frame is 16:10',
    ).toBeLessThanOrEqual(0.02);
    const columns = await mock
      .locator(':scope > div > div > div')
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().right));
    const lastRight = Math.max(...columns);
    expect(
      lastRight,
      'the third column is clipped by the frame, not fitted inside it',
    ).toBeGreaterThan(frame.right - 1);

    // The caption sits in normal flow under the frame, inside the viewport.
    const caption = await box(plate.locator('figcaption'));
    expect(caption.y >= frame.bottom - 1, 'the caption is under the frame').toBe(true);

    // The form column is 400 wide inside a pane of its own, not a wall of inputs.
    const formColumn = await box(page.locator('main > div').last());
    expect(formColumn.width, 'the form column is 400 wide').toBe(400);

    // In the light theme the plate is the inverted ink, so the count only
    // holds in the dark theme.
    expect(await plateCount(page), 'exactly one plate on /login').toBe(1);
  });

  test('the auth card inverts its plate in the light theme', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('klui-theme', 'light');
    });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(
      page
        .getByTestId('auth-plate')
        .evaluate((element) => getComputedStyle(element).backgroundColor),
      'the plate pane is the ink in the light theme',
    ).resolves.toBe('rgb(20, 18, 15)');
  });

  test('below 1024 px the card is one pane and the wordmark moves into it', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('klui-theme', 'dark');
    });
    await page.setViewportSize({ width: 1023, height: 800 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('auth-plate'), 'no plate pane below 1024 px').toBeHidden();
    expect(await plateCount(page), 'plate-painted elements on /login at 1023').toBe(0);
    // The wordmark is still there, inside the form pane, for a reader who does
    // not get the plate.
    await expect(page.locator('main img')).toBeVisible();
    // No horizontal overflow at 390 either, where the card is the page.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      'no horizontal overflow at 390',
    ).toBeLessThanOrEqual(390);
  });
});
