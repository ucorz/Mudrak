import { expect, type Page } from '@playwright/test';
import { FONT_FILES } from '../../src/core/constants';

// What the service worker's engine, font and tool caches hold, by URL path (spec §8.1).
export async function cachedPaths(page: Page): Promise<{ engine: string[]; fonts: string[]; tools: string[] }> {
  return page.evaluate(async () => {
    const out: { engine: string[]; fonts: string[]; tools: string[] } = { engine: [], fonts: [], tools: [] };
    for (const name of await caches.keys()) {
      const kind = (['engine', 'fonts', 'tools'] as const).find(k => name.startsWith(`mudrak-${k}-`));
      if (!kind) continue;
      const keys = await (await caches.open(name)).keys();
      out[kind].push(...keys.map(request => new URL(request.url).pathname));
    }
    return out;
  });
}

// Both engine WASM files, every default font and the font manifest, and the formatter's WASM in the
// tools cache (M4-C1): what a warm-up stores.
export async function expectWarmCaches(page: Page): Promise<void> {
  await expect.poll(async () => {
    const { engine, fonts, tools } = await cachedPaths(page);
    return {
      compiler: engine.some(p => /\/typst_ts_web_compiler_bg-[^/]+\.wasm$/.test(p)),
      renderer: engine.some(p => /\/typst_ts_renderer_bg-[^/]+\.wasm$/.test(p)),
      manifest: fonts.some(p => p.endsWith('/fonts/manifest.json')),
      fonts: FONT_FILES.filter(file => fonts.some(p => p.endsWith(`/fonts/${file}`))).length,
      formatter: tools.some(p => /\/typstyle_wasm_bg-[^/]+\.wasm$/.test(p)),
    };
  }, { timeout: 90_000 }).toEqual({ compiler: true, renderer: true, manifest: true, fonts: FONT_FILES.length, formatter: true });
}

// The first visit starts the engine download before the new worker controls the page; the worker
// fills its caches afterwards, when the page asks it to warm up.
export async function openWarm(page: Page): Promise<void> {
  await page.goto('./?e2e=1&sw=1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  await expect(page.locator('[data-testid="page"] svg').first()).toBeVisible({ timeout: 60_000 });
  await expectWarmCaches(page);
}
