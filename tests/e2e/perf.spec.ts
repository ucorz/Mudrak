import { expect, test } from '../support/csp';

// Spec §13's timing budgets with a warm cache, in Chromium: the app is loaded once, then measured on
// reloads, from navigation to the marks main.ts sets. The median of three reloads is checked.
test.describe.configure({ timeout: 180_000 });

const RELOADS = 3;
const BUDGET = { editorReady: 1000, firstPreview: 4000 };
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
