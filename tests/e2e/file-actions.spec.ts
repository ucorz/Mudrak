import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { item, openWith, recordDownloadTypes, storedFiles } from '../support/projects';

// File, folder and project actions in the Explorer (spec §7.1, M2-T07).
test.describe.configure({ timeout: 120_000 });

const FILES = { 'main.typ': '= Main doc', 'other.typ': '= Other doc', 'ch/intro.typ': '= Intro' };
const dock = (page: Page) => page.getByTestId('dock-message');
async function contextAction(page: Page, path: string, label: string) {
  await item(page, path).click({ button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: label, exact: true }).click();
}
async function projectAction(page: Page, label: string) {
  await page.getByRole('button', { name: 'Project actions' }).click();
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

test('new file', async ({ page }) => {
  await openWith(page, FILES);
  await page.getByTestId('btn-new-file').click();
  const name = page.getByRole('textbox', { name: 'New file name' });
  await expect(name).toBeFocused();
  await name.fill('notes.typ');
  await name.press('Enter');
  await expect(item(page, 'notes.typ')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.cm-content')).toHaveText('');
  expect((await storedFiles(page))['notes.typ']).toBe('');
});

test('new folder', async ({ page }) => {
  await openWith(page, FILES);
  await page.getByTestId('btn-new-folder').click();
  const name = page.getByRole('textbox', { name: 'New folder name' });
  await name.fill('figures');
  await name.press('Enter');
  await expect(item(page, 'figures')).toHaveAttribute('aria-expanded', 'false');
});

test('invalid and taken names are refused, and Escape cancels', async ({ page }) => {
  await openWith(page, FILES);
  await page.getByTestId('btn-new-file').click();
  const name = page.getByRole('textbox', { name: 'New file name' });
  await name.fill('main.typ');
  await name.press('Enter');
  await expect(dock(page)).toHaveText(MSG.nameTaken);
  await name.fill('a/b.typ');
  await name.press('Enter');
  await expect(dock(page)).toHaveText(MSG.nameInvalid);
  await name.press('Escape');
  await expect(name).toHaveCount(0);
  expect(Object.keys(await storedFiles(page)).sort()).toEqual(['ch/intro.typ', 'main.typ', 'other.typ']);
});

test('rename with F2', async ({ page }) => {
  await openWith(page, FILES);
  await item(page, 'other.typ').focus();
  await page.keyboard.press('F2');
  const name = page.getByRole('textbox', { name: 'Rename' });
  await expect(name).toHaveValue('other.typ');
  await name.fill('renamed.typ');
  await name.press('Enter');
  await expect(item(page, 'renamed.typ')).toBeVisible();
  await expect(item(page, 'other.typ')).toHaveCount(0);
  expect((await storedFiles(page))['renamed.typ']).toBe('= Other doc');
});

test('delete moves to trash', async ({ page }) => {
  await openWith(page, FILES);
  await contextAction(page, 'other.typ', 'Delete');
  await expect(item(page, 'other.typ')).toHaveCount(0);
  await expect(dock(page)).toContainText(MSG.movedToTrash('other.typ'));
  await dock(page).getByRole('button', { name: 'Undo' }).click();
  await expect(item(page, 'other.typ')).toBeVisible();
  expect((await storedFiles(page))['other.typ']).toBe('= Other doc');
});

// WebKit hit-tested the preview's text layer (HTML inside each page's SVG) through the dock below it,
// so with a long document the dock's buttons didn't get the mouse (M1's Reload). No `force` here.
test('dock buttons take clicks over a long preview', async ({ page }) => {
  await openWith(page, { 'main.typ': '#lorem(3000)', 'other.typ': '= Other doc' });
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await contextAction(page, 'other.typ', 'Delete');
  await expect(dock(page)).toContainText(MSG.movedToTrash('other.typ'));
  await dock(page).getByRole('button', { name: 'Undo' }).click({ timeout: 10_000 });
  await expect(item(page, 'other.typ')).toBeVisible();
});

test('duplicate', async ({ page }) => {
  await openWith(page, FILES);
  await contextAction(page, 'other.typ', 'Duplicate');
  await expect(item(page, 'other copy.typ')).toBeVisible();
  expect((await storedFiles(page))['other copy.typ']).toBe('= Other doc');
});

test('set as main file', async ({ page }) => {
  await openWith(page, FILES);
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await contextAction(page, 'other.typ', 'Set as main file');
  await expect(item(page, 'other.typ').locator('.tree-tag')).toHaveText('main');
  await expect(item(page, 'main.typ').locator('.tree-tag')).toHaveCount(0);
  await expect(page.getByTestId('preview')).toContainText('Other doc', { timeout: 30_000 });
});

test('download a file', async ({ page }) => {
  await openWith(page, FILES);
  const types = await recordDownloadTypes(page);
  const downloading = page.waitForEvent('download');
  await contextAction(page, 'other.typ', 'Download');
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('other.typ');
  expect(readFileSync(await download.path(), 'utf8')).toBe('= Other doc');
  expect(await types()).toEqual(['application/octet-stream']);
});

test('drag a file into a folder', async ({ page }) => {
  await openWith(page, FILES);
  await item(page, 'other.typ').dragTo(item(page, 'ch'));
  await expect(item(page, 'other.typ')).toHaveCount(0);
  await expect.poll(async () => Object.keys(await storedFiles(page)).sort()).toEqual(['ch/intro.typ', 'ch/other.typ', 'main.typ']);
});

test('deleting the main file asks for a new one', async ({ page }) => {
  await openWith(page, FILES);
  await contextAction(page, 'main.typ', 'Delete');
  await expect(dock(page)).toContainText(MSG.mainFileDeleted);
  await expect(item(page, 'main.typ')).toHaveCount(0);
  await contextAction(page, 'other.typ', 'Set as main file');
  await expect(item(page, 'other.typ').locator('.tree-tag')).toHaveText('main');
  await expect(page.getByTestId('preview')).toContainText('Other doc', { timeout: 30_000 });
});

test('project menu renames, duplicates and deletes', async ({ page }) => {
  await openWith(page, FILES, 'Paper');
  const switcher = page.getByTestId('project-switcher');
  await projectAction(page, 'Rename project');
  const name = page.getByRole('textbox', { name: 'Project name' });
  await name.fill('Renamed');
  await name.press('Enter');
  await expect(switcher).toHaveText('Renamed');
  await projectAction(page, 'Duplicate project');
  await expect(switcher).toHaveText('Renamed copy');
  await projectAction(page, 'Delete project');
  await expect(switcher).toHaveText('Renamed');
  await projectAction(page, 'Delete project');
  await expect(switcher).toHaveText('Academic Paper');
  await projectAction(page, 'Delete project');
  await expect(switcher).toHaveText('Untitled');
  await expect(page.locator('.cm-content')).toHaveText('= Untitled');
});
