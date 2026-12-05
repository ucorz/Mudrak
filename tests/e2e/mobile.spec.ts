import { expect, test } from '@playwright/test';

const CARDS = ['card-explorer', 'card-editor', 'card-preview'];

test.describe('phone layout', () => {
  test('phone shows one panel', async ({ page }) => {
    await page.goto('./');
    for (const id of ['phone-tab-files', 'phone-tab-editor', 'phone-tab-preview']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }

    const visibleCards = async () => {
      const shown: string[] = [];
      for (const id of CARDS) if (await page.getByTestId(id).isVisible()) shown.push(id);
      return shown;
    };
    await expect.poll(visibleCards).toHaveLength(1);

    await page.getByTestId('phone-tab-preview').tap();
    await expect(page.getByTestId('card-preview')).toBeVisible();
    await expect(page.getByTestId('phone-tab-preview')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(visibleCards).toEqual(['card-preview']);

    const noSideScroll = await page.evaluate(() => {
      const el = document.scrollingElement ?? document.documentElement;
      return el.scrollWidth <= window.innerWidth;
    });
    expect(noSideScroll).toBe(true);
  });
});
