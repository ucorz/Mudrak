import { expect, test } from '../support/csp';

// Spec §12.2's policy, its lines joined on single spaces (copied from the spec, not from the plugin).
const POLICY = [
  "default-src 'self';",
  "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client;",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;",
  "img-src 'self' data: blob:;",
  "font-src 'self';",
  "connect-src 'self' https://packages.typst.org https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com/gsi/;",
  'frame-src https://accounts.google.com/gsi/;',
  "worker-src 'self';",
  "manifest-src 'self';",
  "object-src 'none';",
  "base-uri 'none';",
  "form-action 'none'",
].join(' ');

test.describe.configure({ timeout: 120_000 });

// A <meta> policy governs what the parser meets after it, so the served page is what counts. The live
// <head> isn't: CodeMirror's style-mod inserts its <style> as the first child once the editor mounts.
test('CSP meta is first in head and exact', async ({ page }) => {
  // The navigation's own response: the page the browser parsed.
  const response = await page.goto('./');
  const html = (await response?.text()) ?? '';
  const first = await page.evaluate(html => {
    const el = new DOMParser().parseFromString(html, 'text/html').head.firstElementChild;
    return el ? { tag: el.tagName, equiv: el.getAttribute('http-equiv'), content: el.getAttribute('content') } : null;
  }, html);
  expect(first).toEqual({ tag: 'META', equiv: 'Content-Security-Policy', content: POLICY });
  // The policy is still in force in the running page.
  await expect(page.locator('head meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', POLICY);
});

// Spec §12.2 item 6 (review M6-R): a framed copy changes nothing. It opens read-only, without taking
// the project from another tab and without offering to.
test('framed page edits nothing', async ({ page, baseURL }) => {
  await page.setContent(`<iframe src="${baseURL}" width="1000" height="700"></iframe>`);
  const app = page.frameLocator('iframe');
  await expect(app.getByTestId('banner-framed')).toBeVisible();
  await expect(app.locator('.cm-content')).toContainText('A Short Paper');
  const before = await app.locator('.cm-content').textContent();
  await app.locator('.cm-content').click();
  await page.keyboard.type('typed');
  await expect(app.locator('.cm-content')).toHaveText(before ?? '');
  await expect(app.getByTestId('btn-new-file')).toHaveCount(0);
  await expect(app.getByTestId('banner-other-tab')).toHaveCount(0);
});

test('framed page shows the banner', async ({ page, baseURL }) => {
  await page.setContent(`<iframe src="${baseURL}" width="1000" height="700"></iframe>`);
  const app = page.frameLocator('iframe');
  await expect(app.getByTestId('banner-framed')).toBeVisible();
  await expect(app.getByTestId('banner-framed')).toHaveText("Mudrak can't run inside another site. Open it directly.");
  await expect(app.getByTestId('btn-export')).toBeDisabled();
});

// Spec §12.2 item 2: an SVG image with a script and an onload handler runs nothing in the preview.
test('an SVG image with a script runs nothing', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', d => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await page.goto('./?e2e=1');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><script>alert(1)</script><rect width='10' height='10' fill='red' onload='alert(2)'/></svg>`;
  await page.evaluate(async text => {
    type Hook = { engine: import('../../src/engine/client').EngineClient; preview: import('../../src/app/preview/preview').PreviewApi; booted: Promise<void> };
    const { engine, preview, booted } = (window as unknown as { __mudrak: Hook }).__mudrak;
    await booted;
    await engine.ready;
    engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text }] });
    await preview.show(await engine.compile('main.typ'));
  }, `#image(bytes("${svg}"), width: 2cm)`);
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible();
  await expect(page.locator('[data-testid="card-preview"] script')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(dialogs).toEqual([]);
});
