import type { Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { openWith, storedFiles } from '../support/projects';

// The formatter, emphasis shortcuts and editor settings (spec §9.1, M4-T05).
test.describe.configure({ timeout: 120_000 });

// The editor's text, line by line: CodeMirror draws each line as a .cm-line.
const lines = (page: Page) => page.locator('.cm-content .cm-line').allTextContents();
const formatterRequests = (page: Page) => {
  const seen: string[] = [];
  page.on('request', request => { if (/typstyle_wasm_bg/.test(request.url())) seen.push(request.url()); });
  return seen;
};
async function openSettings(page: Page) {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(page.getByTestId('dialog-settings')).toBeVisible();
}

test('formats the document', async ({ page }) => {
  const requests = formatterRequests(page);
  await openWith(page, { 'main.typ': '#let   x=1' });
  // The formatter's JS and WASM load on first use, not with the page.
  expect(requests).toEqual([]);
  await page.getByTestId('editor').click();
  await page.keyboard.press('Alt+Shift+F');
  await expect.poll(() => lines(page)).toEqual(expect.arrayContaining(['#let x = 1']));
  expect((await lines(page)).join('\n').trimEnd()).toBe('#let x = 1');
  expect(requests.some(url => url.endsWith('.wasm'))).toBe(true);
  // It is an ordinary edit: saved like typing, and one undo step.
  await expect.poll(async () => (await storedFiles(page))['main.typ']?.trimEnd()).toBe('#let x = 1');
  await page.keyboard.press('ControlOrMeta+Z');
  await expect.poll(() => lines(page)).toEqual(['#let   x=1']);
});

test('format failure keeps the text', async ({ page }) => {
  await openWith(page, { 'main.typ': '#let x = (' });
  await expect(page.getByTestId('diagnostics-summary')).toHaveText(/^\d+ errors?$/, { timeout: 60_000 });
  await page.getByTestId('editor').click();
  await page.keyboard.press('Alt+Shift+F');
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.formatFailed);
  expect(await lines(page)).toEqual(['#let x = (']);
  // The button does the same.
  await page.getByTestId('btn-format').click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.formatFailed);
  expect(await lines(page)).toEqual(['#let x = (']);
});

// Review focus 3, the other branch (M4 review): with no compile to report errors first, typstyle itself
// refuses the text. The engine's WASM never arrives, so no compile runs.
test('format failure keeps the text when typstyle refuses it', async ({ page }) => {
  await page.route('**/typst_ts_web_compiler_bg*.wasm', route => route.abort());
  await openWith(page, { 'main.typ': '#let x = (' });
  await page.getByTestId('editor').click();
  await page.keyboard.press('Alt+Shift+F');
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.formatFailed);
  expect(await lines(page)).toEqual(['#let x = (']);
  await expect(page.getByTestId('diagnostics-summary')).not.toHaveText(/error/);
});

test('bold and italic shortcuts', async ({ page }) => {
  await openWith(page, { 'main.typ': 'hello world' });
  await page.getByTestId('editor').click();
  await page.keyboard.press('End');
  for (let i = 0; i < 'world'.length; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+B');
  await expect.poll(() => lines(page)).toEqual(['hello *world*']);
  // The word stays selected, so the next shortcut wraps it too, and pressing it again unwraps it.
  await page.keyboard.press('ControlOrMeta+I');
  await expect.poll(() => lines(page)).toEqual(['hello *_world_*']);
  await page.keyboard.press('ControlOrMeta+I');
  await expect.poll(() => lines(page)).toEqual(['hello *world*']);
});

test('spellcheck setting', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Spelling' });
  const content = page.locator('.cm-content');
  await expect(content).toHaveAttribute('spellcheck', 'false');
  await openSettings(page);
  await page.getByTestId('setting-spellcheck').check();
  await expect(content).toHaveAttribute('spellcheck', 'true');
  // Font size, 12 to 20 px, through --editor-font-size.
  await page.getByTestId('setting-font-size').selectOption('18');
  await expect(page.locator('.cm-editor')).toHaveCSS('font-size', '18px');
  await page.reload();
  await expect(content).toHaveAttribute('spellcheck', 'true');
  await expect(page.locator('.cm-editor')).toHaveCSS('font-size', '18px');
  await openSettings(page);
  await expect(page.getByTestId('setting-spellcheck')).toBeChecked();
  await expect(page.getByTestId('setting-font-size')).toHaveValue('18');
});
