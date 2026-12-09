import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { addProject } from '../support/projects';

// The compile watchdog and safe mode (spec §6.5, §9.3). Pages open with a 2 s compile limit, which
// the app reads only in e2e mode; the first test in a worker downloads the 30 MB compiler.
test.describe.configure({ timeout: 120_000 });

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../fixtures/docs/${name}`, import.meta.url)), 'utf8');
const runaway = fixture('runaway.typ').trim();
const pageSvgs = (page: Page) => page.locator('[data-testid="page"] svg');
const COMPILER_WASM = /\/typst_ts_web_compiler_bg-[^/]+\.wasm$/;

// The document is replaced in the editor, as a person would, so it takes the page's compile path
// (the one the watchdog guards); the hook's engine handle would compile around it.
async function replaceDocument(page: Page, text: string) {
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(text);
}

async function engineReady(page: Page) {
  await page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: { booted: Promise<void>; engine: { ready: Promise<unknown> } } }).__mudrak;
    await hook.booted;
    await hook.engine.ready;
  });
}

test('runaway document trips the watchdog', async ({ page }) => {
  const downloads: string[] = [];
  page.on('request', request => {
    if (COMPILER_WASM.test(new URL(request.url()).pathname)) downloads.push(request.url());
  });
  await page.goto('./?e2e=1&compileTimeoutMs=2000');
  await expect(pageSvgs(page).first()).toBeVisible({ timeout: 60_000 });

  await replaceDocument(page, runaway);

  const dock = page.getByTestId('dock-message');
  await expect(dock).toHaveText(MSG.compileTimeout, { timeout: 15_000 });
  await expect(pageSvgs(page).first()).toBeVisible();
  await expect(dock).toContainText(MSG.autoCompilePaused, { timeout: 20_000 });
  await expect(pageSvgs(page).first()).toBeVisible();

  // Mod+Enter resumes auto-compile: the document compiles again, and is stopped again.
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(dock).toHaveText(MSG.compileTimeout, { timeout: 15_000 });
  await expect(pageSvgs(page).first()).toBeVisible();
  // Each restart posted the module compiled on the page: the compiler was downloaded once.
  expect(downloads).toHaveLength(1);
});

// Review fix: the restarted engine has no document, so the preview holds the pages it rendered
// before the stop, even when they scroll out of its render band and back (60 pages, long.typ).
test('pages rendered before a stop survive scrolling away and back', async ({ page }) => {
  await page.goto('./?e2e=1&compileTimeoutMs=2000');
  await addProject(page, 'Long', { 'main.typ': fixture('long.typ') });
  const firstPage = page.locator('[data-testid="page"][data-index="0"] svg');
  await expect(firstPage).toBeVisible({ timeout: 60_000 });
  await replaceDocument(page, runaway);
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.compileTimeout, { timeout: 15_000 });

  const scroller = page.getByTestId('preview');
  const frames = () => scroller.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(page.getByTestId('page-indicator')).toHaveText(/^(59|60) \/ 60$/);
  await frames();
  await scroller.evaluate(el => { el.scrollTop = 0; });
  await expect(page.getByTestId('page-indicator')).toHaveText('1 / 60');
  await frames();
  await expect(firstPage).toBeVisible();
});

test('safe mode after two failed starts', async ({ page }) => {
  await page.goto('./?e2e=1');
  await page.evaluate(key => localStorage.setItem(key, '2'), SETTINGS_KEYS.bootCount);
  await page.reload();
  const banner = page.getByTestId('banner-safe-mode');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(MSG.safeMode);

  // The engine starts, and nothing compiles on its own.
  await engineReady(page);
  await page.waitForTimeout(2000);
  await expect(page.getByTestId('page')).toHaveCount(0);
  await expect(page.getByTestId('status-compile')).toHaveText('');

  await banner.getByRole('button', { name: 'Compile' }).click();
  await expect(pageSvgs(page).first()).toBeVisible({ timeout: 30_000 });

  await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Leave safe mode' }).click()]);
  await expect(pageSvgs(page).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('banner-safe-mode')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), SETTINGS_KEYS.bootCount)).toBe('1');
});

// A reload isn't a crash: the page takes its own start back when it is left normally.
test('reloads alone never open safe mode', async ({ page }) => {
  await page.goto('./?e2e=1');
  for (let i = 0; i < 3; i++) await page.reload();
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.getByTestId('banner-safe-mode')).toHaveCount(0);
});
