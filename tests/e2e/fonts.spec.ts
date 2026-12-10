import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { FONT_PACKS } from '../../src/core/font-packs';
import type { EngineClient } from '../../src/engine/client';
import { expect, test } from '../support/csp';
import { type Hook, openWith } from '../support/projects';

// Spec §6.3: font files in a project are used, and a font pack is downloaded only when the user asks,
// kept in IndexedDB (so a reload uses it without the network) and never precached by the service worker.
test.describe.configure({ timeout: 180_000 });

type EngineHook = Hook & { engine: EngineClient };
const unknownFont = (messages: string[]) => messages.filter(m => m.includes('unknown font family'));

// Compiles the open project in the engine the app set up, and returns the diagnostics' messages.
async function compileMessages(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: EngineHook }).__mudrak;
    await hook.booted;
    return (await hook.engine.compile('main.typ')).diagnostics.map(d => d.message);
  });
}
// The requests for pack files, by file name, in order.
function recordPackRequests(page: Page): string[] {
  const files: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/font-packs/')) files.push(path.slice(path.lastIndexOf('/') + 1));
  });
  return files;
}
async function openFontsDialog(page: Page): Promise<void> {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await page.getByTestId('dialog-settings').getByRole('button', { name: 'Open fonts…' }).click();
  await expect(page.getByTestId('dialog-fonts')).toBeVisible();
}

test('project fonts are used', async ({ page }) => {
  await openWith(page, { 'main.typ': '#text(font: "Noto Sans SC")[中文]\n' });
  expect(unknownFont(await compileMessages(page))).toEqual(['unknown font family: noto sans sc']);
  await page.evaluate(async key => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    const font = await (await fetch('font-packs/NotoSansSC-Regular.otf')).blob();
    await hook.store.writeBinary(localStorage.getItem(key) ?? '', 'fonts/NotoSansSC-Regular.otf', font);
  }, SETTINGS_KEYS.currentProject);
  await page.reload();
  expect(unknownFont(await compileMessages(page))).toEqual([]);
});

// Adding a font file re-opens the project in the engine, without a reload; the import report's fonts
// line opens the Fonts dialog, which lists it.
test('a font imported into the open project is used at once', async ({ page }) => {
  await openWith(page, { 'main.typ': '#text(font: "Noto Sans SC")[中文]\n' });
  expect(unknownFont(await compileMessages(page))).toHaveLength(1);
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-files').click();
  await (await chooser).setFiles([{ name: 'NotoSansSC-Regular.otf', mimeType: 'font/otf', buffer: readFileSync('public/font-packs/NotoSansSC-Regular.otf') }]);
  const report = page.getByTestId('dialog-import-report');
  await expect(report).toContainText('Fonts: NotoSansSC-Regular.otf');
  expect(unknownFont(await compileMessages(page))).toEqual([]);
  await report.getByRole('button', { name: 'Open fonts…' }).click();
  await expect(page.getByTestId('dialog-fonts')).toContainText('NotoSansSC-Regular.otf');
});

test('emoji pack downloads on request', async ({ page }) => {
  const requested = recordPackRequests(page);
  await openWith(page, { 'main.typ': '#text(font: "Noto Color Emoji")[😀]\n' });
  expect(unknownFont(await compileMessages(page))).toEqual(['unknown font family: noto color emoji']);
  await openFontsDialog(page);
  const emoji = FONT_PACKS.find(p => p.id === 'emoji');
  const mb = `${((emoji?.files[0]?.bytes ?? 0) / (1024 * 1024)).toFixed(1)} MB`;
  const row = page.getByTestId('font-pack-emoji');
  await expect(row).toContainText(mb);
  await expect(row).toContainText('Not downloaded');
  expect(requested).toEqual([]);

  await row.getByRole('button', { name: 'Download' }).click();
  await expect(row.getByRole('button', { name: 'Remove' })).toBeVisible({ timeout: 90_000 });
  await expect(row).toContainText('Downloaded');
  expect(requested).toEqual(['NotoColorEmoji.ttf']);
  expect(unknownFont(await compileMessages(page))).toEqual([]);

  await page.reload();
  expect(unknownFont(await compileMessages(page))).toEqual([]);
  expect(requested).toEqual(['NotoColorEmoji.ttf']);
});

test("font packs aren't precached", async ({ request }) => {
  const sw = await (await request.get('sw.js')).text();
  const json = /\{"shell":\[[^\]]*\],"engine":\[[^\]]*\],"fonts":\[[^\]]*\],"tools":\[[^\]]*\]\}/.exec(sw)?.[0];
  expect(json, 'the cache lists in sw.js').toBeDefined();
  const lists = JSON.parse(json ?? '{}') as Record<'shell' | 'engine' | 'fonts' | 'tools', string[]>;
  for (const name of ['shell', 'engine', 'fonts'] as const) expect(lists[name].length, name).toBeGreaterThan(0);
  for (const name of ['shell', 'engine', 'fonts', 'tools'] as const) {
    expect(lists[name].filter(url => url.includes('font-packs/')), name).toEqual([]);
  }
  // The files are on the site all the same, for the Fonts dialog to fetch.
  for (const { file } of FONT_PACKS.flatMap(p => p.files)) {
    expect((await request.head(`font-packs/${file}`)).status(), file).toBe(200);
  }
});
