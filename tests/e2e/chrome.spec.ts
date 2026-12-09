import { expect, test } from '../support/csp';

test.describe('site chrome and scheme', () => {
  test('header shows the actions', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');

    const header = page.getByTestId('site-header');
    await expect(header).toBeVisible();
    const box = await header.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(40);
    expect(box!.height).toBeLessThanOrEqual(52);

    await expect(page.locator('.brand-name')).toHaveText('Mudrak');
    await expect(page.locator('.brand img.brand-icon')).toBeVisible();

    await expect(page.locator('.site-nav a[aria-label="Hire Me"]')).toHaveAttribute('href', 'https://u77w41.github.io/resume/');
    await expect(page.locator('.site-nav a[aria-label="Support my work"]')).toHaveAttribute(
      'href', 'https://u77w41.github.io/support-my-work/',
    );

    const toggle = page.locator('#tools-toggle');
    const panel = page.locator('#menu-social-dropdown-tools');
    await expect(panel).toBeHidden();
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Gati-chitra', 'Diff Checker', 'ANURUP']) await expect(panel).toContainText(name);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    // Install shows until the app is installed; Help shows since M4-T05.
    await expect(page.locator('#btn-install')).toBeVisible();
    await expect(page.locator('#btn-help')).toHaveCount(1);
    await expect(page.locator('#btn-help')).toBeVisible();
  });

  test('tools menu entries do not overlap', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await page.locator('#tools-toggle').click();
    const links = page.locator('#menu-social-dropdown-tools a');
    await expect(links).toHaveCount(3);
    const boxes = await links.evaluateAll(els => els.map(el => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, clipped: el.scrollHeight > el.clientHeight };
    }));
    for (const [i, box] of boxes.entries()) {
      expect(box.clipped, `entry ${i} is cut off`).toBe(false);
      // Half a pixel of slack: Firefox lays the entries out with sub-pixel rounding (256.79999 after 256.80000).
      if (i > 0) expect(box.top, `entry ${i} overlaps the one above`).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 0.5);
    }
  });

  test('the page has no footer', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('site-header')).toBeVisible();
    await expect(page.locator('footer, .site-footer, [role="contentinfo"]')).toHaveCount(0);
  });

  test('scheme follows system preference', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(48, 48, 48)');

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(245, 245, 250)');
  });

  test('theme switch toggles and persists', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');

    await page.getByTestId('theme-switch').click();
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('StackColorScheme'))).toBe('dark');

    await page.reload();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-scheme'))).toBe('dark');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  });

  test('support link hides on phones', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');
    await expect(page.getByTestId('site-header')).toBeVisible();
    await expect(page.locator('.site-nav a[aria-label="Support my work"]')).toBeHidden();
  });
});
