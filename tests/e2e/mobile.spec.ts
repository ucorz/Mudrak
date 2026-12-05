import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const CARDS = ['card-explorer', 'card-editor', 'card-preview'];

test.describe('phone layout', () => {
  test('phone shows one panel', async ({ page }) => {
    await page.goto('./');
    for (const id of ['phone-tab-files', 'phone-tab-editor', 'phone-tab-preview']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }

    const visibleCards = async () => {
      const shown: string[] = [];
      for (const id of CARDS) if (await page.getByTestId(id).isVisible()) shown.push(id);
      return shown;
    };
    await expect.poll(visibleCards).toHaveLength(1);

    await page.getByTestId('phone-tab-preview').tap();
    await expect(page.getByTestId('card-preview')).toBeVisible();
    await expect(page.getByTestId('phone-tab-preview')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(visibleCards).toEqual(['card-preview']);

    const noSideScroll = await page.evaluate(() => {
      const el = document.scrollingElement ?? document.documentElement;
      return el.scrollWidth <= window.innerWidth;
    });
    expect(noSideScroll).toBe(true);
  });

  // A recompile while the editor tab is open (the preview hidden) keeps the page being read.
  test('the preview keeps its place across a recompile in the editor tab', async ({ page }) => {
    test.setTimeout(120_000);
    const long = readFileSync(fileURLToPath(new URL('../fixtures/docs/long.typ', import.meta.url)), 'utf8');
    await page.goto('./?e2e=1');
    await page.getByTestId('phone-tab-preview').tap();
    await page.evaluate(async text => {
      type Hook = { engine: import('../../src/engine/client').EngineClient; preview: import('../../src/app/preview/preview').PreviewApi; booted: Promise<void> };
      const { engine, preview, booted } = (window as unknown as { __mudrak: Hook }).__mudrak;
      await booted;
      await engine.ready;
      engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text }] });
      await preview.show(await engine.compile('main.typ'));
      preview.goToPage(20);
    }, long);
    await expect(page.getByTestId('page-indicator')).toHaveText('21 / 60');

    await page.getByTestId('phone-tab-editor').tap();
    await expect(page.getByTestId('card-preview')).toBeHidden();
    // The recompile makes every page twice as tall, so a kept pixel offset would land on page 11.
    await page.evaluate(async text => {
      type Hook = { engine: import('../../src/engine/client').EngineClient; preview: import('../../src/app/preview/preview').PreviewApi };
      const { engine, preview } = (window as unknown as { __mudrak: Hook }).__mudrak;
      engine.updateFile({ path: 'main.typ', text });
      await preview.show(await engine.compile('main.typ'));
    }, long.replace('height: 10cm', 'height: 20cm'));
    await page.getByTestId('phone-tab-preview').tap();
    await expect(page.getByTestId('page-indicator')).toHaveText('21 / 60');
    await expect(page.locator('[data-testid="page"][data-index="20"] svg')).toBeVisible();
  });
});
