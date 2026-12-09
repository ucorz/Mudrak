import type { Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { addProject, openWith } from '../support/projects';

// One editing tab per project (spec §8.5): a second tab on the same project is read-only until it
// takes over with "Edit here instead"; project changes reach the other tabs.
const banner = (page: Page) => page.getByTestId('banner-other-tab');
const editor = (page: Page) => page.locator('.cm-content');

async function secondTab(page: Page): Promise<Page> {
  const second = await page.context().newPage();
  await second.goto('./?e2e=1');
  await expect(second.getByTestId('project-switcher')).toHaveText('Test');
  return second;
}

test('second tab is read-only', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const second = await secondTab(page);
  await expect(banner(second)).toContainText(MSG.otherTab);
  await expect(banner(page)).toHaveCount(0);
  await editor(second).click();
  await second.keyboard.type('typed');
  await expect(editor(second)).toHaveText('= Main');
  await expect(second.getByTestId('btn-new-file')).toHaveCount(0);
  // The first tab still edits.
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' here');
  await expect(editor(page)).toHaveText('= Main here');
});

test('edit here instead moves the lock', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' first');
  const second = await secondTab(page);
  await banner(second).getByRole('button', { name: 'Edit here instead' }).click();
  // The first tab saved its last keystrokes, so the second one starts from them.
  await expect(editor(second)).toHaveText('= Main first');
  await expect(banner(second)).toHaveCount(0);
  await expect(banner(page)).toContainText(MSG.otherTab);
  await editor(second).click();
  await second.keyboard.press('ControlOrMeta+End');
  await second.keyboard.type(' second');
  await expect(editor(second)).toHaveText('= Main first second');
});

test('project list syncs across tabs', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const second = await secondTab(page);
  await page.getByRole('button', { name: 'Project actions' }).click();
  await page.getByRole('menuitem', { name: 'Rename project', exact: true }).click();
  const name = page.getByRole('textbox', { name: 'Project name' });
  await name.fill('Renamed');
  await name.press('Enter');
  await expect(page.getByTestId('project-switcher')).toHaveText('Renamed');
  await expect(second.getByTestId('project-switcher')).toHaveText('Renamed');
});

// Review M2-R: the switcher read the shared "current project" setting, so a tab showed (and checked)
// whichever project another tab had opened last.
test('each tab shows its own project in the switcher', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const second = await page.context().newPage();
  await second.goto('./?e2e=1');
  await addProject(second, 'Other', { 'main.typ': '= Other' });
  await expect(second.getByTestId('project-switcher')).toHaveText('Other');
  await page.getByTestId('project-switcher').click();
  await expect(page.getByRole('menuitemradio', { name: 'Other' })).toBeVisible();
  await expect(page.getByRole('menuitemradio', { name: 'Test' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('project-switcher')).toHaveText('Test');
});

// Review M2-R: the read-only tab could empty the Trash, breaking the editing tab's Undo.
test('the read-only tab has no Empty trash', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const second = await secondTab(page);
  await second.getByTestId('project-switcher').click();
  await second.getByRole('menuitem', { name: 'Storage…' }).click();
  await expect(second.getByTestId('dialog-storage')).toContainText('Mudrak:');
  await expect(second.getByTestId('dialog-storage').getByRole('button', { name: 'Empty trash' })).toHaveCount(0);
});
