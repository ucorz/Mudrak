import { expect, test } from '../support/csp';

// Spec §12.2: no request leaves the site while a document is edited, compiled and exported.
test.describe.configure({ timeout: 120_000 });

test('every request is same-origin', async ({ page }) => {
  const urls: string[] = [];
  page.context().on('request', request => urls.push(request.url()));
  await page.goto('./');
  const origin = new URL(page.url()).origin;
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\nOne more line.');
  await expect(page.getByTestId('preview')).toContainText('One more line.', { timeout: 10_000 });
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+E');
  await downloading;
  expect(urls.length).toBeGreaterThan(5);
  // blob: URLs belong to the page's origin; data: URLs never leave the browser.
  const offsite = urls.filter(url => !url.startsWith('data:') && new URL(url).origin !== origin);
  expect(offsite).toEqual([]);
});
