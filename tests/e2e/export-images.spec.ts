import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { PREVIEW } from '../../src/core/constants';
import { expect, test } from '../support/csp';
import { recordDownloadTypes } from '../support/projects';

// PNG and SVG page export (spec §6.8, M4-T06). A fresh context opens the Academic Paper template.
test.describe.configure({ timeout: 120_000 });

async function ready(page: Page) {
  await page.goto('./');
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
}
async function choose(page: Page, scale: string, pages: string) {
  await page.getByTestId('btn-export').click();
  const dialog = page.getByTestId('dialog-export');
  await dialog.getByLabel('Scale').selectOption(scale);
  await dialog.getByLabel('Pages').selectOption(pages);
}

test('exports the current page as PNG', async ({ page }) => {
  await ready(page);
  const types = await recordDownloadTypes(page);
  await choose(page, '2', 'current');
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-png').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('academic-paper-p01.png');
  const bytes = readFileSync(await download.path());
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(bytes.subarray(12, 16).toString('latin1')).toBe('IHDR');
  expect(Math.abs(bytes.readUInt32BE(16) - Math.round(595.28 * PREVIEW.pxPerPt * 2))).toBeLessThanOrEqual(1);
  // The image comes from the user's document, so it downloads as a plain file (spec §12.2 item 3). The
  // page's SVG gets an object URL too, to be drawn; the download's URL is the last one made.
  expect((await types()).at(-1)).toBe('application/octet-stream');
  await expect(page.getByTestId('dialog-export')).toBeHidden();
});

test('exports all pages as SVG in a zip', async ({ page }) => {
  await ready(page);
  const count = await page.getByTestId('page').count();
  await choose(page, '1', 'all');
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-svg').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('academic-paper-svg.zip');
  const files = unzipSync(readFileSync(await download.path()));
  const names = Object.keys(files).sort();
  expect(names).toHaveLength(count);
  expect(names.every(n => n.endsWith('.svg'))).toBe(true);
  for (const name of names) {
    const svg = new TextDecoder().decode(files[name]);
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('<script');
  }
});
