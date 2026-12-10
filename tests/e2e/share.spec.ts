import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// Share links (spec §9.4, M4-T08): a single-file project's text in `#share=…`, opened as a new project.
test.describe.configure({ timeout: 120_000 });

test('a copied share link opens as a new project', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWith(page, { 'main.typ': '= Shared here\nनमस्ते 😀' });
  await page.getByTestId('btn-share').click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.shareCopied);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#share=[A-Za-z0-9_-]+$/);
  const other = await page.context().newPage();
  await other.goto(link);
  await expect(other.getByTestId('project-switcher')).toHaveText('Shared document');
  await expect(other.locator('.cm-line')).toHaveText(['= Shared here', 'नमस्ते 😀']);
  expect(new URL(other.url()).hash).toBe('');
});

test('damaged link shows a message', async ({ page }) => {
  await page.goto('./?e2e=1#share=!!!');
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.shareInvalid);
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.getByTestId('project-switcher')).not.toHaveText('Shared document');
});

test('a project with several files says to export a zip instead', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main', 'other.typ': '= Other' });
  await page.getByTestId('btn-share').click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.shareMultiFile);
});
