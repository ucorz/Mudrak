import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Download, Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { expect, test } from '../support/csp';
import { item, openWith, recordDownloadTypes } from '../support/projects';

// Project export (spec §6.8): the whole project as a zip with `.typst-manifest.json` (§11.2), and the
// file open in the editor.
const FILES = { 'main.typ': '= Hello\n#include "chapters/a.typ"', 'chapters/a.typ': '= Chapter A' };
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

async function exportAs(page: Page, testid: string): Promise<Download> {
  await page.getByTestId('btn-export').click();
  const downloading = page.waitForEvent('download');
  await page.getByTestId(testid).click();
  return downloading;
}
async function unzipped(download: Download): Promise<Record<string, Uint8Array>> {
  return unzipSync(new Uint8Array(readFileSync(await download.path())));
}

test('exports the project as zip', async ({ page }) => {
  await openWith(page, FILES, 'My Thesis');
  const download = await exportAs(page, 'export-zip');
  expect(download.suggestedFilename()).toBe('my-thesis.zip');
  const zip = await unzipped(download);
  expect(Object.keys(zip).sort()).toEqual(['.typst-manifest.json', 'chapters/a.typ', 'main.typ']);
  expect(text(zip['main.typ'])).toBe(FILES['main.typ']);
  const manifest = JSON.parse(text(zip['.typst-manifest.json'])) as { schema: number; name: string; mainFile: string; files: { path: string; sha256: string; size: number }[] };
  expect(manifest).toMatchObject({ schema: 1, name: 'My Thesis', mainFile: 'main.typ' });
  expect(manifest.files.map(f => f.path)).toEqual(['chapters/a.typ', 'main.typ']);
  for (const f of manifest.files) {
    expect(f.sha256).toBe(sha256(zip[f.path]));
    expect(f.size).toBe(zip[f.path].byteLength);
  }
});

test('Download project in the project menu gives the same zip', async ({ page }) => {
  await openWith(page, FILES, 'My Thesis');
  await page.getByRole('button', { name: 'Project actions' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Download project' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('my-thesis.zip');
  expect(Object.keys(await unzipped(download)).sort()).toEqual(['.typst-manifest.json', 'chapters/a.typ', 'main.typ']);
});

test('exports the current file', async ({ page }) => {
  await openWith(page, FILES, 'My Thesis');
  await page.getByTestId('file-tree').getByText('chapters').click();
  await item(page, 'chapters/a.typ').click();
  await expect(page.locator('.cm-content')).toContainText('= Chapter A');
  // The last keystrokes are in the file, saved or not.
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' typed');
  const types = await recordDownloadTypes(page);
  const download = await exportAs(page, 'export-file');
  expect(download.suggestedFilename()).toBe('a.typ');
  expect(readFileSync(await download.path(), 'utf8')).toBe('= Chapter A typed');
  expect(await types()).toEqual(['application/octet-stream']);
});

// Review M2-R: "Current file" exported the last text file while an image tab was shown.
test('exports the file shown, even an image', async ({ page }) => {
  await openWith(page, { ...FILES, 'figure.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' }, 'My Thesis');
  await item(page, 'figure.svg').click();
  await expect(page.getByTestId('image-viewer')).toBeVisible();
  const download = await exportAs(page, 'export-file');
  expect(download.suggestedFilename()).toBe('figure.svg');
});
