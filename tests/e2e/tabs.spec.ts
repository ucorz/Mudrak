import { readFileSync } from 'node:fs';
import { expect, test } from '../support/csp';
import { svgWithScript } from '../support/hostile';
import { type Hook, item, openWith } from '../support/projects';

// Editor tabs and viewers (spec §7.1, §12.2 item 3): one EditorState per open file, images through
// <img>, other binaries as size, type and Download.
const tab = (page: import('@playwright/test').Page, path: string) => page.locator(`[data-testid="editor-tab"][data-path="${path}"]`);
const editor = (page: import('@playwright/test').Page) => page.locator('.cm-content');

test('undo survives tab switches', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'a.typ': 'alpha', 'b.typ': 'beta' });
  await item(page, 'a.typ').click();
  await expect(editor(page)).toHaveText('alpha');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' one');
  await expect(editor(page)).toHaveText('alpha one');
  await item(page, 'b.typ').click();
  await expect(editor(page)).toHaveText('beta');
  await tab(page, 'a.typ').click();
  await expect(editor(page)).toHaveText('alpha one');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(editor(page)).toHaveText('alpha');
  await expect(page.getByTestId('editor-tab')).toHaveCount(3);
});

test('images open in the image viewer', async ({ page }) => {
  const svg = new TextDecoder().decode(await svgWithScript().read());
  await openWith(page, { 'main.typ': '= Main', 'images/x.svg': svg });
  await page.getByTestId('file-tree').getByText('images').click();
  await item(page, 'images/x.svg').click();
  const viewer = page.getByTestId('image-viewer');
  await expect(viewer.locator('img')).toBeVisible();
  expect(await viewer.locator('img').getAttribute('src')).toMatch(/^blob:/);
  await expect(viewer.locator('svg')).toHaveCount(0);
  await expect(editor(page)).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  // An SVG is text too: its source can still be edited.
  await viewer.getByRole('button', { name: 'Edit source' }).click();
  await expect(editor(page)).toContainText('<svg');
  await expect(viewer).toBeHidden();
});

test('other binaries show info and Download', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    const [project] = await hook.store.listProjects();
    await hook.store.writeBinary(project.id, 'data.bin', new Blob([new Uint8Array([1, 2, 3, 4, 5])]));
  });
  await page.reload();
  await item(page, 'data.bin').click();
  const info = page.getByTestId('binary-info');
  await expect(info).toContainText('data.bin');
  await expect(info).toContainText('5 bytes');
  const downloading = page.waitForEvent('download');
  await info.getByRole('button', { name: 'Download' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('data.bin');
  expect([...readFileSync(await download.path())]).toEqual([1, 2, 3, 4, 5]);
});

test('middle-click closes a tab', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'a.typ': 'alpha', 'b.typ': 'beta' });
  await item(page, 'a.typ').click();
  await item(page, 'b.typ').click();
  await expect(page.getByTestId('editor-tab')).toHaveCount(3);
  await tab(page, 'b.typ').click({ button: 'middle' });
  await expect(tab(page, 'b.typ')).toHaveCount(0);
  await expect(tab(page, 'a.typ')).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page)).toHaveText('alpha');
});

test('the close button and Delete close a tab, and renaming keeps it open', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'a.typ': 'alpha' });
  await item(page, 'a.typ').click();
  await page.locator('.editor-tab-close[title="Close main.typ"]').click();
  await expect(tab(page, 'main.typ')).toHaveCount(0);
  // The keyboard closes the focused tab with Delete.
  await item(page, 'main.typ').click();
  await tab(page, 'main.typ').focus();
  await page.keyboard.press('Delete');
  await expect(tab(page, 'main.typ')).toHaveCount(0);
  await expect(tab(page, 'a.typ')).toHaveAttribute('aria-selected', 'true');
  await item(page, 'a.typ').focus();
  await page.keyboard.press('F2');
  const name = page.getByRole('textbox', { name: 'Rename' });
  await name.fill('renamed.typ');
  await name.press('Enter');
  await expect(tab(page, 'renamed.typ')).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page)).toHaveText('alpha');
});
