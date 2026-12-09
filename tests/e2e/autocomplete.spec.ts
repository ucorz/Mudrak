import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { item, openWith } from '../support/projects';

// Autocomplete (spec §9.1, M4-T01): project paths and snippets, in the editor's own colours.
test.describe.configure({ timeout: 120_000 });

const editor = (page: Page) => page.locator('.cm-content');
const list = (page: Page) => page.locator('.cm-tooltip-autocomplete');

// Types on a new line after the document's last one.
async function typeAtEnd(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}

// CodeMirror ignores keys for the list's first 75 ms on screen (its interactionDelay), so a key pressed
// the moment the list shows can still go to the text.
const settle = (page: Page) => page.waitForTimeout(150);

test('completes image paths', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await page.getByTestId('btn-import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('menu-import-folder').click();
  await (await chooser).setFiles('tests/fixtures/projects/multi-file');
  await page.getByTestId('dialog-import-report').getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('multi-file');
  await expect(item(page, 'main.typ')).toBeVisible();

  await typeAtEnd(page, '#image("');
  await expect(list(page).getByRole('option')).toHaveText(['images/fig.svg', 'images/photo.png']);
  await settle(page);
  await page.keyboard.press('Enter');
  await expect(list(page)).toBeHidden();
  await expect(page.locator('.cm-activeLine')).toHaveText('#image("images/fig.svg")');
});

test('completes a snippet', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await typeAtEnd(page, 'fig');
  await list(page).getByRole('option', { name: /figure/ }).click();
  await expect(editor(page)).toContainText('#figure(');
  await expect(page.locator('.cm-line', { hasText: 'caption: [caption],' })).toHaveCount(1);
});

test('no snippet takes over the end of a sentence', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await typeAtEnd(page, 'See the table');
  await settle(page);
  await expect(list(page)).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(editor(page)).not.toContainText('#table(');
});

// Lists with rows that aren't selected: two paths, then every snippet with its detail text.
for (const scheme of ['light', 'dark'] as const) {
  test(`the completion list keeps its contrast in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWith(page, { 'main.typ': '= Main', 'a.typ': 'A', 'b.typ': 'B' });
    await expect(page.locator('html')).toHaveAttribute('data-scheme', scheme);
    const contrast = async () => {
      const results = await new AxeBuilder({ page }).include('.cm-tooltip-autocomplete').withRules(['color-contrast']).analyze();
      expect(results.violations).toEqual([]);
    };
    await typeAtEnd(page, '#include "');
    await expect(list(page).getByRole('option')).toHaveText(['a.typ', 'b.typ']);
    await contrast();
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+Space');
    await expect(list(page).getByRole('option')).toHaveCount(6);
    await contrast();
  });
}
