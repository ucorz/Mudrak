import { readFileSync } from 'node:fs';
import { expect, test } from '../support/csp';

// Built-in templates (spec §9.5): each one, created from the Templates dialog, compiles with no
// errors into at least one page, with no packages and nothing from the network beyond the site.
test.describe.configure({ timeout: 120_000 });
const templates = JSON.parse(readFileSync('public/templates/index.json', 'utf8')) as { id: string; name: string; description: string }[];

test('the index lists six templates, each with a description', () => {
  expect(templates.map(t => t.id)).toEqual(['academic-paper', 'resume', 'math-notes', 'letter', 'slides', 'thesis']);
  for (const t of templates) expect(t.description.length).toBeGreaterThan(10);
});

test.describe('every template compiles', () => {
  for (const template of templates) {
    test(template.id, async ({ page }) => {
      await page.goto('./?e2e=1');
      await page.getByTestId('btn-templates').click();
      const dialog = page.getByTestId('dialog-templates');
      const card = dialog.locator('.template-card', { hasText: template.name });
      await expect(card).toContainText(template.description);
      await card.getByRole('button', { name: 'Create' }).click();
      await expect(page.getByTestId('project-switcher')).toHaveText(template.name);
      await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
      expect(await page.getByTestId('page').count()).toBeGreaterThanOrEqual(1);
      await expect(page.getByTestId('preview-error-badge')).toBeHidden();
      await expect(page.locator('#diagnostics .error')).toHaveCount(0);
    });
  }
});
