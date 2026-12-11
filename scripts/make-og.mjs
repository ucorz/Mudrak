// Makes public/og-image.png, the social image (spec §10 Branding assets, M6-T01): the built app in
// a 1200 × 630 window, its starter template compiled, in the light scheme. Ported from gati-chitra.
// Run `npm run build` first; ?e2e=1 keeps the service worker off, so the image shows a fresh visit.
import fs from 'node:fs';
import path from 'node:path';
import { preview } from 'vite';
import { chromium } from '@playwright/test';
import { SETTINGS_KEYS } from '../src/core/constants.ts';

const distPath = path.resolve('dist');
if (!fs.existsSync(path.join(distPath, 'index.html'))) {
  console.error('dist does not exist. Run npm run build first.');
  process.exit(1);
}

const port = 4174;
const server = await preview({ preview: { port, strictPort: true } });
const base = server.config.base;
try {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: 'light' });
    // No notices in the picture: the storage notice counts as just shown (headless Chromium reads as
    // Safari), and a copy made now stops the backup reminder after a reload.
    await page.addInitScript(key => localStorage.setItem(key, String(Date.now())), SETTINGS_KEYS.safariNoticeAt);
    await page.goto(`http://localhost:${port}${base}?e2e=1`);
    await page.waitForFunction(() => typeof window.__mudrak?.setSafeCopy === 'function', null, { timeout: 120_000 });
    await page.evaluate(() => window.__mudrak.setSafeCopy(Date.now()));
    await page.reload();
    // The first page of the starter project, drawn by the engine; then the network settles (fonts).
    await page.locator('[data-testid="page"] svg').first().waitFor({ state: 'visible', timeout: 120_000 });
    await page.waitForLoadState('networkidle');
    const outPath = path.resolve('public/og-image.png');
    await page.screenshot({ path: outPath, type: 'png' });
    console.log(`Wrote ${outPath}`);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
