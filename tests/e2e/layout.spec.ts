import AxeBuilder from '@axe-core/playwright';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

test.describe('studio layout', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('three cards on desktop', async ({ page }) => {
    await page.goto('./');
    for (const id of ['card-explorer', 'card-editor', 'card-preview', 'dock', 'status-bar']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    for (const id of ['phone-tab-files', 'phone-tab-editor', 'phone-tab-preview']) {
      await expect(page.getByTestId(id)).toBeHidden();
    }
  });

  test('splitter moves with arrow keys', async ({ page }) => {
    await page.goto('./');
    const explorer = page.getByTestId('card-explorer');
    const before = (await explorer.boundingBox())!.width;
    await page.getByTestId('splitter-left').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await explorer.boundingBox())!.width).toBe(before + 32);

    await page.reload();
    await expect.poll(async () => (await page.getByTestId('card-explorer').boundingBox())!.width).toBe(before + 32);
  });

  test('dock collapses and remembers', async ({ page }) => {
    await page.goto('./');
    const toggle = page.getByTestId('dock-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#dock-body')).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#dock-body')).toBeHidden();

    await page.reload();
    await expect(page.getByTestId('dock-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#dock-body')).toBeHidden();
    await expect(page.getByTestId('dock-message')).toHaveAttribute('aria-live', 'polite');
  });

  // A narrow dock gives a long message a row of its own under the title and buttons; it used to be
  // squeezed between them into a column a few words wide (M6-U4). A wide dock keeps it on one row.
  test('a long dock message stays readable in a narrow dock', async ({ page }) => {
    const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
    const placeMessage = () => page.getByTestId('dock-message').evaluate((el, text) => { el.textContent = text; }, MSG.backupReminder);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto('./');
    await placeMessage();
    const narrow = { message: await box('dock-message'), toggle: await box('dock-toggle'), dock: await box('dock') };
    expect(narrow.message.width).toBeGreaterThan(narrow.dock.width * 0.85);
    expect(narrow.message.y).toBeGreaterThanOrEqual(narrow.toggle.y + narrow.toggle.height - 1);
    expect(narrow.message.height).toBeLessThan(60);
    await page.setViewportSize({ width: 1800, height: 900 });
    await page.reload();
    await placeMessage();
    const wide = { message: await box('dock-message'), toggle: await box('dock-toggle') };
    expect(wide.message.y).toBeLessThan(wide.toggle.y + wide.toggle.height);
    // An empty message takes no room, so the dock is one row again, but stays rendered: it is the
    // live region, and a screen reader may miss text put into a region that was display: none.
    const message = page.getByTestId('dock-message');
    await message.evaluate(el => { el.textContent = ''; });
    await page.setViewportSize({ width: 1024, height: 700 });
    await expect.poll(() => message.evaluate(el => el.getBoundingClientRect().height)).toBe(0);
    expect(await message.evaluate(el => getComputedStyle(el).display)).not.toBe('none');
  });

  test('Mod+\\ toggles the explorer', async ({ page }) => {
    await page.goto('./');
    const explorer = page.getByTestId('card-explorer');
    await expect(explorer).toBeVisible();
    await page.keyboard.press('ControlOrMeta+Backslash');
    await expect(explorer).toBeHidden();
    await expect(page.getByTestId('card-editor')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+Backslash');
    await expect(explorer).toBeVisible();
  });

  test('axe finds no violations on the empty shell', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('card-editor')).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  // The axe test above once found the switcher button with no name: it was empty until the project
  // list had been read. Every state of the button after each DOM change is recorded here.
  test('the project switcher has a name from the start', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __switcherNames: string[] }).__switcherNames = seen;
      new MutationObserver(() => {
        const button = document.querySelector('[data-testid="project-switcher"]');
        const text = button?.textContent ?? null;
        if (text !== null && text !== seen[seen.length - 1]) seen.push(text);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto('./');
    await expect(page.getByTestId('project-switcher')).toHaveText('Academic Paper');
    const seen = await page.evaluate(() => (window as unknown as { __switcherNames: string[] }).__switcherNames);
    expect(seen).toEqual(['Academic Paper']);
  });

  // Linux WebKit draws an unstyled button grey (#c0c0c0), and CI's axe run failed the dock's Reload
  // on contrast (4.07:1). That grey is applied to every button here, so a dock or toast button that
  // takes its background from the browser fails on any system.
  test('dock and toast buttons keep their contrast when the browser default is grey', async ({ page }) => {
    await openWith(page, { 'main.typ': '= Notes' }, 'Notes');
    await page.locator('.cm-content').click();
    await page.keyboard.type(' edited');
    await expect(page.getByTestId('status-save')).toContainText(MSG.savedLocally);
    await page.evaluate(async at => {
      const hook = (window as unknown as { __mudrak: { booted: Promise<void>; setSafeCopy(at: number): Promise<void> } }).__mudrak;
      await hook.booted;
      await hook.setSafeCopy(at);
    }, Date.now() - 8 * 24 * 60 * 60 * 1000);
    await page.reload();
    await expect(page.getByTestId('dock-message').getByRole('button', { name: 'Export' })).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __mudrak: { showUpdate(onReload: () => void): void } }).__mudrak.showUpdate(() => undefined);
      const grey = new CSSStyleSheet();
      grey.replaceSync('button { background-color: #c0c0c0; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, grey];
    });
    await expect(page.getByTestId('toast-update').getByRole('button', { name: 'Reload' })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('[data-testid="dock-message"]').include('[data-testid="toast-update"]')
      .withRules(['color-contrast']).analyze();
    expect(results.violations).toEqual([]);
  });
});
