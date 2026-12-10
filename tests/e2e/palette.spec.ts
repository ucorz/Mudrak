import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// The palette (spec §9.2, §9.6, M4-T04): commands, quick open and find in project, in one lazy dialog.
test.describe.configure({ timeout: 120_000 });

const palette = (page: Page) => page.getByTestId('dialog-palette');
const options = (page: Page) => palette(page).getByRole('option');
const activeTab = (page: Page) => page.getByTestId('editor-tab').and(page.locator('[aria-selected="true"]'));
// The palette loads on first use, so the test waits for its input before typing.
async function press(page: Page, keys: string): Promise<void> {
  await page.keyboard.press(keys);
  await expect(palette(page).getByRole('combobox')).toBeFocused();
}

test('command palette runs a command', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Exported' });
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await press(page, 'ControlOrMeta+Shift+P');
  await page.keyboard.type('pdf');
  await expect(options(page).first()).toContainText('Export PDF');
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await downloading).suggestedFilename()).toMatch(/\.pdf$/);
  await expect(palette(page)).toBeHidden();
});

test('quick open ranks exact names first', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'chapters/domain.typ': '= Domain' });
  await page.getByTestId('file-tree').getByText('chapters').click();
  await page.getByTestId('file-tree').getByText('domain.typ').click();
  await expect(activeTab(page)).toHaveAttribute('data-path', 'chapters/domain.typ');
  await press(page, 'ControlOrMeta+P');
  await page.keyboard.type('main');
  await expect(options(page)).toHaveText(['main.typ', 'chapters/domain.typ']);
  await page.keyboard.press('Enter');
  await expect(activeTab(page)).toHaveAttribute('data-path', 'main.typ');
});

// M4 review: the file name counts, so an exact name in a folder beats a shorter path that only
// contains the letters (Review focus 5; the list is sorted by length before ranking).
test('quick open ranks a nested exact name above a fuzzy match', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'a/domain.typ': '= Domain', 'examples/main.typ': '= Example' });
  await press(page, 'ControlOrMeta+P');
  await page.keyboard.type('main');
  await expect(options(page)).toHaveText(['main.typ', 'examples/main.typ', 'a/domain.typ']);
});

// M4 review: the palette doesn't open over another dialog, such as the conflict dialog, which waits for
// an answer before a save. The palette is loaded first, so it would open at once; had it opened over
// Help, Escape would close the palette and leave Help open.
test('palette shortcuts do nothing while another dialog is open', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await press(page, 'F1');
  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();
  const help = page.getByTestId('dialog-help');
  for (const keys of ['F1', 'ControlOrMeta+Shift+P', 'ControlOrMeta+P', 'ControlOrMeta+Shift+F']) {
    await page.locator('#btn-help').click();
    await expect(help).toBeVisible();
    await page.keyboard.press(keys);
    await page.keyboard.press('Escape');
    await expect(help, keys).toBeHidden();
    await expect(palette(page), keys).toBeHidden();
  }
});

test('find in project lists hits', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main\nLorem here', 'notes.typ': 'one\ntwo\nlorem ipsum' });
  await press(page, 'ControlOrMeta+Shift+F');
  await page.keyboard.type('lorem');
  const groups = palette(page).getByRole('group');
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0)).toHaveAccessibleName('main.typ');
  await expect(groups.nth(1)).toHaveAccessibleName('notes.typ');
  await groups.nth(1).getByRole('option').click();
  await expect(palette(page)).toBeHidden();
  await expect(activeTab(page)).toHaveAttribute('data-path', 'notes.typ');
  await expect(page.getByTestId('status-cursor')).toHaveText('Ln 3, Col 1');
});

test('F1 opens the palette', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await press(page, 'F1');
  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();
});

