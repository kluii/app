// SPDX-License-Identifier: AGPL-3.0-only
/**
 * K2-14 in a browser: a tag is coloured from the picker's quiet second view, the
 * colour lands on the chip of every card that wears the tag, and the board
 * default is written so a tag added later starts in the same colour.
 */
import { expect, test } from '@playwright/test';
import { csrf, openBoard, uniqueUsername } from './support';

test('a tag colour is chosen in the picker and rendered on every card that wears it', async ({
  page,
  request,
}) => {
  const { cards, boardId } = await openBoard(page, request, uniqueUsername('tags'), [
    'Tagged',
    'Also tagged',
  ]);
  const [first, second] = cards;
  if (!first || !second) throw new Error('no cards');

  // Give both cards a colourless tag through the API so the picker has one to colour.
  for (const card of [first, second]) {
    const tagged = await request.patch(`/api/v1/cards/${card.id}`, {
      headers: { 'x-klui-csrf': await csrf(request) },
      data: { tags: [{ name: 'api' }] },
    });
    expect(tagged.ok()).toBeTruthy();
  }
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByTestId(`card-${first.id}`).click();
  const panel = page.getByRole('dialog');
  // No colour control lives on the panel itself.
  await expect(panel.getByRole('button', { name: /colou?r/iu })).toHaveCount(0);

  await panel.getByTestId('tag-picker-open').click();
  const picker = page.getByRole('combobox', { name: 'Search tags' });
  await expect(picker).toBeFocused();
  await page.getByTestId('tag-recolour-api').click({ force: true });
  await page.getByTestId('tag-hue-violet').click();
  await expect(page.getByTestId('tag-recolour-api')).toBeAttached();
  await page.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Both cards wear the colour: it belongs to the tag, not to one card.
  const chips = page.locator('.tag-chip', { hasText: 'api' });
  await expect(chips).toHaveCount(2);
  for (const index of [0, 1]) {
    const inline = await chips.nth(index).getAttribute('style');
    expect(inline ?? '').toContain('--tag');
  }

  await expect
    .poll(async () => {
      const defaults = (await (
        await request.get(`/api/v1/boards/${boardId}/tag-colors`)
      ).json()) as Record<string, string>;
      return defaults.api?.toLowerCase() ?? '';
    })
    .toMatch(/^#[0-9a-f]{6}$/u);
});
