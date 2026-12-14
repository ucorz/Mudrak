import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../support/csp';
import { addProject, item, openWith, storedFiles } from '../support/projects';

// The Explorer (spec §10, M2-T06): the project switcher and the file tree (ARIA tree pattern).
test.describe.configure({ timeout: 120_000 });

// Import, Export and Install each draw their own picture; Import used to draw Export's arrow (M6-U5).
// Each icon is reduced to its sorted subpaths and shapes, so a path split or reordered into other
// subpaths still counts as the same picture (the same picture drawn with other elements would not).
test('import, export and install have different icons', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('btn-export')).toBeVisible();
  const shape = (selector: string) => page.locator(selector).first().evaluate(svg => {
    const parts: string[] = [];
    for (const el of svg.querySelectorAll('path, polyline, line, rect, circle')) {
      if (el.tagName === 'path') parts.push(...(el.getAttribute('d') ?? '').split(/(?=M)/).map(s => s.trim()));
      else parts.push(el.outerHTML.replace(/\s+/g, ' '));
    }
    return parts.filter(Boolean).sort().join('|');
  });
  const icons = [await shape('[data-testid="btn-import"] svg'), await shape('[data-testid="btn-export"] svg'), await shape('#btn-install svg')];
  expect(icons[0]).not.toBe(icons[1]);
  expect(new Set(icons).size).toBe(3);
});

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
  expect(await storedFiles(page)).toEqual({ 'ch/intro.typ': '= Intro and more', 'main.typ': '= Main' });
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

// New project asks how to start (M6-U7): a blank project or one of the templates, in one dialog.
test('New project offers a blank project or a template', async ({ page }) => {
  await openWith(page, { 'main.typ': '= First project' }, 'First');
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
  const dialog = page.getByTestId('dialog-templates');
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText('New project');
  const cards = dialog.locator('.template-card');
  await expect(cards).toHaveCount(7);
  await expect(cards.first()).toContainText('Blank project');
  await expect(cards.first()).toContainText('A main.typ with just a title');
  await dialog.getByRole('button', { name: 'Create Blank project' }).click();
  await expect(page.getByTestId('project-switcher')).toContainText('Untitled');
  await expect(page.getByTestId('editor')).toContainText('= Untitled');
  // The palette has it too.
  await page.keyboard.press('ControlOrMeta+Shift+P');
  await expect(page.getByTestId('dialog-palette').getByRole('combobox')).toBeFocused();
  await page.keyboard.type('new project');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dialog-templates')).toBeVisible();
});

// The template list arrives after the dialog opens (review of M6-U7). The service worker is kept out,
// so the test holds back or breaks templates/index.json itself.
test.describe('New project while the templates load', () => {
  test.use({ serviceWorkers: 'block' });

  test('focus on the blank project survives the templates arriving', async ({ page, browserName }) => {
    await openWith(page, { 'main.typ': '= First project' }, 'First');
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/templates/index.json', async route => {
      await held;
      await route.continue();
    });
    await page.getByTestId('project-switcher').click();
    await page.getByRole('menuitem', { name: 'New project' }).click();
    const dialog = page.getByTestId('dialog-templates');
    const blank = dialog.getByRole('button', { name: 'Create Blank project' });
    await expect(dialog.locator('.template-card')).toHaveCount(1);
    // The alert line is there and empty until something fails: a live region that appears with its
    // text may go unannounced.
    await expect(dialog.getByRole('alert')).toHaveText('');
    for (let i = 0; i < 5 && !(await blank.evaluate(el => el === document.activeElement)); i += 1) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    }
    await expect(blank).toBeFocused();
    release();
    await expect(dialog.locator('.template-card')).toHaveCount(7);
    await expect(blank).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('project-switcher')).toContainText('Untitled');
  });

  test('a failed template list says so in the dialog, and Blank still works', async ({ page }) => {
    await openWith(page, { 'main.typ': '= First project' }, 'First');
    await page.route('**/templates/index.json', route => route.fulfill({ status: 404, body: '' }));
    await page.getByTestId('project-switcher').click();
    await page.getByRole('menuitem', { name: 'New project' }).click();
    const dialog = page.getByTestId('dialog-templates');
    await expect(dialog.getByRole('alert')).toHaveText('Templates not found (HTTP 404).');
    await expect(dialog.locator('.template-card')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Create Blank project' }).click();
    await expect(page.getByTestId('project-switcher')).toContainText('Untitled');
  });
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

// The header's theme toggle styles `.switcher` (chrome.css); the project switcher must not take
// that 58 px width, which cut every name down to a letter.
test('the switcher shows a short project name in full', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' }, 'Resume/CV');
  const name = page.getByTestId('project-switcher').locator('.switcher-name');
  await expect(name).toHaveText('Resume/CV');
  expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
