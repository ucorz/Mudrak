import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { HELLO_DOC, HELLO_URL, routePackages } from '../support/packages';
import { openWith } from '../support/projects';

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

// Spec §6.4 and §12.2: a package import adds exactly one request off the site, to packages.typst.org.
test('a package request is the only request outside the page origin', async ({ page }) => {
  const urls: string[] = [];
  page.context().on('request', request => urls.push(request.url()));
  await routePackages(page);
  await openWith(page, { 'main.typ': HELLO_DOC });
  await expect(page.getByTestId('preview')).toContainText('Hello, Typst!', { timeout: 60_000 });
  const origin = new URL(page.url()).origin;
  const offsite = urls.filter(url => !url.startsWith('data:') && new URL(url).origin !== origin);
  expect(offsite).toEqual([HELLO_URL]);
});

// Spec §11.1 and §12.2 item 5 (M5-T04): with a Client ID set, a session that edits, compiles,
// exports and opens Settings and the Sync tab never reaches Google until Connect is clicked.
test('no Google request before Connect', async ({ page }) => {
  const google: string[] = [];
  const hosts = ['accounts.google.com', 'apis.google.com', 'oauth2.googleapis.com', 'www.googleapis.com'];
  page.context().on('request', request => { if (hosts.includes(new URL(request.url()).hostname)) google.push(request.url()); });
  for (const host of hosts) await page.route(`https://${host}/**`, route => route.abort());
  await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [SETTINGS_KEYS.googleClientId, '123-abc.apps.googleusercontent.com']);
  await page.goto('./');
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\nOne more line.');
  await expect(page.getByTestId('preview')).toContainText('One more line.', { timeout: 10_000 });
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+E');
  await downloading;
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(page.getByTestId('dialog-settings')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('explorer-mode-sync').click();
  await expect(page.getByTestId('btn-drive-connect')).toHaveText(MSG.driveConnect);
  // Idle time passes, as it would on a later visit; still nothing without the opt-in.
  await page.waitForTimeout(3000);
  expect(google).toEqual([]);
});

// Spec §12.2 item 6 and §8.5 (M5 review): a framed page and safe mode never load Google's script,
// even for someone who connected before.
const optedIn = async (page: import('@playwright/test').Page, extra: Record<string, string> = {}) => {
  const google: string[] = [];
  page.context().on('request', request => { if (/google/.test(new URL(request.url()).hostname)) google.push(request.url()); });
  await page.context().route(/https:\/\/[^/]*google[^/]*\//, route => route.abort());
  await page.addInitScript(values => { for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v); }, {
    [SETTINGS_KEYS.googleClientId]: '123-abc.apps.googleusercontent.com', [SETTINGS_KEYS.driveOptIn]: 'true', ...extra,
  });
  return google;
};

test('no Google request in safe mode, even after connecting before', async ({ page }) => {
  const google = await optedIn(page, { [SETTINGS_KEYS.bootCount]: '2' });
  await page.goto('./');
  await expect(page.getByTestId('banner-safe-mode')).toBeVisible();
  await page.getByTestId('explorer-mode-sync').click();
  await expect(page.getByTestId('drive-off')).toHaveText(MSG.safeMode);
  await page.waitForTimeout(3000);
  expect(google).toEqual([]);
});

test('no Google request when framed, even after connecting before', async ({ page, baseURL }) => {
  const google = await optedIn(page);
  // As security.spec.ts does: the blank starting page frames the app.
  await page.setContent(`<iframe title="framed" src="${baseURL}" width="1000" height="700"></iframe>`);
  await expect(page.frameLocator('iframe').getByTestId('banner-framed')).toBeVisible();
  await page.waitForTimeout(3000);
  expect(google).toEqual([]);
});
