import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// The editor and the compile loop with the real engine. The first test in a worker downloads and
// compiles the 30 MB compiler, so the timeout is generous.
test.describe.configure({ timeout: 120_000 });

const firstPage = (page: Page) => page.locator('[data-testid="page"] svg').first();
// Text typed at the end of the template lands on its last page, so these look at the whole preview.
const preview = (page: Page) => page.getByTestId('preview');

async function openEditorAtEnd(page: Page) {
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
}

test('typing updates the preview', async ({ page }) => {
  await page.goto('./');
  await expect(firstPage(page)).toBeVisible({ timeout: 60_000 });
  await expect(preview(page)).not.toContainText('Fresh heading');
  await openEditorAtEnd(page);
  await page.keyboard.type('\n= Fresh heading\n');
  await expect(preview(page)).toContainText('Fresh heading', { timeout: 3_000 });
  await expect(page.getByTestId('status-compile')).toHaveText(/^\d+ ms$/);
  await expect(page.getByTestId('status-typst')).toHaveText('Typst 0.15.1');
  await expect(page.getByTestId('status-words')).toHaveText(/^≈ \d+ words$/);
});

test('shows and jumps to an error', async ({ page }) => {
  await page.goto('./');
  await expect(firstPage(page)).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('#let x =\n');
  const summary = page.getByTestId('diagnostics-summary');
  await expect(summary).toHaveText('1 error');
  await expect(page.getByTestId('preview-error-badge')).toHaveText('1 error');
  await expect(firstPage(page)).toBeVisible();

  await page.keyboard.press('ControlOrMeta+End');
  await expect(page.getByTestId('status-cursor')).not.toContainText('Ln 1,');
  const item = page.getByTestId('diagnostic-item');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('main.typ:1:');
  await item.getByRole('button').click();
  await expect(page.getByTestId('status-cursor')).toContainText('Ln 1,');
  await expect(page.locator('.cm-lint-marker-error, .cm-lintRange-error').first()).toBeVisible();
});

// An error in an included file opens that file at the error (M6-U1); the click used to move the
// cursor to that line of whichever file was open.
test('jumps to an error in another file', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main\n#include "chapter.typ"\n', 'chapter.typ': '= Chapter\nSome text.\n#let y =\n' });
  // The error, and Typst's trace in main.typ ("while including chapter.typ").
  const item = page.getByTestId('diagnostic-item').filter({ hasText: 'chapter.typ:3:' });
  await expect(item).toHaveCount(1, { timeout: 60_000 });
  await item.getByRole('button').click();
  await expect(page.locator('[data-testid="editor-tab"][data-path="chapter.typ"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('status-cursor')).toContainText('Ln 3,');
  // The error is at the end of its line, so CodeMirror marks a point there rather than a range.
  await expect(page.locator('.cm-lint-marker-error, .cm-lintRange-error, .cm-lintPoint-error').first()).toBeVisible();
});

// Moving down past the bottom of the view keeps the cursor's line above the buttons in the editor's
// lower corners (M6-U9); it used to scroll only far enough to show the line, under the buttons.
test('the cursor stays clear of the corner buttons', async ({ page }) => {
  const text = Array.from({ length: 120 }, (_, i) => `Line ${i + 1} of a long document.`).join('\n');
  await openWith(page, { 'main.typ': text });
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+Home');
  for (let i = 0; i < 60; i += 1) await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('status-cursor')).toContainText('Ln 61,');
  // CodeMirror scrolls the cursor into view in its next measure, after the status bar already shows the
  // new line, so the test waits for the settled position (under load the first reading came too early).
  const clearance = async () => {
    const line = (await page.locator('.cm-activeLine').boundingBox())!;
    const button = (await page.locator('.editor-corner .symbols-toggle').boundingBox())!;
    return button.y + 1 - (line.y + line.height);
  };
  await expect.poll(clearance).toBeGreaterThanOrEqual(0);
});

// The badge over the preview goes to the first error, as its entry in the list does (M6-U2).
test('the error badge goes to the first error', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Title\n\nSome text.\n#let x =\n' });
  const badge = page.getByTestId('preview-error-badge');
  await expect(badge).toHaveText('1 error', { timeout: 60_000 });
  await expect(badge).toHaveAttribute('title', 'Go to the first error');
  await expect(page.getByTestId('status-cursor')).toContainText('Ln 1,');
  await badge.click();
  await expect(page.getByTestId('status-cursor')).toContainText('Ln 4,');
  await expect(page.locator('.cm-content')).toBeFocused();
});

test('types while engine loads', async ({ page }) => {
  // Holds the compiler download back for 3 s, as a slow first visit would.
  await page.route('**/typst_ts_web_compiler_bg*.wasm', async route => {
    await new Promise(resolve => setTimeout(resolve, 3_000));
    await route.continue();
  });
  await page.goto('./');
  const progress = page.getByTestId('engine-progress');
  await expect(progress).toBeVisible();
  await openEditorAtEnd(page);
  await page.keyboard.type('Typed early');
  await expect(page.getByTestId('editor')).toContainText('Typed early');
  await expect(progress).toBeVisible();
  // Once the engine is ready, the pending compile shows what was typed.
  await expect(preview(page)).toContainText('Typed early', { timeout: 60_000 });
  await expect(progress).toBeHidden();
});

test('the wrap toggle is remembered', async ({ page }) => {
  await page.goto('./');
  const toggle = page.getByTestId('wrap-toggle');
  const input = toggle.locator('input');
  await expect(input).toBeChecked();
  await toggle.click();
  await expect(input).not.toBeChecked();
  await expect(page.locator('.cm-content')).not.toHaveClass(/cm-lineWrapping/);
  await page.reload();
  await expect(page.getByTestId('wrap-toggle').locator('input')).not.toBeChecked();
});

// M4-H2: the auto-closed pair goes away together, as in CodeMirror's own setup (spec §9.1 auto-close).
test('Backspace between an auto-closed pair deletes both', async ({ page }) => {
  await page.goto('./');
  // Auto-close comes with the language chunk, which is there by the first preview.
  await expect(firstPage(page)).toBeVisible({ timeout: 60_000 });
  await openEditorAtEnd(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('x(');
  await expect(page.locator('.cm-activeLine')).toHaveText('x()');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cm-activeLine')).toHaveText('x');
  await page.keyboard.type('[');
  await expect(page.locator('.cm-activeLine')).toHaveText('x[]');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cm-activeLine')).toHaveText('x');
});

// A compile that changes nothing leaves the diagnostics list as it is (M6-T07): a keyboard user's
// focus on an entry stays, and a click isn't lost to the list being rebuilt under it.
test('an unchanged compile keeps the diagnostics list and its focus', async ({ page }) => {
  await page.goto('./');
  await expect(firstPage(page)).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('#let x =\n');
  await expect(page.getByTestId('diagnostics-summary')).toHaveText('1 error');
  const button = page.getByTestId('diagnostic-item').getByRole('button');
  await button.focus();
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByTestId('diagnostics-summary')).toHaveText('1 error');
  await page.waitForTimeout(1500);
  await expect(button).toBeFocused();
});
