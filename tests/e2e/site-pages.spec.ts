import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';

// The site's static pages and the app's metadata (spec §10 Branding assets, §12.4, §18; M6-T01).
// about.html is the OAuth home page Google's brand verification reads.

const SITE_POLICY = "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'";

async function expectStatic(page: Page, path: string) {
  await page.goto(path);
  expect(await page.locator('script').count()).toBe(0);
  const first = await page.evaluate(() => {
    const el = document.head.firstElementChild;
    return el ? [el.tagName, el.getAttribute('http-equiv'), el.getAttribute('content')] : null;
  });
  expect(first).toEqual(['META', 'Content-Security-Policy', SITE_POLICY]);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
}

test('site pages have no scripts and no violations', async ({ page }) => {
  await expectStatic(page, './about.html');
  await expectStatic(page, './privacy.html');
  await expectStatic(page, './terms.html');
});

test('about page has what Google checks', async ({ page }) => {
  await page.goto('./about.html');
  const logo = page.locator('img[src="brand/ucorz.svg"]');
  await expect(logo).toBeVisible();
  expect(await logo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mudrak');
  await expect(page.locator('main p').first()).toContainText('Typst');
  await expect(page.getByRole('link', { name: 'Privacy' }).first()).toHaveAttribute('href', 'privacy.html');
  await expect(page.getByRole('link', { name: 'Open Mudrak' })).toHaveAttribute('href', './');
  await expect(page.locator('body')).toContainText('not affiliated with Typst GmbH');
  // The bundled packages' licence texts (review M6-R).
  await expect(page.getByRole('link', { name: 'Licences' })).toHaveAttribute('href', 'LICENSES/third-party.txt');
  expect((await page.request.get('./LICENSES/third-party.txt')).ok()).toBe(true);
});

test('privacy page has the data table', async ({ page }) => {
  await page.goto('./privacy.html');
  await expect(page.locator('table tbody tr')).toHaveCount(6);
  await expect(page.locator('body')).toContainText('drive.file');
  await expect(page.locator('body')).toContainText('packages.typst.org');
  await expect(page.getByRole('link', { name: 'About Mudrak' })).toHaveAttribute('href', 'about.html');
  await expect(page.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', 'terms.html');
});

// The terms of service link on Google's Branding page (M6-H2): who provides Mudrak and which law applies.
test('terms page names the provider and the law', async ({ page }) => {
  await page.goto('./terms.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms of Service');
  await expect(page.locator('main')).toContainText('Ujjwal Chowdhury');
  await expect(page.locator('main')).toContainText('the laws of India');
  await expect(page.locator('main')).toContainText('drive.file');
  await expect(page.locator('main').getByRole('link', { name: 'privacy page' })).toHaveAttribute('href', 'privacy.html');
  await expect(page.getByRole('link', { name: 'About Mudrak' })).toHaveAttribute('href', 'about.html');
  await expect(page.getByRole('link', { name: 'Open Mudrak' })).toHaveAttribute('href', './');
  await page.goto('./about.html');
  await expect(page.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', 'terms.html');
});

test('index has metadata', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://ucorz.github.io/Mudrak/');
  expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toMatch(/og-image\.png$/);
  const blocks = page.locator('script[type="application/ld+json"]');
  await expect(blocks).toHaveCount(1);
  const data = JSON.parse((await blocks.textContent()) ?? '{}') as { '@type'?: string; name?: string };
  expect([data['@type'], data.name]).toEqual(['SoftwareApplication', 'Mudrak']);
});
