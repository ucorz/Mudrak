import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { addProject, openWith } from '../support/projects';

// Storage durability (spec §8.4): the Storage dialog, and the in-memory fallback when the browser
// won't open IndexedDB.
test.describe.configure({ timeout: 120_000 });

async function openStorage(page: import('@playwright/test').Page) {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Storage…' }).click();
  return page.getByTestId('dialog-storage');
}

test("storage dialog shows usage and Mudrak's share", async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const dialog = await openStorage(page);
  await expect(dialog).toContainText(/This site: [\d.]+ (bytes|KB|MB|GB) of [\d.]+ (bytes|KB|MB|GB)/);
  await expect(dialog).toContainText(/Mudrak: [\d.]+ (bytes|KB|MB)/);
  await expect(dialog).toContainText(/Persistent: (yes|no)/);
});

test('export all projects and empty the trash', async ({ page }) => {
  await openWith(page, { 'main.typ': '= One' }, 'One');
  await addProject(page, 'Two', { 'main.typ': '= Two' }, [], false);
  const dialog = await openStorage(page);
  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export all projects' }).click();
  const download = await downloading;
  const names = Object.keys(unzipSync(new Uint8Array(readFileSync(await download.path()))));
  expect(names).toEqual(expect.arrayContaining(['one/main.typ', 'one/.typst-manifest.json', 'two/main.typ']));
  await dialog.getByRole('button', { name: 'Close' }).click();
  // A trashed project is gone for good after Empty trash.
  await page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: import('../support/projects').Hook }).__mudrak;
    const two = (await hook.store.listProjects()).find(p => p.name === 'Two');
    if (two) await hook.store.trashProject(two.id);
  });
  await (await openStorage(page)).getByRole('button', { name: 'Empty trash' }).click();
  await expect.poll(() => page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: import('../support/projects').Hook }).__mudrak;
    return (await hook.store.listTrashedProjects()).length;
  })).toBe(0);
});

test('blocked storage falls back and warns', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new DOMException('Blocked for the test.', 'SecurityError'); };
  });
  await page.goto('./?e2e=1');
  await expect(page.getByTestId('banner-storage')).toContainText(MSG.storageBlocked);
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  // Editing still works, in memory.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('= In memory\n');
  await expect(page.locator('.cm-content')).toContainText('= In memory');
  await expect(page.getByTestId('preview')).toContainText('In memory', { timeout: 30_000 });
});

// Spec §16 Review focus 6: a save refused for lack of space says so (MSG.storageFull) instead of
// failing silently. The browser's own error is raised by every IndexedDB write after boot.
test('a full disk while saving shows the storage-full message', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.evaluate(() => {
    const full = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
    IDBObjectStore.prototype.put = full;
    IDBObjectStore.prototype.add = full;
  });
  await page.locator('.cm-content').click();
  await page.keyboard.type(' more');
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.storageFull, { timeout: 10_000 });
});
