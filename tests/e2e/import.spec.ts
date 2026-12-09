import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { type Hook, item, openWith, storedFiles } from '../support/projects';

// Importing (spec §7.2, M2-T08): the Import menu, a drop on the window, pasted images, the report and
// the name-conflict dialog.
test.describe.configure({ timeout: 120_000 });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const text = (s: string) => new TextEncoder().encode(s);
const report = (page: Page) => page.getByTestId('dialog-import-report');
const svgs = (page: Page) => page.locator('[data-testid="page"] svg');
type Marks = { __clickedAt?: number; __reportAt?: number; __longestGap?: number };

async function choose(page: Page, menuItem: string, files: Parameters<import('@playwright/test').FileChooser['setFiles']>[0]) {
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId(menuItem).click();
  await (await chooser).setFiles(files);
}
function zipFile(name: string, entries: Record<string, Uint8Array>): string {
  const path = join(mkdtempSync(join(tmpdir(), 'mudrak-zip-')), name);
  writeFileSync(path, zipSync(entries));
  return path;
}

test('import files into the current project', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await choose(page, 'menu-import-files', [{ name: 'notes.typ', mimeType: 'text/plain', buffer: Buffer.from('= Notes') }, { name: 'pic.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(report(page)).toContainText('Imported 2 files');
  await report(page).getByRole('button', { name: 'Close' }).click();
  await expect(item(page, 'notes.typ')).toBeVisible();
  await expect(item(page, 'pic.png')).toBeVisible();
  expect((await storedFiles(page))['notes.typ']).toBe('= Notes');
});

test('import a folder as a new project', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await choose(page, 'menu-import-folder', 'tests/fixtures/projects/multi-file');
  await expect(report(page)).toContainText('Imported 6 files');
  await expect(report(page).getByTestId('import-main')).toHaveText('main.typ');
  await report(page).getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('multi-file');
  await expect(svgs(page).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('preview')).toContainText('MULTI-FILE PROJECT');
  await expect(page.getByTestId('preview-error-badge')).toBeHidden();
});

// Spec §7.2 step 10: the report shows the detected main file "with a Change option".
test('the report can change the main file', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await choose(page, 'menu-import-folder', 'tests/fixtures/projects/multi-file');
  await report(page).getByLabel('Change the main file').selectOption('chapters/intro.typ');
  await expect(report(page).getByTestId('import-main')).toHaveText('chapters/intro.typ');
  await report(page).getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('multi-file');
  const main = await page.evaluate(async key => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    return (await hook.store.getProject(localStorage.getItem(key) ?? ''))?.mainFile;
  }, SETTINGS_KEYS.currentProject);
  expect(main).toBe('chapters/intro.typ');
});

test('import a zip', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const zip = zipFile('paper.zip', { 'Paper/main.typ': text('= Zipped paper'), 'Paper/refs.bib': text('@book{a, title={A}}') });
  await choose(page, 'menu-import-zip', zip);
  await expect(report(page)).toContainText('Imported 2 files');
  await report(page).getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('Paper');
  await expect(page.getByTestId('preview')).toContainText('Zipped paper', { timeout: 60_000 });
});

test('drop files on the explorer', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const dt = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['= Dropped'], 'dropped.typ', { type: 'text/plain' }));
    return transfer;
  });
  const explorer = page.getByTestId('card-explorer');
  await explorer.dispatchEvent('dragenter', { dataTransfer: dt });
  await explorer.dispatchEvent('dragover', { dataTransfer: dt });
  await explorer.dispatchEvent('drop', { dataTransfer: dt });
  await expect(report(page)).toContainText('Imported 1 file');
  await report(page).getByRole('button', { name: 'Close' }).click();
  await expect(item(page, 'dropped.typ')).toBeVisible();
});

// A zip the guard turns down (here by its compression ratio) imports nothing, and the report says
// why, whether it was chosen from the menu or dropped.
test('a dropped zip bomb is refused with its reason', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const bomb = Buffer.from(zipSync({ 'zeros.txt': new Uint8Array(2 * 1024 * 1024) })).toString('base64');
  const dt = await page.evaluateHandle(base64 => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'bomb.zip', { type: 'application/zip' }));
    return transfer;
  }, bomb);
  await page.getByTestId('card-explorer').dispatchEvent('drop', { dataTransfer: dt });
  await expect(report(page)).toContainText('Imported 0 files');
  await expect(report(page)).toContainText(/bomb\.zip: Too large .*zeros\.txt expands \d+ times; at most 200/);
  await expect(page.getByTestId('project-switcher')).toHaveText('Test');
});

test('paste an image', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main\n' });
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.evaluate(base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
    // Firefox leaves out a clipboardData given to the ClipboardEvent constructor, so it is set on
    // the event itself; a real paste carries it in every browser.
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: transfer });
    document.querySelector('.cm-content')?.dispatchEvent(paste);
  }, PNG.toString('base64'));
  await expect(page.locator('.cm-content')).toContainText(/#image\("assets\/pasted-\d{8}-\d{6}\.png"\)/);
  await expect.poll(async () => Object.keys(await storedFiles(page)).some(p => /^assets\/pasted-\d{8}-\d{6}\.png$/.test(p))).toBe(true);
  await expect(svgs(page).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('preview-error-badge')).toBeHidden();
});

