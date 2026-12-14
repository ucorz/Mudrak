import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../support/csp';
import { SETTINGS_KEYS } from '../../src/core/constants';
import type { Hook } from '../support/projects';

const CARDS = ['card-explorer', 'card-editor', 'card-preview'];

test.describe('phone layout', () => {
  test('phone shows one panel', async ({ page }) => {
    await page.goto('./');
    for (const id of ['phone-tab-files', 'phone-tab-editor', 'phone-tab-preview']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    // The tabs choose the panel on a phone, so the Explorer's arrow button isn't shown (M6-U10).
    await page.getByTestId('phone-tab-editor').tap();
    await expect(page.getByTestId('btn-explorer-toggle')).toBeHidden();

    const visibleCards = async () => {
      const shown: string[] = [];
      for (const id of CARDS) if (await page.getByTestId(id).isVisible()) shown.push(id);
      return shown;
    };
    await expect.poll(visibleCards).toHaveLength(1);

    await page.getByTestId('phone-tab-preview').tap();
    await expect(page.getByTestId('card-preview')).toBeVisible();
    await expect(page.getByTestId('phone-tab-preview')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(visibleCards).toEqual(['card-preview']);

    const noSideScroll = await page.evaluate(() => {
      const el = document.scrollingElement ?? document.documentElement;
      return el.scrollWidth <= window.innerWidth;
    });
    expect(noSideScroll).toBe(true);
  });

  // M4-T11: on a phone (a tablet with a keyboard, say) the palette's Show outline brings the Files
  // panel forward, or choosing the Outline tab would show nothing.
  test('Show outline from the palette shows the Explorer panel', async ({ page }) => {
    // Stored and opened here, not with openWith, which waits for the tree that a phone hides.
    await page.goto('./?e2e=1');
    await page.evaluate(async key => {
      await (window as unknown as { __mudrak: Hook }).__mudrak.booted;
      const { store } = (window as unknown as { __mudrak: Hook }).__mudrak;
      const project = await store.createProject({ name: 'Outline', origin: 'new', mainFile: 'main.typ', folders: [], files: [{ path: 'main.typ', text: '= Intro\n== Method' }] });
      localStorage.setItem(key, project.id);
    }, SETTINGS_KEYS.currentProject);
    await page.reload();
    await expect(page.locator('.cm-content')).toContainText('Method');
    await expect(page.getByTestId('card-explorer')).toBeHidden();
    await page.keyboard.press('F1');
    await expect(page.getByTestId('dialog-palette').getByRole('combobox')).toBeFocused();
    await page.keyboard.type('show outline');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('card-explorer')).toBeVisible();
    await expect(page.getByTestId('phone-tab-files')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#explorer-pane-outline')).toContainText('Method');
  });

  // A recompile while the editor tab is open (the preview hidden) keeps the page being read.
  test('the preview keeps its place across a recompile in the editor tab', async ({ page }) => {
    test.setTimeout(120_000);
    const long = readFileSync(fileURLToPath(new URL('../fixtures/docs/long.typ', import.meta.url)), 'utf8');
    await page.goto('./?e2e=1');
    await page.getByTestId('phone-tab-preview').tap();
    await page.evaluate(async text => {
      type Hook = { engine: import('../../src/engine/client').EngineClient; preview: import('../../src/app/preview/preview').PreviewApi; booted: Promise<void> };
      const { engine, preview, booted } = (window as unknown as { __mudrak: Hook }).__mudrak;
      await booted;
      await engine.ready;
      engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text }] });
      await preview.show(await engine.compile('main.typ'));
      preview.goToPage(20);
    }, long);
    await expect(page.getByTestId('page-indicator')).toHaveText('21 / 60');

    await page.getByTestId('phone-tab-editor').tap();
    await expect(page.getByTestId('card-preview')).toBeHidden();
    // The recompile makes every page twice as tall, so a kept pixel offset would land on page 11.
    await page.evaluate(async text => {
      type Hook = { engine: import('../../src/engine/client').EngineClient; preview: import('../../src/app/preview/preview').PreviewApi };
      const { engine, preview } = (window as unknown as { __mudrak: Hook }).__mudrak;
      engine.updateFile({ path: 'main.typ', text });
      await preview.show(await engine.compile('main.typ'));
    }, long.replace('height: 10cm', 'height: 20cm'));
    await page.getByTestId('phone-tab-preview').tap();
    await expect(page.getByTestId('page-indicator')).toHaveText('21 / 60');
    await expect(page.locator('[data-testid="page"][data-index="20"] svg')).toBeVisible();
  });

  // Files and Preview fill the screen under the tabs (M6-U8); they used to stop at 60% of its height,
  // leaving the rest empty. The editor keeps its fixed 60dvh, for the on-screen keyboard (spec §10).
  test('files and preview fill the screen', async ({ page }) => {
    await page.goto('./');
    const height = await page.evaluate(() => window.innerHeight);
    const bottom = async (id: string) => {
      const box = (await page.getByTestId(id).boundingBox())!;
      return box.y + box.height;
    };
    for (const [tab, card] of [['phone-tab-preview', 'card-preview'], ['phone-tab-files', 'card-explorer']]) {
      await page.getByTestId(tab).tap();
      await expect(page.getByTestId(card)).toBeVisible();
      await expect.poll(() => bottom(card)).toBeGreaterThan(height - 24);
    }
    await page.getByTestId('phone-tab-editor').tap();
    const editor = (await page.locator('#editor-host').boundingBox())!;
    expect(Math.abs(editor.height - height * 0.6)).toBeLessThan(3);
  });

  // A new file opens ready to type: the editor has focus, so the keyboard used for its name stays up
  // (second review of the UX pass; a file opened just to read puts focus on its tab instead).
  test('a new file opens ready to type', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.cm-content')).toContainText('A Short Paper');
    await page.getByTestId('phone-tab-files').tap();
    await page.getByTestId('btn-new-file').tap();
    await page.getByRole('textbox', { name: 'New file name' }).fill('notes.typ');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('card-editor')).toBeVisible();
    await expect(page.locator('[data-testid="editor-tab"][data-path="notes.typ"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.cm-content')).toBeFocused();
  });

  // Opening a file from the Files panel, or the error badge from the preview, brings the editor
  // forward; it used to open behind the panel in view, so a tap seemed to do nothing (M6-U2).
  test('opening a file or an error shows the editor', async ({ page }) => {
    await page.goto('./?e2e=1');
    await page.evaluate(async key => {
      await (window as unknown as { __mudrak: Hook }).__mudrak.booted;
      const { store } = (window as unknown as { __mudrak: Hook }).__mudrak;
      const files = [{ path: 'main.typ', text: '= Intro\nText.\n#let x =\n' }, { path: 'notes.typ', text: 'Notes here' }];
      const project = await store.createProject({ name: 'Phone', origin: 'new', mainFile: 'main.typ', folders: [], files });
      localStorage.setItem(key, project.id);
    }, SETTINGS_KEYS.currentProject);
    await page.reload();
    await page.getByTestId('phone-tab-files').tap();
    await page.locator('[data-testid="tree-item"][data-path="notes.typ"]').tap();
    await expect(page.getByTestId('card-editor')).toBeVisible();
    await expect(page.getByTestId('phone-tab-editor')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.cm-content')).toContainText('Notes here');
    // Opened to read, it takes focus on its tab, not in the editor, which would raise the keyboard.
    await expect(page.locator('[data-testid="editor-tab"][data-path="notes.typ"]')).toBeFocused();
    await expect(page.locator('.cm-content')).not.toBeFocused();
    await page.getByTestId('phone-tab-preview').tap();
    const badge = page.getByTestId('preview-error-badge');
    await expect(badge).toHaveText('1 error', { timeout: 60_000 });
    await badge.tap();
    await expect(page.getByTestId('card-editor')).toBeVisible();
    await expect(page.locator('[data-testid="editor-tab"][data-path="main.typ"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('status-cursor')).toContainText('Ln 3,');
  });
});
