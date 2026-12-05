import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';

// PDF export from the worker (spec §6.8). A fresh context opens the Academic Paper template.
test.describe.configure({ timeout: 120_000 });

async function ready(page: Page) {
  await page.goto('./');
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
}

async function expectPdf(download: import('@playwright/test').Download) {
  expect(download.suggestedFilename()).toBe('academic-paper.pdf');
  const path = await download.path();
  expect(readFileSync(path).subarray(0, 5).toString('latin1')).toBe('%PDF-');
}

test('exports a PDF', async ({ page }) => {
  await ready(page);
  const url = page.url();
  await page.getByTestId('btn-export').click();
  await expect(page.getByTestId('dialog-export')).toBeVisible();
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-pdf').click();
  await expectPdf(await downloading);
  await expect(page.getByTestId('dialog-export')).toBeHidden();
  expect(page.url()).toBe(url);
});

test('Mod+Shift+E exports a PDF', async ({ page }) => {
  await ready(page);
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+E');
  await expectPdf(await downloading);
});
