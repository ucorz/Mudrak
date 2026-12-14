import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { item, openWith } from '../support/projects';

// M2 release (spec §17 "axe clean"): every M2 dialog, open and filled in, passes axe (WCAG 2 A and AA).
test.describe.configure({ timeout: 120_000 });

async function expectClean(page: Page, testid: string) {
  const dialog = page.getByTestId(testid);
  await expect(dialog).toBeVisible();
  const results = await new AxeBuilder({ page }).include(`[data-testid="${testid}"]`).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
}
async function switcherAction(page: Page, label: string) {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: label }).click();
}
async function importFiles(page: Page, files: { name: string; text: string }[]) {
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-files').click();
  await (await chooser).setFiles(files.map(f => ({ name: f.name, mimeType: 'text/plain', buffer: Buffer.from(f.text) })));
}

test('the export dialog passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.getByTestId('btn-export').click();
  await expectClean(page, 'dialog-export');
});

test('the import report and name-conflict dialogs pass axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'a.typ': 'old' });
  await importFiles(page, [{ name: 'a.typ', text: 'new' }, { name: 'b.typ', text: 'b' }, { name: '.DS_Store', text: 'x' }]);
  await expectClean(page, 'dialog-name-conflict');
  await page.getByTestId('dialog-name-conflict').getByRole('button', { name: 'Keep both' }).click();
  await expect(page.getByTestId('dialog-import-report')).toContainText('Skipped 1');
  await expectClean(page, 'dialog-import-report');
});

test('the templates dialog passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.getByTestId('btn-templates').click();
  // A blank project first (M6-U7), then the six templates.
  await expect(page.getByTestId('dialog-templates').locator('.template-card')).toHaveCount(7);
  await expectClean(page, 'dialog-templates');
});

test('the history dialog passes axe, with a diff shown', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' one');
  await page.keyboard.press('ControlOrMeta+S');
  await page.keyboard.type(' two');
  await page.getByRole('button', { name: 'History' }).click();
  await page.getByTestId('dialog-history').getByRole('option').first().click();
  await expect(page.getByTestId('dialog-history').locator('.cm-mergeView')).toBeVisible();
  await expectClean(page, 'dialog-history');
});

test('the trash and storage dialogs pass axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'other.typ': '= Other' });
  await item(page, 'other.typ').click({ button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await switcherAction(page, 'Trash…');
  await expect(page.getByTestId('dialog-trash')).toContainText('other.typ');
  await expectClean(page, 'dialog-trash');
  await page.getByTestId('dialog-trash').getByRole('button', { name: 'Close' }).click();
  await switcherAction(page, 'Storage…');
  await expect(page.getByTestId('dialog-storage')).toContainText('Mudrak:');
  await expectClean(page, 'dialog-storage');
});

// Review M2-R: the empty state sat inside the listbox as an item axe rejects.
test('the history dialog passes axe with no versions yet', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('dialog-history')).toContainText('No versions yet');
  await expectClean(page, 'dialog-history');
});

test('the settings dialog passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await switcherAction(page, 'Settings…');
  await expect(page.getByTestId('dialog-settings')).toContainText('Download packages automatically');
  await expectClean(page, 'dialog-settings');
});

test('the fonts dialog passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await switcherAction(page, 'Settings…');
  await page.getByTestId('dialog-settings').getByRole('button', { name: 'Open fonts…' }).click();
  await expect(page.getByTestId('font-pack-emoji')).toContainText('Not downloaded');
  await expectClean(page, 'dialog-fonts');
});
