import type { Page } from '@playwright/test';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { openWith } from '../support/projects';

// Notices (spec §8.4): Safari's storage warning once a week, and the reminder to back up.
const DAY = 24 * 60 * 60 * 1000;

// Waits until the notices have decided, so "nothing shown" is checked after the decision, not before it.
async function noticesSettled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const w = window as unknown as { __mudrak: { booted: Promise<void> } };
    await w.__mudrak.booted;
    await (window as unknown as { __mudrak: { noticesSettled: Promise<void> } }).__mudrak.noticesSettled;
  });
}

test('safari notice shows once a week', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'The notice is for Safari only.');
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'persist', { value: () => Promise.resolve(false), configurable: true });
  });
  await page.goto('./?e2e=1');
  const banner = page.getByTestId('banner-safari');
  await expect(banner).toContainText(MSG.safariEviction);
  await banner.getByRole('button', { name: 'Got it' }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await noticesSettled(page);
  await expect(banner).toHaveCount(0);
});

test('backup reminder after a week without a copy', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Notes' }, 'Notes');
  await page.locator('.cm-content').click();
  await page.keyboard.type(' edited');
  await expect(page.getByTestId('status-save')).toContainText(MSG.savedLocally);
  await page.evaluate(async at => {
    const hook = (window as unknown as { __mudrak: { booted: Promise<void>; setSafeCopy(at: number): Promise<void> } }).__mudrak;
    await hook.booted;
    await hook.setSafeCopy(at);
  }, Date.now() - 8 * DAY);
  await page.reload();
  const message = page.getByTestId('dock-message');
  await expect(message).toContainText(MSG.backupReminder);
  await message.getByRole('button', { name: 'Export' }).click();
  await expect(page.getByTestId('dialog-export')).toBeVisible();
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-zip').click();
  await downloading;
  await expect(message).not.toContainText(MSG.backupReminder);
  // The copy is remembered: after a reload the reminder stays away.
  await page.reload();
  await noticesSettled(page);
  await expect(message).not.toContainText(MSG.backupReminder);
});
