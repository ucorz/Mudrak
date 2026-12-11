import AxeBuilder from '@axe-core/playwright';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../support/csp';

// The landing page opened straight from disk (M6-T06): no console error, no policy violation, axe clean.
const LANDING = new URL('../../docs/landing/index.html', import.meta.url);

test('the landing page opens from disk cleanly', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'One browser is enough for a static page.');
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`file://${fileURLToPath(LANDING)}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ucorz');
  expect(await page.locator('img[src="ucorz.svg"]').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: 'Open Mudrak' })).toHaveAttribute('href', 'https://ucorz.github.io/Mudrak/');
  // axe would fetch the stylesheet to read its rules (from file:// it counts as another origin), and
  // the page's own policy rightly blocks that; the rules it checks here use computed styles.
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page }).options({ preload: false }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations, scheme).toEqual([]);
  }
  expect(errors).toEqual([]);
});
