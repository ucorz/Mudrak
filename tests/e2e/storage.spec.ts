import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { addProject, type Hook, item, openWith } from '../support/projects';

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

// Review M3 (Important 1): a stored Blob whose file is gone (NotReadableError, after storage damage)
// stopped boot before the editor mounted, on every reload. The project now opens, the file goes to
// the engine empty, and the dock names it. A Blob of exactly 4093 bytes stands in for the damaged one.
test('a stored file that cannot be read still opens the project', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Still here' });
  await page.evaluate(async key => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    await hook.store.writeBinary(localStorage.getItem(key) ?? '', 'broken.png', new Blob([new Uint8Array(4093)]));
  }, SETTINGS_KEYS.currentProject);
  await page.addInitScript(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function (this: Blob) {
      return this.size === 4093 ? Promise.reject(new DOMException('The requested file could not be read.', 'NotReadableError')) : read.call(this);
    };
  });
  await page.reload();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.fileUnreadable('broken.png'), { timeout: 30_000 });
  await expect(item(page, 'broken.png')).toBeVisible();
  await expect(page.getByTestId('preview')).toContainText('Still here', { timeout: 60_000 });
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' and editable');
  await expect(page.getByTestId('preview')).toContainText('Still here and editable', { timeout: 30_000 });
});
