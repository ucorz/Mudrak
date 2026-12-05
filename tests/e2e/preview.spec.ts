import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { MSG } from '../../src/core/messages';

// The preview with the real engine. Documents are opened through window.__mudrak (?e2e=1); the first
// test in a worker downloads and compiles the 30 MB compiler, so the timeout is generous.
test.describe.configure({ timeout: 120_000 });

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../fixtures/docs/${name}`, import.meta.url)), 'utf8');
const pageSvgs = (page: Page) => page.locator('[data-testid="page"] svg');

// Clicks the middle of the n-th link on the first page, as a person does. In WebKit the text layer
// over a link takes the click, so Playwright's own check that the link is the click target fails.
async function clickLink(page: Page, n: number) {
  const box = await page.locator('[data-testid="page"][data-index="0"] a').nth(n).boundingBox();
  if (!box) throw new Error(`link ${n} is not on screen`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

type Hook = {
  engine: import('../../src/engine/client').EngineClient;
  preview: import('../../src/app/preview/preview').PreviewApi;
  booted: Promise<void>;
};

async function openDocument(page: Page, text: string) {
  return page.evaluate(async text => {
    const { engine, preview, booted } = (window as unknown as { __mudrak: Hook }).__mudrak;
    await booted;
    await engine.ready;
    engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text }] });
    const result = await engine.compile('main.typ');
    await preview.show(result);
    return { ok: result.ok, pages: result.pages.length };
  }, text);
}

test('shows the template page', async ({ page }) => {
  await page.goto('./');
  await expect(pageSvgs(page).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('engine-progress')).toBeHidden();
  await expect(page.locator('[data-testid="card-preview"] script')).toHaveCount(0);
});

test('keeps at most 12 pages rendered', async ({ page }) => {
  await page.goto('./?e2e=1');
  expect(await openDocument(page, fixture('long.typ'))).toEqual({ ok: true, pages: 60 });
  // At 25 % about twenty pages fit in the viewport and one screen around it, so the limit applies.
  const seen = await page.evaluate(async () => {
    const { preview } = (window as unknown as { __mudrak: Hook }).__mudrak;
    preview.setZoom(0.25);
    const scroller = document.querySelector<HTMLElement>('[data-testid="preview"]');
    if (!scroller) throw new Error('no preview');
    const count = () => scroller.querySelectorAll('[data-testid="page"] svg').length;
    let max = count();
    new MutationObserver(() => { max = Math.max(max, count()); }).observe(scroller, { childList: true, subtree: true });
    const frames = (n: number) => new Promise<void>(resolve => {
      const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
      step(n);
    });
    await frames(10);
    for (let y = 0; y <= scroller.scrollHeight; y += scroller.clientHeight / 2) {
      scroller.scrollTop = y;
      await frames(6);
    }
    await frames(30);
    return { max, last: scroller.querySelector('[data-index="59"] svg') !== null };
  });
  expect(seen.max).toBeLessThanOrEqual(12);
  expect(seen.max).toBe(12);
  expect(seen.last).toBe(true);
  await expect(page.getByTestId('page-indicator')).toContainText('/ 60');
});

test('blocks javascript links', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', d => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await page.goto('./?e2e=1');
  await openDocument(page, fixture('links.typ'));
  const url = page.url();
  await clickLink(page, 0);
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.linkBlocked);
  expect(page.url()).toBe(url);
  expect(dialogs).toEqual([]);
});

test('opens external links in a new tab without an opener', async ({ page }) => {
  await page.goto('./?e2e=1');
  await openDocument(page, fixture('links.typ'));
  await page.evaluate(() => {
    const w = window as unknown as { __opened: unknown[]; open: (...args: unknown[]) => null };
    w.open = (...args) => { w.__opened = args; return null; };
  });
  await clickLink(page, 1);
  expect(await page.evaluate(() => (window as unknown as { __opened: unknown[] }).__opened))
    .toEqual(['https://typst.app', '_blank', 'noopener,noreferrer']);
});

test('internal links scroll to their target', async ({ page }) => {
  await page.goto('./?e2e=1');
  await openDocument(page, fixture('links.typ'));
  await expect(page.getByTestId('page-indicator')).toHaveText('1 / 2');
  await clickLink(page, 2);
  await expect(page.getByTestId('page-indicator')).toHaveText('2 / 2');
  const scrolled = await page.getByTestId('preview').evaluate(el => el.scrollTop);
  expect(scrolled).toBeGreaterThan(0);
});

test('zoom buttons change the zoom level', async ({ page }) => {
  await page.goto('./?e2e=1');
  await openDocument(page, '= Zoom\nSome text.');
  const svg = pageSvgs(page).first();
  await expect(svg).toBeVisible();
  await expect(page.getByTestId('btn-fit-width')).toHaveAttribute('aria-pressed', 'true');
  const before = { level: await page.getByTestId('zoom-level').textContent(), width: Number(await svg.getAttribute('width')) };
  await page.getByTestId('btn-zoom-in').click();
  await expect(page.getByTestId('zoom-level')).not.toHaveText(before.level ?? '');
  expect(Number(await svg.getAttribute('width'))).toBeGreaterThan(before.width);
  await expect(page.getByTestId('btn-fit-width')).toHaveAttribute('aria-pressed', 'false');
  const zoomed = await page.getByTestId('zoom-level').textContent();
  await page.getByTestId('btn-zoom-out').click();
  await page.getByTestId('btn-zoom-out').click();
  await expect(page.getByTestId('zoom-level')).not.toHaveText(zoomed ?? '');
  expect(Number(await svg.getAttribute('width'))).toBeLessThan(before.width);
  await page.getByTestId('btn-fit-width').click();
  await expect(page.getByTestId('zoom-level')).toHaveText(before.level ?? '');
});

test('last good render stays on error', async ({ page }) => {
  await page.goto('./?e2e=1');
  await openDocument(page, '= Good\nThis compiles.');
  await expect(pageSvgs(page)).toHaveCount(1);
  const badge = page.getByTestId('preview-error-badge');
  await expect(badge).toBeHidden();
  const result = await page.evaluate(async () => {
    const { engine, preview } = (window as unknown as { __mudrak: Hook }).__mudrak;
    engine.updateFile({ path: 'main.typ', text: '= Good\nThis compiles.\n#let x =' });
    const r = await engine.compile('main.typ');
    await preview.show(r);
    return r.ok;
  });
  expect(result).toBe(false);
  await expect(badge).toHaveText('1 error');
  await expect(pageSvgs(page)).toHaveCount(1);
  await expect(page.locator('[data-testid="page"] svg').first()).toContainText('This compiles');
});
