import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// Help and shortcuts (spec §9.6, §10, M4-T05): the header's Help button and `?` open one lazy dialog.
test.describe.configure({ timeout: 120_000 });

test('the Help button and ? open Help and shortcuts', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Help' });
  const help = page.getByTestId('dialog-help');
  await expect(page.locator('#btn-help')).toBeVisible();
  await page.locator('#btn-help').click();
  await expect(help).toBeVisible();
  for (const keys of ['Mod+Shift+E', 'Alt/Option+Shift+F', 'Mod+Shift+F', 'Mod+B / Mod+I']) await expect(help.locator('kbd', { hasText: keys }).first()).toBeVisible();
  // The about, privacy, terms and licence pages are reachable from the app (review M6-R, M6-H2).
  for (const [name, file] of [['About Mudrak', 'about.html'], ['Privacy', 'privacy.html'], ['Terms', 'terms.html'], ['Licences', 'LICENSES/third-party.txt']]) {
    await expect(help.getByRole('link', { name, exact: true })).toHaveAttribute('href', new RegExp(`/${file.replace('.', '\\.')}$`));
  }
  // Where to learn Typst (M6-U6): typst.app's tutorial and reference, and Typst Universe, each in a new tab.
  for (const [name, href] of [['Typst tutorial', 'https://typst.app/docs/tutorial/'], ['Typst reference', 'https://typst.app/docs/reference/'], ['Typst Universe', 'https://typst.app/universe/']]) {
    const link = help.getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  const results = await new AxeBuilder({ page }).include('[data-testid="dialog-help"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();

  // Outside the editor, ? opens it; inside, ? is typed.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('?');
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('editor').click();
  await page.keyboard.press('End');
  await page.keyboard.type('?');
  await expect(page.locator('.cm-content')).toContainText('= Help?');
  await expect(help).toBeHidden();
});

test('the palette opens Help', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Help' });
  await page.keyboard.press('ControlOrMeta+Shift+P');
  const palette = page.getByTestId('dialog-palette');
  await expect(palette.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('Help and keyboard');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dialog-help')).toBeVisible();
});
