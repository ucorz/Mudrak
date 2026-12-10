import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';

// Present mode and inverted pages (spec §6.7, §9.4, M4-T07).
test.describe.configure({ timeout: 120_000 });

const overlay = (page: Page) => page.getByRole('dialog', { name: 'Presentation' });

async function openSlides(page: Page): Promise<void> {
  await page.goto('./?e2e=1');
  await page.getByTestId('btn-templates').click();
  await page.getByTestId('dialog-templates').locator('.template-card', { hasText: 'Slides' }).getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('Slides');
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
}

test('present mode shows one page at a time', async ({ page }) => {
  await openSlides(page);
  const total = await page.getByTestId('page').count();
  expect(total).toBeGreaterThan(1);
  await page.getByTestId('btn-present').click();
  await expect(overlay(page)).toBeVisible();
  await expect(overlay(page)).toHaveAttribute('data-page', '0');
  await expect(overlay(page).getByRole('img')).toHaveAttribute('src', /^blob:/);
  await expect(overlay(page)).toContainText(`1 / ${total}`);
  await page.keyboard.press('ArrowRight');
  await expect(overlay(page)).toHaveAttribute('data-page', '1');
  await expect(overlay(page)).toContainText(`2 / ${total}`);
  await page.keyboard.press('Escape');
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.getByTestId('btn-present')).toBeFocused();
});

// M4 review: the page behind Present mode takes no focus, so Tab and Enter can't reach its buttons,
// and the palette doesn't open over it. Leaving gives the page back as it was. Full screen alone keeps
// the focus in the overlay in all three browsers, so the browser refuses it here, as an embed without
// allowfullscreen does. The palette is loaded first, so it would open at once.
test('present mode keeps the keyboard to itself without full screen', async ({ page }) => {
  await page.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Full screen refused')); });
  await openSlides(page);
  await page.keyboard.press('F1');
  await expect(page.getByTestId('dialog-palette').getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByTestId('btn-present').click();
  await expect(overlay(page)).toBeVisible();
  const outside = () => page.evaluate(() => {
    const active = document.activeElement;
    return active !== null && active !== document.body && active.closest('.present-overlay') === null;
  });
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    expect(await outside(), `Tab ${i + 1}`).toBe(false);
  }
  await page.keyboard.press('F1');
  await expect(page.getByTestId('dialog-palette')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
  await expect(page.getByTestId('btn-present')).toBeFocused();
});

test('invert pages toggles and survives a reload', async ({ page }) => {
  await openSlides(page);
  const preview = page.getByTestId('preview');
  const invert = page.getByTestId('btn-invert');
  await expect(preview).not.toHaveClass(/pages-inverted/);
  await invert.click();
  await expect(preview).toHaveClass(/pages-inverted/);
  await expect(invert).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByTestId('preview')).toHaveClass(/pages-inverted/);
  await page.getByTestId('btn-invert').click();
  await expect(page.getByTestId('preview')).not.toHaveClass(/pages-inverted/);
});
