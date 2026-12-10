import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { item } from '../support/projects';

// Live local folders (spec §7.5, M4-T09). Playwright can't drive the folder picker, so a folder in
// the origin private file system (OPFS) stands in for one on disk: the test hook opens it as a
// folder project, and the test changes its files as another program would. The poll is slowed down
// (?folderPollMs) so only the scans a test asks for (focus) and the first one happen.
type Hook = { booted: Promise<void>; openFolderForTest(dir: FileSystemDirectoryHandle): Promise<string>; folderScans?(): number };
test.describe.configure({ timeout: 90_000 });

async function openFolder(page: Page, name: string, files: Record<string, string>): Promise<void> {
  await page.goto('./?e2e=1&folderPollMs=600000');
  await page.evaluate(async ({ name, files }) => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    await hook.booted;
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(name, { recursive: true }).catch(() => undefined);
    const dir = await root.getDirectoryHandle(name, { create: true });
    for (const [path, text] of Object.entries(files)) {
      const writable = await (await dir.getFileHandle(path, { create: true })).createWritable();
      await writable.write(text);
      await writable.close();
    }
    await (window as unknown as { __mudrak: Hook }).__mudrak.openFolderForTest(dir);
  }, { name, files });
  await page.reload();
  await expect(item(page, 'main.typ')).toBeVisible();
  await page.waitForFunction(() => ((window as unknown as { __mudrak: Hook }).__mudrak.folderScans?.() ?? 0) >= 1);
}
// The file as the disk has it, or as another program writes it.
const readDisk = (page: Page, name: string, path: string) => page.evaluate(async ({ name, path }) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
  return (await (await dir.getFileHandle(path)).getFile()).text();
}, { name, path });
const writeDisk = (page: Page, name: string, path: string, text: string) => page.evaluate(async ({ name, path, text }) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
  const writable = await (await dir.getFileHandle(path, { create: true })).createWritable();
  await writable.write(text);
  await writable.close();
}, { name, path, text });
async function typeInEditor(page: Page, text: string): Promise<void> {
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
}

test.describe('in Chromium', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Live folders need the File System Access API (Chromium).');

  test('offers Open folder in the Import menu', async ({ page }) => {
    await page.goto('./?e2e=1');
    await page.getByTestId('btn-import').click();
    await expect(page.getByTestId('menu-open-folder')).toHaveText('Open folder (live)…');
  });

  // M4 review: a folder that can't be opened is told in Mudrak's words, not the browser's.
  test("a folder that can't be opened says so", async ({ page }) => {
    await page.goto('./?e2e=1');
    await page.evaluate(() => { window.showDirectoryPicker = () => Promise.reject(new DOMException('Raw browser text', 'SecurityError')); });
    await page.getByTestId('btn-import').click();
    await page.getByTestId('menu-open-folder').click();
    await expect(page.getByTestId('dock-message')).toHaveText(MSG.folderOpenFailed);
  });

  test('round-trips edits to disk', async ({ page }) => {
    await openFolder(page, 'round-trip', { 'main.typ': '= From disk' });
    await expect(page.locator('.cm-content')).toHaveText('= From disk');
    await typeInEditor(page, '= Typed here');
    await expect.poll(() => readDisk(page, 'round-trip', 'main.typ'), { timeout: 2000 }).toBe('= Typed here');
  });

  test('reloads an external change', async ({ page }) => {
    await openFolder(page, 'external', { 'main.typ': '= Before' });
    await writeDisk(page, 'external', 'main.typ', '= Changed by another program');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('.cm-content')).toHaveText('= Changed by another program');
  });

  test('conflict when both changed', async ({ page }) => {
    await openFolder(page, 'conflict', { 'main.typ': '= Before' });
    await page.locator('.cm-content').click();
    await writeDisk(page, 'conflict', 'main.typ', '= Disk edit');
    await typeInEditor(page, '= Local edit');
    const dialog = page.getByTestId('dialog-conflicts');
    await expect(dialog.getByRole('button', { name: 'Keep disk version' })).toBeVisible();
    await expect(dialog).toContainText('main.typ');
    // A save waits on the answer, so Escape (even twice: a browser allows a second one through) can't
    // close it.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.cm-mergeView')).toBeVisible();
    const axe = await new AxeBuilder({ page }).include('[data-testid="dialog-conflicts"]').withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axe.violations).toEqual([]);
    await dialog.getByRole('button', { name: 'Keep disk version' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.cm-content')).toHaveText('= Disk edit');
    // Nothing typed before the choice reaches the disk afterwards.
    await page.waitForTimeout(1000);
    expect(await readDisk(page, 'conflict', 'main.typ')).toBe('= Disk edit');
  });

  test('says when the folder is gone, and other projects still open', async ({ page }) => {
    await openFolder(page, 'gone', { 'main.typ': '= Here' });
    await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('gone', { recursive: true }));
    await page.reload();
    await expect(page.getByTestId('banner-folder')).toHaveText(MSG.folderGone);
    // Nothing can be typed where it couldn't be saved.
    await page.locator('.cm-content').click();
    await page.keyboard.type('typed');
    await expect(page.locator('.cm-content')).toHaveText('');
    await page.getByTestId('project-switcher').click();
    await expect(page.getByRole('menuitemradio').first()).toBeVisible();
  });
});

test('hidden where unsupported', async ({ page, browserName }) => {
  test.skip(browserName === 'chromium', 'Chromium supports live folders.');
  await page.goto('./?e2e=1');
  await page.getByTestId('btn-import').click();
  await expect(page.getByTestId('menu-import-files')).toBeVisible();
  await expect(page.getByTestId('menu-open-folder')).toHaveCount(0);
});
