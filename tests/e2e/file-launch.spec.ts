import type { Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { expect, test } from '../support/csp';
import { item } from '../support/projects';

// Files opened from the OS (spec §7.2, M4-T10). Playwright can't launch a file from the OS, so the
// page gets a launchQueue before the app starts, and the test calls its consumer as Chromium does.
type Launch = { __launch?: (params: { files: { getFile(): Promise<File> }[] }) => Promise<void> };
test.describe.configure({ timeout: 120_000 });

async function openWithLaunchQueue(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Launch;
    Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer: (fn: Launch['__launch']) => { w.__launch = fn; } } });
  });
  await page.goto('./?e2e=1');
  await page.waitForFunction(() => (window as unknown as Launch).__launch !== undefined);
}
async function launch(page: Page, name: string, bytes: Uint8Array): Promise<void> {
  await page.evaluate(async ({ name, bytes }) => {
    const file = new File([new Uint8Array(bytes)], name);
    await (window as unknown as Launch).__launch?.({ files: [{ getFile: async () => file }] });
  }, { name, bytes: [...bytes] });
}

test('a .typ file opened from the OS becomes a project and opens', async ({ page }) => {
  await openWithLaunchQueue(page);
  await launch(page, 'my-paper.typ', new TextEncoder().encode('= Launched paper'));
  await expect(page.getByTestId('project-switcher')).toHaveText('my-paper');
  await expect(item(page, 'my-paper.typ')).toBeVisible();
  await expect(page.locator('.cm-content')).toHaveText('= Launched paper');
});

test('a .zip file opened from the OS is imported as a new project', async ({ page }) => {
  await openWithLaunchQueue(page);
  const zip = zipSync({ 'main.typ': new TextEncoder().encode('= From zip\n#include "notes.typ"'), 'notes.typ': new TextEncoder().encode('Notes') });
  await launch(page, 'Bundle.zip', zip);
  const report = page.getByTestId('dialog-import-report');
  await expect(report).toContainText('Imported 2 files');
  await report.getByRole('button', { name: 'Open project' }).click();
  await expect(page.getByTestId('project-switcher')).toHaveText('Bundle');
});

test('other files opened from the OS are ignored', async ({ page }) => {
  await openWithLaunchQueue(page);
  const before = await page.getByTestId('project-switcher').textContent();
  await launch(page, 'notes.txt', new TextEncoder().encode('plain'));
  await expect(page.getByTestId('dialog-import-report')).toBeHidden();
  await expect(page.getByTestId('project-switcher')).toHaveText(before ?? '');
});
