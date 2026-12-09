import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { item, openWith, storedFiles } from '../support/projects';

// Local history and Trash (spec §9.3).
// The main editor; the History diff has CodeMirror views of its own.
const editor = (page: Page) => page.getByTestId('editor');

async function typeAtEnd(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(text);
}

test('restore an older version', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await typeAtEnd(page, ' one');
  await page.keyboard.press('ControlOrMeta+S');
  await expect.poll(async () => (await storedFiles(page))['main.typ']).toBe('= Main one');
  await typeAtEnd(page, ' two');
  await expect(editor(page)).toHaveText('= Main one two');
  await page.getByRole('button', { name: 'History' }).click();
  const dialog = page.getByTestId('dialog-history');
  const saved = dialog.getByRole('option', { name: /Saved/ });
  await expect(saved).toHaveCount(1);
  await saved.click();
  // The diff shows the version beside the current text, read-only.
  await expect(dialog.locator('.cm-mergeView')).toContainText('= Main one two');
  await dialog.getByRole('button', { name: 'Restore this version' }).click();
  await expect(dialog).toBeHidden();
  await expect(editor(page)).toHaveText('= Main one');
  await expect.poll(async () => (await storedFiles(page))['main.typ']).toBe('= Main one');
  await page.getByRole('button', { name: 'History' }).click();
  await expect(dialog.getByRole('option', { name: /Before restore/ })).toHaveCount(1);
});

test('trash dialog restores a deleted file', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'other.typ': '= Other' });
  await item(page, 'other.typ').click({ button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await expect(item(page, 'other.typ')).toHaveCount(0);
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Trash…' }).click();
  const dialog = page.getByTestId('dialog-trash');
  const row = dialog.getByRole('listitem').filter({ hasText: 'other.typ' });
  // Each button names its item (review M2-R).
  await row.getByRole('button', { name: 'Restore other.typ' }).click();
  await expect(item(page, 'other.typ')).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await storedFiles(page))['other.typ']).toBe('= Other');
});

test('delete forever empties a trashed file for good', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'other.typ': '= Other' });
  await item(page, 'other.typ').click({ button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Trash…' }).click();
  const dialog = page.getByTestId('dialog-trash');
  await dialog.getByRole('listitem').filter({ hasText: 'other.typ' }).getByRole('button', { name: 'Delete forever' }).click();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'other.typ' })).toHaveCount(0);
  await expect(dialog).toContainText('Trash is empty');
});
