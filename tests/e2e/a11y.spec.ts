import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { colorsOf, contrastRatio } from '../support/contrast';
import { expect, test } from '../support/csp';
import { openSync, pill, syncedProject } from '../support/drive-ui';
import { createFakeDrive } from '../support/fake-drive';
import { openWith, storedFiles } from '../support/projects';

// The accessibility pass (spec §10 Accessibility, M6-T04): axe in every state and dialog, in light and
// dark, contrast, the keyboard alone, focus in dialogs, live regions and reduced motion.
test.describe.configure({ timeout: 180_000 });

const FILES = { 'main.typ': '= Paper\n\nSome text.', 'a.typ': 'old' };
type Scheme = 'light' | 'dark';

async function axeClean(page: Page, scope?: string) {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
  const results = await (scope ? builder.include(scope) : builder).analyze();
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`), scope ?? 'page').toEqual([]);
}
async function open(page: Page, scheme: Scheme, files: Record<string, string> = FILES) {
  await page.emulateMedia({ colorScheme: scheme });
  await openWith(page, files);
  await expect(page.locator('html')).toHaveAttribute('data-scheme', scheme);
}
async function menu(page: Page, label: string) {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: label }).click();
}
async function closeDialogs(page: Page) {
  for (let i = 0; i < 3 && (await page.locator('dialog[open]').count()) > 0; i += 1) await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
}
async function importFiles(page: Page, files: { name: string; text: string }[]) {
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-files').click();
  await (await chooser).setFiles(files.map(f => ({ name: f.name, mimeType: 'text/plain', buffer: Buffer.from(f.text) })));
}

// Each dialog the app has, opened the way a person opens it.
const DIALOGS: [string, (page: Page) => Promise<unknown>][] = [
  ['dialog-export', page => page.getByTestId('btn-export').click()],
  ['dialog-templates', page => page.getByTestId('btn-templates').click()],
  ['dialog-help', page => page.locator('#btn-help').click()],
  ['dialog-settings', page => menu(page, 'Settings…')],
  ['dialog-fonts', async page => {
    await menu(page, 'Settings…');
    await page.getByTestId('dialog-settings').getByRole('button', { name: 'Open fonts…' }).click();
  }],
  ['dialog-storage', page => menu(page, 'Storage…')],
  ['dialog-trash', page => menu(page, 'Trash…')],
  ['dialog-palette', page => page.keyboard.press('ControlOrMeta+Shift+P')],
  ['dialog-symbols', page => page.getByRole('button', { name: 'Insert symbol' }).click()],
  ['dialog-history', page => page.getByRole('button', { name: 'History' }).click()],
  ['dialog-backups', async page => {
    await openSync(page);
    await page.getByTestId('btn-backup').click();
  }],
];

for (const scheme of ['light', 'dark'] as Scheme[]) {
  test(`axe: the workspace, an error and every dialog, ${scheme}`, async ({ page }) => {
    await open(page, scheme);
    await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 90_000 });
    await axeClean(page);
    await page.getByTestId('editor').click();
    await page.keyboard.press('ControlOrMeta+Home');
    await page.keyboard.type('#let x =\n');
    await expect(page.getByTestId('diagnostics-summary')).toHaveText('1 error');
    await axeClean(page);
    await importFiles(page, [{ name: 'a.typ', text: 'new' }, { name: '.DS_Store', text: 'x' }]);
    await expect(page.getByTestId('dialog-name-conflict')).toBeVisible();
    await axeClean(page, '[data-testid="dialog-name-conflict"]');
    await page.getByTestId('dialog-name-conflict').getByRole('button', { name: 'Keep both' }).click();
    await expect(page.getByTestId('dialog-import-report')).toBeVisible();
    await axeClean(page, '[data-testid="dialog-import-report"]');
    await closeDialogs(page);
    for (const [id, openDialog] of DIALOGS) {
      await openDialog(page);
      await expect(page.getByTestId(id)).toBeVisible();
      await axeClean(page, `[data-testid="${id}"]`);
      await closeDialogs(page);
    }
  });

  test(`axe: a Drive conflict and the phone layout, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const fake = createFakeDrive();
    await syncedProject(page, fake);
    const main = fake.files().find(f => f.name === 'main.typ')!;
    fake.editRemote(main.id, new TextEncoder().encode('= Hello from Drive'));
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' here');
    await page.getByTestId('btn-sync-now').click();
    await expect(page.getByTestId('dialog-conflicts').locator('.cm-mergeView')).toBeVisible();
    await axeClean(page, '[data-testid="dialog-conflicts"]');
    // The conflict dialog waits for an answer (Escape doesn't close it, M5-T07).
    await page.getByTestId('dialog-conflicts').getByRole('button', { name: 'Keep both' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await axeClean(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('phone-tab-editor')).toBeVisible();
    await axeClean(page);
  });
}