test('hostile import is safe', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" onload="window.__pwned=2"><script>window.__pwned=1</script><rect width="40" height="20" fill="teal"/></svg>';
  const zip = zipFile('hostile.zip', {
    'main.typ': text('= Hostile\n#image("images/x.svg", width: 2cm)'), 'images/x.svg': text(svg), 'page.html': text('<script>window.__pwned=3</script>'),
    '../evil.typ': text('x'), '/abs.typ': text('x'), 'ok/../../x.typ': text('x'), 'a//b.typ': text('x'),
    '.git/config': text('x'), 'Fig.png': PNG, 'fig.png': PNG,
  });
  await choose(page, 'menu-import-zip', zip);
  const dialog = report(page);
  await expect(dialog).toContainText(MSG.skipUnsafePath);
  await expect(dialog).toContainText(MSG.skipHidden);
  await expect(dialog).toContainText(MSG.skipCaseDuplicate);
  await dialog.getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('preview')).toContainText('Hostile', { timeout: 60_000 });
  await expect(svgs(page).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
});

test('name conflict dialog offers replace, keep both, skip', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'a.typ': 'old a', 'b.typ': 'old b', 'c.typ': 'old c' });
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-files').click();
  await (await chooser).setFiles(['a', 'b', 'c'].map(n => ({ name: `${n}.typ`, mimeType: 'text/plain', buffer: Buffer.from(`new ${n}`) })));
  const conflict = page.getByTestId('dialog-name-conflict');
  // The safe answer has the focus, so Enter never replaces a file by accident (review M2-R).
  await expect(conflict.getByRole('button', { name: 'Keep both' })).toBeFocused();
  for (const choice of ['Replace', 'Keep both', 'Skip']) {
    await expect(conflict).toBeVisible();
    await conflict.getByRole('button', { name: choice }).click();
  }
  await expect(report(page)).toContainText('Imported 2 files');
  expect(await storedFiles(page)).toMatchObject({ 'a.typ': 'new a', 'b.typ': 'old b', 'b (2).typ': 'new b', 'c.typ': 'old c' });
});

test('imports 500 small files within 3 s', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  // Playwright uploads a folder only from disk, so the 500 files go in a temporary folder.
  const dir = join(mkdtempSync(join(tmpdir(), 'mudrak-500-')), 'Many');
  mkdirSync(dir);
  for (let i = 0; i < 500; i++) writeFileSync(join(dir, `f${String(i).padStart(3, '0')}.typ`), `= File ${i}\n`);
  // The page answers a click on the theme switch during the import: the click is made in a task
  // queued by the input event and must be handled before the report shows, and no task in between
  // may hold the page for long. The report is modal, so a click from Playwright after it opens could
  // never land.
  await page.evaluate(() => {
    const marks = window as unknown as Marks;
    document.addEventListener('change', e => {
      if (!(e.target instanceof HTMLInputElement) || e.target.type !== 'file' || marks.__clickedAt !== undefined) return;
      let last = performance.now();
      marks.__longestGap = 0;
      const tick = setInterval(() => {
        marks.__longestGap = Math.max(marks.__longestGap ?? 0, performance.now() - last);
        last = performance.now();
      }, 10);
      setTimeout(() => {
        document.querySelector<HTMLInputElement>('[data-testid="theme-switch"]')?.click();
        marks.__clickedAt = performance.now();
      }, 0);
      new MutationObserver((_, observer) => {
        if (!document.querySelector('[data-testid="dialog-import-report"]')) return;
        marks.__reportAt = performance.now();
        clearInterval(tick);
        observer.disconnect();
      }).observe(document.body, { childList: true });
    }, true);
  });
  const theme = page.getByTestId('theme-switch');
  const before = await theme.isChecked();
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-folder').click();
  const started = Date.now();
  await (await chooser).setFiles(dir);
  await expect(report(page)).toContainText('Imported 500 files', { timeout: 3_000 });
  expect(Date.now() - started).toBeLessThan(3_000);
  expect(await theme.isChecked()).toBe(!before);
  const marks = await page.evaluate((): Marks => {
    const { __clickedAt, __reportAt, __longestGap } = window as unknown as Marks;
    return { __clickedAt, __reportAt, __longestGap };
  });
  expect(marks.__clickedAt ?? Infinity).toBeLessThan(marks.__reportAt ?? 0);
  expect(marks.__longestGap ?? Infinity).toBeLessThan(500);
});

// Review M2-R: "Replace" over the open file left the editor on the old text, and the next keystroke
// saved that over the import.
test('replacing the open file shows the imported text and keeps it', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await choose(page, 'menu-import-files', [{ name: 'main.typ', mimeType: 'text/plain', buffer: Buffer.from('= Imported') }]);
  await page.getByTestId('dialog-name-conflict').getByRole('button', { name: 'Replace' }).click();
  await report(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('editor')).toHaveText('= Imported');
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('!');
  await expect.poll(async () => (await storedFiles(page))['main.typ']).toBe('= Imported!');
});

// Review M2-R: an import read the project before the last keystrokes were saved.
test('typing just before an import keeps the keystrokes', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' typed');
  await choose(page, 'menu-import-files', [{ name: 'notes.typ', mimeType: 'text/plain', buffer: Buffer.from('= Notes') }]);
  await report(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('editor')).toHaveText('= Main typed');
  expect((await storedFiles(page))['main.typ']).toBe('= Main typed');
});

// Review M2-R: a file dropped on the editor was pasted in as text; the drop target says "import".
test('a file dropped on the editor is imported, not pasted as text', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const dt = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['= Dropped'], 'dropped.typ', { type: 'text/plain' }));
    return transfer;
  });
  await page.locator('.cm-content').dispatchEvent('drop', { dataTransfer: dt });
  await expect(report(page)).toContainText('Imported 1 file');
  await report(page).getByRole('button', { name: 'Close' }).click();
  await expect(item(page, 'dropped.typ')).toBeVisible();
  await expect(page.getByTestId('editor')).toHaveText('= Main');
});
