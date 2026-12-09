import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// The Outline (spec §9.2, M4-T03): headings across the include tree, and a click jumps to one.
test.describe.configure({ timeout: 120_000 });

const outline = (page: Page) => page.locator('#explorer-pane-outline');
const editor = (page: Page) => page.locator('.cm-content');

async function openThesis(page: Page): Promise<void> {
  await page.goto('./?e2e=1');
  await page.getByTestId('btn-templates').click();
  await page.getByTestId('dialog-templates').locator('.template-card', { hasText: 'Thesis' }).getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('Thesis');
  await page.getByTestId('explorer-mode-outline').click();
}

test('outline lists headings across includes', async ({ page }) => {
  await openThesis(page);
  await expect(outline(page).getByRole('button')).toHaveText(['Introduction', 'Background', 'Outline', 'Method', 'Data']);
});

test('clicking a heading jumps to it', async ({ page }) => {
  await openThesis(page);
  await outline(page).getByRole('button', { name: 'Method' }).click();
  await expect(page.getByTestId('editor-tab').and(page.locator('[aria-selected="true"]'))).toHaveAttribute('data-path', 'chapters/02-method.typ');
  await expect(page.getByTestId('status-cursor')).toHaveText('Ln 3, Col 1');
  // The editor has the focus: typing lands on the heading's line.
  await page.keyboard.type('X');
  await expect(page.locator('.cm-activeLine')).toHaveText('X= Method <ch-method>');
});

test('the outline follows edits after the next compile', async ({ page }) => {
  await openWith(page, { 'main.typ': '= First' });
  await page.getByTestId('explorer-mode-outline').click();
  await expect(outline(page).getByRole('button')).toHaveText(['First']);
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\n== Second');
  await expect(outline(page).getByRole('button')).toHaveText(['First', 'Second']);
});

test('an outline without headings says how to make one, and passes axe', async ({ page }) => {
  await openWith(page, { 'main.typ': 'Just text.' });
  await page.getByTestId('explorer-mode-outline').click();
  await expect(outline(page)).toContainText('No headings yet.');
  await openWith(page, { 'main.typ': '= One\n== Two\n=== Three' }, 'Headings');
  await page.getByTestId('explorer-mode-outline').click();
  await expect(outline(page).getByRole('button')).toHaveCount(3);
  const results = await new AxeBuilder({ page }).include('#explorer-pane-outline').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});