// Text needs 4.5:1 and a control's edge 3:1 against what is under it (WCAG 1.4.3 and 1.4.11).
test('contrast in both schemes', async ({ page }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  await expect(pill(page)).toHaveText(MSG.sync.synced);
  // Back to the file tree: a hidden element's colours say nothing (WebKit doesn't even update them).
  await page.getByTestId('explorer-mode-files').click();
  await expect(page.getByTestId('tree-item').first()).toBeVisible();
  for (const scheme of ['light', 'dark'] as Scheme[]) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('html')).toHaveAttribute('data-scheme', scheme);
    // The colours fade between schemes, and WebKit starts some fades late: measure once none runs.
    await expect.poll(() => page.evaluate(() => document.getAnimations().length), { timeout: 10_000 }).toBe(0);
    const text = async (name: string, target: Locator) => {
      const c = await colorsOf(target);
      expect(contrastRatio(c.color, c.layers), `${scheme} ${name} text`).toBeGreaterThanOrEqual(4.5);
    };
    await text('body', page.locator('.cm-line').first());
    await text('explorer', page.getByTestId('tree-item').first());
    await text('muted', page.getByTestId('status-cursor'));
    await text('sync pill', pill(page));
    await text('accent button', page.getByTestId('btn-export'));
    await text('link', page.locator('.site-header a').first());
    const accent = await colorsOf(page.getByTestId('btn-export'));
    expect(contrastRatio(accent.background, accent.under), `${scheme} accent button edge`).toBeGreaterThanOrEqual(3);
    const edge = await colorsOf(pill(page));
    expect(contrastRatio(edge.border, edge.under), `${scheme} sync pill edge`).toBeGreaterThanOrEqual(3);
  }
});

// Tab until the element is focused, as someone without a mouse does. Safari's Tab visits only form
// fields; its keyboard users reach buttons and links with Option+Tab, and WebKit here does the same.
const tabKey = (browser: string) => (browser === 'webkit' ? 'Alt+Tab' : 'Tab');
async function tabTo(page: Page, target: Locator, key: string, limit = 60) {
  for (let i = 0; i < limit; i += 1) {
    if (await target.evaluate(el => el === document.activeElement || el.contains(document.activeElement))) return;
    await page.keyboard.press(key);
  }
  throw new Error('never reached with Tab');
}

test('keyboard-only flow', async ({ page, browserName }) => {
  await openWith(page, { 'main.typ': '= First' }, 'First');
  await tabTo(page, page.getByTestId('project-switcher'), tabKey(browserName));
  await page.keyboard.press('Enter');
  const newProject = page.getByRole('menuitem', { name: 'New project' });
  for (let i = 0; i < 20 && !(await newProject.evaluate(el => el === document.activeElement)); i += 1) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  // New project asks how to start (M6-U7): the blank project, from the keyboard.
  await tabTo(page, page.getByRole('button', { name: 'Create Blank project' }), tabKey(browserName));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('project-switcher')).toContainText('Untitled');
  await tabTo(page, page.getByTestId('btn-new-file'), tabKey(browserName));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'New file name' })).toBeFocused();
  await page.keyboard.type('notes.typ');
  await page.keyboard.press('Enter');
  // The new file opens with the cursor in it (within about 30 ms), as a person sees before typing.
  await expect(page.getByTestId('editor-tab').and(page.locator('[aria-selected="true"]'))).toContainText('notes.typ');
  await tabTo(page, page.locator('.cm-content'), tabKey(browserName));
  await page.keyboard.type('Typed without a mouse.');
  await expect.poll(async () => (await storedFiles(page))['notes.typ']).toBe('Typed without a mouse.');
  await page.keyboard.press('ControlOrMeta+Enter');
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+E');
  expect((await downloading).suggestedFilename()).toMatch(/\.pdf$/);
});

test('dialogs trap and return focus', async ({ page, browserName }) => {
  await openWith(page, FILES);
  const buttons: [string, Locator][] = [
    ['dialog-export', page.getByTestId('btn-export')],
    ['dialog-templates', page.getByTestId('btn-templates')],
    ['dialog-help', page.locator('#btn-help')],
    ['dialog-symbols', page.getByRole('button', { name: 'Insert symbol' })],
    ['dialog-history', page.getByRole('button', { name: 'History' })],
  ];
  await openSync(page);
  buttons.push(['dialog-backups', page.getByTestId('btn-backup')]);
  for (const [id, button] of buttons) {
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByTestId(id);
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press(i % 4 === 3 ? `Shift+${tabKey(browserName)}` : tabKey(browserName));
      expect(await dialog.evaluate(el => el.contains(document.activeElement)), `${id}: Tab ${i + 1} stays inside`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button, `${id}: focus returns`).toBeFocused();
  }
});

test('status is announced', async ({ page }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  await expect(pill(page)).toHaveText(MSG.sync.synced);
  for (const target of [page.getByTestId('dock-message'), pill(page)]) {
    expect(await target.evaluate(el => el.closest('[aria-live]')?.getAttribute('aria-live') ?? null)).toBe('polite');
  }
});

test('reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWith(page, FILES);
  await page.getByTestId('btn-export').hover();
  await page.getByTestId('tree-item').first().hover();
  const slow = await page.evaluate(() => {
    const seconds = (list: string) => Math.max(...list.split(',').map(s => (s.trim().endsWith('ms') ? parseFloat(s) / 1000 : parseFloat(s))));
    const found: string[] = [];
    for (const el of document.querySelectorAll('*')) {
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(el, pseudo);
        const animated = style.animationName !== 'none' && seconds(style.animationDuration) > 0.01;
        if (animated || seconds(style.transitionDuration) > 0.01) found.push(`${el.tagName.toLowerCase()}.${el.className}${pseudo ?? ''}`);
      }
    }
    return [...new Set(found)];
  });
  expect(slow).toEqual([]);
});
