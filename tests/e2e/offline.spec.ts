import { readFileSync } from 'node:fs';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { HELLO_DOC, routePackages } from '../support/packages';
import { addProject } from '../support/projects';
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

// M4-C1: the warm-up stores the formatter's WASM in the tools cache, so formatting works offline too.
test('formats offline after warm-up', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright takes service workers offline in Chromium only');
  await openWarm(page);
  await addProject(page, 'Format', { 'main.typ': '#let   x=1' });
  await context.setOffline(true);
  await page.reload();
  const lines = page.locator('.cm-content .cm-line');
  await expect(lines.first()).toHaveText('#let   x=1');
  await page.getByTestId('editor').click();
  await page.keyboard.press('Alt+Shift+F');
  await expect(lines.first()).toHaveText('#let x = 1');
});

test('caches use the mudrak prefix', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright takes service workers offline in Chromium only');
  await openWarm(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names.length).toBeGreaterThan(0);
  expect(names.filter(name => !name.startsWith('mudrak-'))).toEqual([]);
});

// Spec §17, the first M3 gate: a package fetched online is kept in IndexedDB, so once the warm-up has
// stored the engine and fonts, a reload with no network compiles a project that imports it.
test('offline reload compiles a project with a cached package', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright takes service workers offline in Chromium only');
  const requested = await routePackages(page);
  await page.goto('./?e2e=1&sw=1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  await addProject(page, 'Packages', { 'main.typ': HELLO_DOC });
  await expect(page.getByTestId('preview')).toContainText('Hello, Typst!', { timeout: 60_000 });
  await expect(page.getByTestId('status-offline')).toHaveText(MSG.offlineReady, { timeout: 90_000 });
  const fetched = requested.length;
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('preview')).toContainText('Hello, Typst!');
  await expect(page.getByTestId('diagnostic-item')).toHaveCount(0);
  expect(requested.length).toBe(fetched);
});
