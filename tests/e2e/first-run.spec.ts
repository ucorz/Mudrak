import { expect, test } from '@playwright/test';
import { MSG } from '../../src/core/messages';

// A fresh browser context has empty storage, so every test here is a first visit.
test.describe.configure({ timeout: 120_000 });

test('first visit shows the compiled template', async ({ page }) => {
  await page.goto('./');
  const rendered = page.locator('[data-testid="page"] svg');
  await expect(rendered.first()).toBeVisible({ timeout: 60_000 });
  // The Academic Paper template is two A4 pages with Typst 0.15.1 (DECISIONS.md, M1-T10).
  await expect.poll(() => rendered.count()).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('preview')).toContainText('A Short Paper');
  await expect(page.getByTestId('diagnostic-item')).toHaveCount(0);
  await expect(page.getByTestId('diagnostics-summary')).toHaveText('');
  await expect(page.getByTestId('preview-error-badge')).toBeHidden();
  await expect(page.getByTestId('editor')).toContainText('#set document(title: "A Short Paper", author: "Your Name")');
});

test('edits survive a reload', async ({ page }) => {
  await page.goto('./');
  const editor = page.getByTestId('editor');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('Hello Mudrak');
  await expect(page.getByTestId('status-save')).toHaveText(MSG.savedLocally);
  await page.reload();
  // CodeMirror keeps only the lines near its viewport in the DOM, so look at the end, where the text is.
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await expect(page.getByTestId('editor')).toContainText('Hello Mudrak');
  await expect(page.getByTestId('preview')).toContainText('Hello Mudrak', { timeout: 60_000 });
});

test('Mod+S saves at once', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('editor').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('Saved now');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByTestId('status-save')).toHaveText(MSG.savedLocally, { timeout: 300 });
});