test('the palette lists the registered commands and passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await press(page, 'F1');
  for (const title of ['Compile now', 'Export PDF', 'Export project as zip', 'New file', 'New folder', 'Import files…', 'Import zip…', 'Templates…', 'Settings…', 'Storage…', 'Trash…', 'History of this file…', 'Toggle Explorer', 'Make available offline', 'Copy diagnostic info', 'Insert symbol…']) {
    await expect(options(page).filter({ hasText: title }).first()).toBeAttached();
  }
  await page.keyboard.press('ArrowDown');
  await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  const results = await new AxeBuilder({ page }).include('[data-testid="dialog-palette"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});

// M4-T11: each M4 feature can be found and run from the palette. Live folders need Chromium (M4-T09).
const M4_COMMANDS = ['Show completions', 'Insert symbol…', 'Show outline', 'Quick open…', 'Find in project…', 'Format document', 'Toggle spellcheck', 'Export pages as PNG or SVG…', 'Present', 'Invert pages', 'Copy share link', 'Help and keyboard shortcuts'];
const command = (page: Page, title: string) => options(page).filter({ has: page.locator('.palette-label').getByText(title, { exact: true }) });
// Quick open… and Find in project… open the palette again, so whether it closed is checked per test.
async function runCommand(page: Page, title: string): Promise<void> {
  await press(page, 'F1');
  await page.keyboard.type(title.replace('…', ''));
  await command(page, title).click();
}

test('every M4 feature has a palette command', async ({ page, browserName }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await press(page, 'F1');
  for (const title of [...M4_COMMANDS, ...(browserName === 'chromium' ? ['Open folder (live)…'] : [])]) {
    await expect(command(page, title)).toHaveCount(1);
  }
});

test('Quick open… and Find in project… open their palette modes', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'chapters/a.typ': 'lorem' });
  await runCommand(page, 'Quick open…');
  await expect(palette(page)).toHaveAttribute('aria-label', 'Quick open');
  await expect(palette(page).getByRole('combobox')).toHaveAttribute('placeholder', 'Type a file name');
  await expect(options(page).filter({ hasText: 'chapters/a.typ' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await runCommand(page, 'Find in project…');
  await expect(palette(page)).toHaveAttribute('aria-label', 'Find in project');
  await expect(palette(page).getByRole('combobox')).toHaveAttribute('placeholder', 'Search the project');
  await page.keyboard.type('lorem');
  await expect(palette(page).getByRole('group', { name: 'chapters/a.typ' })).toBeVisible();
});

test('Show outline brings back a closed Explorer on its Outline', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Intro\n== Method' });
  const explorer = page.getByTestId('card-explorer');
  if (await explorer.isVisible()) await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(explorer).toBeHidden();
  await runCommand(page, 'Show outline');
  await expect(palette(page)).toBeHidden();
  await expect(explorer).toBeVisible();
  await expect(page.getByTestId('explorer-mode-outline')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#explorer-pane-outline')).toContainText('Method');
});

test('Toggle spellcheck and Show completions act on the editor', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main\n' });
  const content = page.locator('.cm-content');
  await expect(content).toHaveAttribute('spellcheck', 'false');
  await runCommand(page, 'Toggle spellcheck');
  await expect(content).toHaveAttribute('spellcheck', 'true');
  await content.click();
  await page.keyboard.press('ControlOrMeta+End');
  await runCommand(page, 'Show completions');
  await expect(page.locator('.cm-tooltip-autocomplete')).toBeVisible();
  await expect(content).toBeFocused();
});

test('Insert symbol… from the palette opens the symbol picker', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await press(page, 'F1');
  await page.keyboard.type('insert symbol');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dialog-symbols')).toBeVisible();
});

// Only Chromium lets a test grant clipboard access.
test('Copy diagnostic info puts versions and the browser on the clipboard', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only in Playwright');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWith(page, { 'main.typ': '= Main' });
  await press(page, 'F1');
  await page.keyboard.type('copy diagnostic');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.diagnosticCopied);
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const lines = text.split('\n');
  expect(lines[0]).toMatch(/^Mudrak \d+\.\d+\.\d+$/);
  expect(lines.slice(1, 3)).toEqual(['Typst 0.15.1', 'typst.ts 0.8.0-rc4']);
  expect(lines[3]).toMatch(/^Browser: Mozilla\/5\.0 /);
  expect(lines[4]).toBe('Last error: none');
});
