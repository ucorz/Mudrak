import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { PREVIEW } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { openWith, recordDownloadTypes } from '../support/projects';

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

// Review focus 4 end to end (M4 review): at 3× this page would be 20,000 px wide, past the 16,384 px a
// canvas side may have, so the PNG comes out as wide as a canvas allows.
test('a page too wide for a canvas exports at the widest allowed', async ({ page }) => {
  await openWith(page, { 'main.typ': '#set page(width: 5000pt, height: 100pt)\nWide' });
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await choose(page, '3', 'current');
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-png').click();
  const bytes = readFileSync(await (await downloading).path());
  expect(bytes.subarray(12, 16).toString('latin1')).toBe('IHDR');
  expect(bytes.readUInt32BE(16)).toBeLessThanOrEqual(16_384);
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(16_000);
});

// M4 review: a failure is told in Mudrak's own words (MSG), not the browser's.
test("a page the browser can't draw as a PNG says so", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => { HTMLImageElement.prototype.decode = () => Promise.reject(new DOMException('The source image cannot be decoded.', 'EncodingError')); });
  await choose(page, '1', 'current');
  await page.getByTestId('export-png').click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.imageExportFailed);
});

test.describe('without the service worker', () => {
  // The worker would serve the chunk from its cache; without it the request can be made to fail.
  test.use({ serviceWorkers: 'block' });
  test("image export that can't load says so", async ({ page }) => {
    await page.route(/export-images-[\w-]+\.js$/, route => route.abort());
    await ready(page);
    await choose(page, '1', 'current');
    await page.getByTestId('export-png').click();
    await expect(page.getByTestId('dock-message')).toHaveText(MSG.openFailed);
  });
});
