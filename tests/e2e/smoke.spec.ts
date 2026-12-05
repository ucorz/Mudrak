import { expect, test } from '../support/csp';

test('loads the app', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Mudrak');
  await expect(page.locator('html[data-app="mudrak"]')).toHaveCount(1);
});
