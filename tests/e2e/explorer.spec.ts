import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import type { ProjectStore } from '../../src/storage/project-store';
import { expect, test } from '../support/csp';

// The Explorer (spec §10, M2-T06): the project switcher and the file tree (ARIA tree pattern).
test.describe.configure({ timeout: 120_000 });

type Hook = { store: ProjectStore; booted: Promise<void> };
const item = (page: Page, path: string) => page.locator(`[data-testid="tree-item"][data-path="${path}"]`);

// Stores a project through the test hook, makes it the current one and reloads into it.
async function addProject(page: Page, name: string, files: Record<string, string>, folders: string[] = [], open = true) {
  await page.evaluate(async ({ name, files, folders, key, open }) => {
    // Read again after `booted`: each handle the app adds replaces window.__mudrak.
    await (window as unknown as { __mudrak: Hook }).__mudrak.booted;
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    const project = await hook.store.createProject({
      name, origin: 'new', mainFile: 'main.typ', folders, files: Object.entries(files).map(([path, text]) => ({ path, text })),
    });
    if (open) localStorage.setItem(key, project.id);
  }, { name, files, folders, key: SETTINGS_KEYS.currentProject, open });
  if (open) {
    await page.reload();
    await expect(item(page, 'main.typ')).toBeVisible();
  }
}

async function openWith(page: Page, files: Record<string, string>, name = 'Test', folders: string[] = []) {
  await page.goto('./?e2e=1');
  await addProject(page, name, files, folders);
}

test('tree uses ARIA roles', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'ch/intro.typ': '= Intro' });
  const tree = page.getByRole('tree');
  await expect(tree.getByRole('treeitem')).toHaveCount(2);
  await expect(item(page, 'ch')).toHaveAttribute('aria-expanded', 'false');
  await expect(item(page, 'ch')).toHaveAttribute('aria-level', '1');
  await expect(item(page, 'main.typ')).toHaveAttribute('aria-level', '1');
  await expect(item(page, 'main.typ')).not.toHaveAttribute('aria-expanded');
});

test('keyboard navigation', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'ch/intro.typ': '= Intro' });
  await item(page, 'ch').focus();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'main.typ')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(item(page, 'ch')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'ch')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'ch/intro.typ')).toBeFocused();
  await expect(item(page, 'ch/intro.typ')).toHaveAttribute('aria-level', '2');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('editor')).toContainText('= Intro');
  await expect(item(page, 'ch/intro.typ')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Shift+Tab');
  await item(page, 'ch').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(item(page, 'ch')).toHaveAttribute('aria-expanded', 'false');
});

test('edits go to the open file', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'ch/intro.typ': '= Intro' });
  await item(page, 'ch').click();
  await item(page, 'ch/intro.typ').click();
  await expect(page.getByTestId('editor')).toContainText('= Intro');
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' and more');
  await expect(page.getByTestId('status-save')).toHaveText('Saved locally');
  const saved = await page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    const id = localStorage.getItem('mudrak:v1:currentProject') ?? '';
    return [(await hook.store.readFile(id, 'ch/intro.typ'))?.text, (await hook.store.readFile(id, 'main.typ'))?.text];
  });
  expect(saved).toEqual(['= Intro and more', '= Main']);
});

test('main file shows the main tag', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'other.typ': '= Other' });
  await expect(item(page, 'main.typ').locator('.tree-tag')).toHaveText('main');
  await expect(item(page, 'other.typ').locator('.tree-tag')).toHaveCount(0);
});

test('project switcher switches projects', async ({ page }) => {
  await openWith(page, { 'main.typ': '= First project' }, 'First');
  await addProject(page, 'Second', { 'main.typ': '= Second project' }, [], false);
  await page.getByTestId('project-switcher').click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitemradio', { name: 'First' })).toHaveAttribute('aria-checked', 'true');
  await menu.getByRole('menuitemradio', { name: 'Second' }).click();
  await expect(page.getByTestId('editor')).toContainText('= Second project');
  await expect(page.getByTestId('project-switcher')).toContainText('Second');
});

test('New project opens an Untitled project', async ({ page }) => {
  await openWith(page, { 'main.typ': '= First project' }, 'First');
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
  await expect(page.getByTestId('project-switcher')).toContainText('Untitled');
  await expect(page.getByTestId('editor')).toContainText('= Untitled');
});

test('the switcher menu works from the keyboard', async ({ page }) => {
  await openWith(page, { 'main.typ': '= First project' }, 'First');
  await page.getByTestId('project-switcher').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemradio', { name: 'First' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(page.getByTestId('project-switcher')).toBeFocused();
});

test('the Explorer passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'ch/intro.typ': '= Intro' });
  await item(page, 'ch').click();
  const scan = () => new AxeBuilder({ page }).include('[data-testid="card-explorer"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect((await scan()).violations).toEqual([]);
  await page.getByTestId('project-switcher').click();
  await expect(page.getByRole('menu')).toBeVisible();
  expect((await scan()).violations).toEqual([]);
});
