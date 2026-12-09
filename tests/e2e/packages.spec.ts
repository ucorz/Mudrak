import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { HELLO_DOC, HELLO_URL, routePackages } from '../support/packages';
import { openWith } from '../support/projects';

// Spec §6.4: a package is fetched from Typst Universe on first use, kept in IndexedDB, reused after a
// reload without asking the network, and reported clearly when it can't be fetched.
test.describe.configure({ timeout: 120_000 });

const preview = (page: import('@playwright/test').Page) => page.getByTestId('preview');

test('fetches a package on first use', async ({ page }) => {
  const requested = await routePackages(page);
  await openWith(page, { 'main.typ': HELLO_DOC });
  await expect(preview(page)).toContainText('Hello, Typst!', { timeout: 60_000 });
  await expect(page.getByTestId('diagnostic-item')).toHaveCount(0);
  expect(requested.filter(url => url === HELLO_URL)).toHaveLength(1);
});

test('reuses the cached package after reload', async ({ page }) => {
  const requested = await routePackages(page);
  await openWith(page, { 'main.typ': HELLO_DOC });
  await expect(preview(page)).toContainText('Hello, Typst!', { timeout: 60_000 });
  const before = requested.length;
  await page.reload();
  await expect(preview(page)).toContainText('Hello, Typst!', { timeout: 60_000 });
  await expect(page.getByTestId('diagnostic-item')).toHaveCount(0);
  expect(requested.length).toBe(before);
});

test('missing package offline shows a clear error', async ({ page, context }) => {
  await routePackages(page);
  await openWith(page, { 'main.typ': '= Offline\n' });
  await expect(preview(page)).toContainText('Offline', { timeout: 60_000 });
  await context.setOffline(true);
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\n#import "@preview/nope:1.0.0": *\n');
  await expect(page.getByTestId('diagnostics-list')).toContainText(MSG.packageMissing('@preview/nope:1.0.0'), { timeout: 30_000 });
});
