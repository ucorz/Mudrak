import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { expectWarmCaches } from '../support/sw-caches';

test.describe.configure({ timeout: 180_000 });

test('manifest is valid', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const url = new URL(href as string, page.url()).href;
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  const manifest = await response.json() as {
    name: string; short_name: string; start_url: string; scope: string; icons: { src: string }[];
  };
  expect(manifest.name).toBe('Mudrak');
  expect(manifest.short_name).toBe('Mudrak');
  expect(manifest.start_url).toBe('./');
  expect(manifest.scope).toBe('./');
  expect(manifest.icons).toHaveLength(3);
  for (const icon of manifest.icons) {
    expect((await request.get(new URL(icon.src, url).href)).status(), icon.src).toBe(200);
  }
});

// Spec §8.1: a visit that goes offline before the engine is stored says so, the editor keeps working,
// and the engine starts when the network returns.
test('offline before the engine is cached', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium only: it is the browser that can drop the network on a live page.');
  await page.goto('./?e2e=1&sw=1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await expectWarmCaches(page);
  await page.evaluate(async () => {
    for (const key of await caches.keys()) if (key.startsWith('mudrak-engine-')) await caches.delete(key);
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.engineOffline, { timeout: 30_000 });
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.type('offline typing');
  await expect(editor).toContainText('offline typing');
  await context.setOffline(false);
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('dock-message')).not.toHaveText(MSG.engineOffline);
});
