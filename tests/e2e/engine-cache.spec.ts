import { expect, test } from '../support/csp';
import { expectWarmCaches, openWarm } from '../support/sw-caches';

// Spec §8.1 in every desktop browser: after a first visit the service worker holds the engine and the
// default fonts, and answers from its caches. WebKit's HTTP cache won't keep the 30 MB compiler, so
// before this every Safari visit downloaded it again.
test.describe.configure({ timeout: 180_000 });

const pageSvgs = (page: import('@playwright/test').Page) => page.locator('[data-testid="page"] svg');

test('a first visit caches the engine and every default font', async ({ page }) => {
  await openWarm(page);
});

// While the worker stores the engine, a reload fetches the same file. Chromium failed the page's
// download (net::ERR_CACHE_WRITE_FAILURE) when both requests shared one HTTP-cache entry it couldn't
// write, and the engine never started.
test('a reload during the warm-up still loads the engine', async ({ page }) => {
  await page.goto('./?e2e=1&sw=1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  await expect(pageSvgs(page).first()).toBeVisible({ timeout: 60_000 });
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await expect(pageSvgs(page).first()).toBeVisible({ timeout: 30_000 });
  }
  await expectWarmCaches(page);
});

test('cached files are served from the cache', async ({ page }) => {
  await openWarm(page);
  // A copy marked with a header the server never sends shows which copy the page got.
  const marked = await page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('mudrak-engine-'));
    if (!name) return null;
    const cache = await caches.open(name);
    const request = (await cache.keys()).find(r => /typst_ts_renderer_bg-[^/]+\.wasm$/.test(r.url));
    const cached = request && await cache.match(request);
    if (!request || !cached) return null;
    const headers = new Headers(cached.headers);
    headers.set('x-mudrak-test', 'cached');
    await cache.put(request, new Response(await cached.blob(), { headers }));
    const answer = await fetch(request.url);
    await answer.arrayBuffer();
    return answer.headers.get('x-mudrak-test');
  });
  expect(marked).toBe('cached');
});

// The progress waits 1 s before it shows (PROGRESS_DELAY_MS), so a quick cached start shows nothing.
// A start slower than that may show it, as designed: on a busy CI runner Firefox, which compiles
// the 30 MB module again on each load, took longer than 1 s. So this checks the first second only.
test('a cached engine shows no download in its first second', async ({ page }) => {
  await openWarm(page);
  await page.addInitScript(() => {
    const flags = window as unknown as { mudrakProgressShownAt?: number };
    new MutationObserver(() => {
      const progress = document.querySelector<HTMLElement>('[data-testid="engine-progress"]');
      if (progress && !progress.hidden) flags.mudrakProgressShownAt ??= performance.now();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  });
  await page.reload();
  await expect(pageSvgs(page).first()).toBeVisible({ timeout: 60_000 });
  const shownAt = await page.evaluate(() => (window as unknown as { mudrakProgressShownAt?: number }).mudrakProgressShownAt);
  expect(shownAt ?? Infinity).toBeGreaterThanOrEqual(1000);
});
