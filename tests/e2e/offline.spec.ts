import { readFileSync } from 'node:fs';
import { expect, test } from '../support/csp';
import { openWarm } from '../support/sw-caches';

// Spec §8.1: after the warm-up the app works with no network at all. Playwright takes a service
// worker offline in Chromium only.
test.describe.configure({ timeout: 180_000 });

test('works offline after warm-up', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright takes service workers offline in Chromium only');
  await openWarm(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('btn-export').click();
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-pdf').click();
  const path = await (await downloading).path();
  expect(readFileSync(path).subarray(0, 5).toString('latin1')).toBe('%PDF-');
});

test('caches use the mudrak prefix', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright takes service workers offline in Chromium only');
  await openWarm(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names.length).toBeGreaterThan(0);
  expect(names.filter(name => !name.startsWith('mudrak-'))).toEqual([]);
});
