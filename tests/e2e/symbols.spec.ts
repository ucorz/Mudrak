import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// Symbols (spec §9.2, M4-T02): `sym.` completion with glyphs, and the symbol picker.
test.describe.configure({ timeout: 120_000 });

const editor = (page: Page) => page.locator('.cm-content');
const picker = (page: Page) => page.getByTestId('dialog-symbols');

async function typeAtEnd(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}

test('sym completions', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await typeAtEnd(page, '$ sym.arrow.');
  const option = page.locator('.cm-tooltip-autocomplete [role="option"]', { has: page.locator('.cm-completionLabel', { hasText: /^arrow\.r$/ }) });
  await expect(option).toBeVisible();
  await expect(option.locator('.cm-completionDetail')).toHaveText('→');
});

test('symbol picker inserts', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await typeAtEnd(page, 'Endless ');
  await page.getByRole('button', { name: 'Insert symbol' }).click();
  await picker(page).getByRole('searchbox', { name: 'Search symbols' }).fill('infinity');
  await picker(page).getByRole('button', { name: 'infinity', exact: true }).click();
  await expect(picker(page)).toBeHidden();
  await expect(editor(page)).toContainText('Endless #sym.infinity');
  // The editor has the focus back, so typing goes on after the symbol.
  await page.keyboard.type(' more');
  await expect(editor(page)).toContainText('Endless #sym.infinity more');
});

test('Enter in the search inserts the first match, inside math without a #', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  await typeAtEnd(page, '$ x ');
  await page.getByRole('button', { name: 'Insert symbol' }).click();
  await picker(page).getByRole('searchbox', { name: 'Search symbols' }).fill('alpha');
  await expect(picker(page)).toContainText('2 symbols');
  await page.keyboard.press('Enter');
  await expect(editor(page)).toContainText('$ x sym.alpha');
});

// A tab that another tab's lock makes read-only (spec §8.5) can't insert one either.
test('a read-only tab cannot open the symbol picker', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Main' });
  const second = await page.context().newPage();
  await second.goto('./?e2e=1');
  await expect(second.getByTestId('banner-other-tab')).toBeVisible();
  await expect(second.getByRole('button', { name: 'Insert symbol' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Insert symbol' })).toBeEnabled();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the symbol picker passes axe in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openWith(page, { 'main.typ': '= Main' });
    await page.getByRole('button', { name: 'Insert symbol' }).click();
    await picker(page).getByRole('searchbox', { name: 'Search symbols' }).fill('arrow.r');
    await expect(picker(page).getByRole('button', { name: 'arrow.r', exact: true })).toBeVisible();
    const results = await new AxeBuilder({ page }).include('[data-testid="dialog-symbols"]').withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);
  });
}
