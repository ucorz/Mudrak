import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { TIMING } from '../../src/core/constants';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// Spec §13's timing budgets with a warm cache, in Chromium: the app is loaded once, then measured on
// reloads, from navigation to the marks main.ts sets. The median of three reloads is checked.
test.describe.configure({ timeout: 180_000 });

const RELOADS = 3;
// Spec §13 allows no long task over 100 ms. GitHub's runners (2 CPUs, no GPU) take 115–142 ms per edit
// to style the two visible pages of the ten-page fixture, where an M-series Mac takes about 10: the
// time is Chromium styling typst.ts's SVG (a <use> per glyph, about 11,000 elements), not Mudrak's
// code. There CI fails only if that doubles (DECISIONS.md, M6-H1).
const BUDGET = { editorReady: 1000, firstPreview: 4000, editToPreviewP95: 500, longTask: process.env.CI ? 250 : 100 };
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

test('editor ready under 1000 ms and first preview under 4000 ms', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The budgets are defined for Chromium.');
  const markTime = (name: string) => page.waitForFunction(n => performance.getEntriesByName(n)[0]?.startTime, name, { timeout: 60_000 });

  await page.goto('./');
  await markTime('mudrak:first-preview');
  const editor: number[] = [];
  const preview: number[] = [];
  for (let i = 0; i < RELOADS; i++) {
    await page.reload();
    editor.push(Number(await (await markTime('mudrak:editor-ready')).jsonValue()));
    preview.push(Number(await (await markTime('mudrak:first-preview')).jsonValue()));
  }
  const result = { editorReady: median(editor), firstPreview: median(preview), editor, preview };
  test.info().annotations.push({ type: 'perf', description: JSON.stringify(result) });
  console.log(`perf ${JSON.stringify(result)}`);
  expect(result.editorReady).toBeLessThan(BUDGET.editorReady);
  expect(result.firstPreview).toBeLessThan(BUDGET.firstPreview);
});

// Edit to preview and the main thread during compiles, on a ten-page document (spec §13, M6-T05).
const TEN_PAGES = readFileSync(fileURLToPath(new URL('../fixtures/docs/ten-pages.typ', import.meta.url)), 'utf8');
const EDITS = 20;
const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];

// Opens the fixture with the cursor after "Section", where one letter changes every page's heading.
async function openTenPages(page: Page) {
  await openWith(page, { 'main.typ': TEN_PAGES });
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('page-indicator')).toHaveText(/ \/ 10$/);
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  for (let i = 0; i < ' #i'.length; i++) await page.keyboard.press('ArrowLeft');
  // Each keystroke's time, and the time the first page's new drawing goes in after it: its <svg> is
  // replaced (a size attribute set on the old one a moment earlier doesn't count).
  await page.evaluate(() => {
    const w = window as unknown as { __key: number; __drawn: number | null };
    w.__key = 0;
    w.__drawn = null;
    document.addEventListener('keydown', () => { w.__key = performance.now(); w.__drawn = null; }, true);
    new MutationObserver(records => {
      if (records.some(r => [...r.addedNodes].some(n => n.nodeName.toLowerCase() === 'svg'))) w.__drawn ??= performance.now();
    }).observe(document.querySelector('[data-testid="page"][data-index="0"]')!, { childList: true, subtree: true });
  });
}
const drawnAfterKey = (page: Page) => page.waitForFunction(() => {
  const w = window as unknown as { __key: number; __drawn: number | null };
  return w.__drawn === null ? false : w.__drawn - w.__key;
}, null, { timeout: 30_000 }).then(handle => handle.jsonValue() as Promise<number>);

test('edit to preview p95 under 500 ms', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The budgets are defined for Chromium.');
  await openTenPages(page);
  const after: number[] = [];
  for (let i = 0; i < EDITS; i++) {
    await page.keyboard.type('x');
    after.push((await drawnAfterKey(page)) - TIMING.compileDebounceMs);
    await page.waitForTimeout(1000);
  }
  const result = { p95: p95(after), median: median(after), after: after.map(Math.round) };
  test.info().annotations.push({ type: 'perf', description: JSON.stringify(result) });
  console.log(`perf edit ${JSON.stringify(result)}`);
  expect(result.p95).toBeLessThanOrEqual(BUDGET.editToPreviewP95);
});

test('no long tasks during compile', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The budgets are defined for Chromium.');
  await openTenPages(page);
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver(list => { for (const entry of list.getEntries()) w.__long.push(entry.duration); }).observe({ type: 'longtask' });
  });
  for (let i = 0; i < 5; i++) {
    await page.keyboard.type('y');
    await drawnAfterKey(page);
    await page.waitForTimeout(500);
  }
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long.map(Math.round));
  console.log(`perf longtasks ${JSON.stringify(long)}`);
  expect(long.filter(duration => duration > BUDGET.longTask)).toEqual([]);
});
