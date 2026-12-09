import type { FileChooser, Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { routePackages } from '../support/packages';
import { openWith } from '../support/projects';

// Packages on import, the offline badge and the Settings dialog (spec §6.4, §7.2 steps 9-10, §8.3).
test.describe.configure({ timeout: 120_000 });

const FOLDER = 'tests/fixtures/projects/hello-package';
const report = (page: Page) => page.getByTestId('dialog-import-report');

async function importFolder(page: Page) {
  await page.getByTestId('btn-import').click();
  const chooser: Promise<FileChooser> = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-folder').click();
  await (await chooser).setFiles(FOLDER);
}
async function switcherAction(page: Page, label: string) {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: label }).click();
}
const setAutoPackages = (page: Page, value: string) =>
  page.evaluate(([key, v]) => localStorage.setItem(key, v), [SETTINGS_KEYS.autoPackages, value]);

test('import prefetches packages', async ({ page }) => {
  await routePackages(page);
  await openWith(page, { 'main.typ': '= Main' });
  await importFolder(page);
  await expect(report(page)).toContainText('@preview/hello:0.1.0: cached');
  await expect(report(page).getByTestId('import-offline')).toHaveText(MSG.offlineReady);
});

test('badge lists missing packages', async ({ page, context }) => {
  await routePackages(page);
  await openWith(page, { 'main.typ': '= Main' });
  await importFolder(page);
  await expect(report(page)).toContainText('cached');
  await report(page).getByRole('button', { name: 'Close' }).click();
  // The package store is emptied, then the same folder is imported with no network.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('mudrak');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('packages', 'readwrite');
      tx.objectStore('packages').clear();
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await context.setOffline(true);
  await importFolder(page);
  await expect(report(page)).toContainText('@preview/hello:0.1.0: not downloaded');
  await expect(report(page).getByTestId('import-offline')).toHaveText(MSG.offlineNeedsPackages(1));
  await report(page).getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('project-switcher').click();
  await expect(page.getByTestId('project-badge').first()).toHaveText(MSG.offlineNeedsPackages(1));
});

test('make available offline fetches everything', async ({ page }) => {
  const requested = await routePackages(page);
  await openWith(page, { 'main.typ': '= Main' });
  await setAutoPackages(page, 'false');
  await importFolder(page);
  await expect(report(page)).toContainText('not downloaded');
  await report(page).getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('hello-package');
  await expect(page.getByTestId('status-offline')).toHaveText(MSG.offlineNeedsPackages(1));
  expect(requested).toEqual([]);
  await page.getByRole('button', { name: 'Project actions' }).click();
  await page.getByRole('menuitem', { name: 'Make available offline' }).click();
  await expect(page.getByTestId('status-offline')).toBeHidden();
  await page.getByTestId('project-switcher').click();
  await expect(page.getByTestId('project-badge').first()).toHaveText(MSG.offlineReady);
  expect(requested).toHaveLength(1);
});

test('settings toggle stops automatic downloads', async ({ page }) => {
  const requested = await routePackages(page);
  await openWith(page, { 'main.typ': '= Main' });
  await switcherAction(page, 'Settings…');
  const dialog = page.getByTestId('dialog-settings');
  const toggle = dialog.getByRole('switch', { name: 'Download packages automatically' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await importFolder(page);
  await expect(report(page)).toContainText('@preview/hello:0.1.0: not downloaded');
  expect(requested).toEqual([]);
});
