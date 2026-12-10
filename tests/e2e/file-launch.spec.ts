import type { Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { expect, test } from '../support/csp';
import { type Hook, item, openWith } from '../support/projects';

// Files opened from the OS (spec §7.2, M4-T10). Playwright can't launch a file from the OS, so the
// page gets a launchQueue before the app starts, and the test calls its consumer as Chromium does.
type Launch = { __launch?: (params: { files: { getFile(): Promise<File> }[] }) => Promise<void> };
test.describe.configure({ timeout: 120_000 });

// The names of the stored projects, through the test hook (?e2e=1).
const projectNames = (page: Page) => page.evaluate(async () => {
  const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
  await hook.booted;
  return (await hook.store.listProjects()).map(p => p.name).sort();
});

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
    // A file from the OS keeps its time on disk, so a resend reads the same; a new File would take now.
    const file = new File([new Uint8Array(bytes)], name, { lastModified: Date.UTC(2026, 0, 1) });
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

// M4 review: with Mudrak open already, the OS opens the file in a new window, which finds the project
// held by the first and opens read-only. A new project needs no lock, so that window imports it too.
test('a file launched into a read-only window still becomes a project and opens', async ({ page }) => {
  await openWith(page, { 'main.typ': '= Held elsewhere' });
  const second = await page.context().newPage();
  await openWithLaunchQueue(second);
  await expect(second.getByTestId('banner-other-tab')).toBeVisible();
  await launch(second, 'my-paper.typ', new TextEncoder().encode('= Launched paper'));
  await expect(second.getByTestId('project-switcher')).toHaveText('my-paper');
  await expect(second.locator('.cm-content')).toHaveText('= Launched paper');
  await expect(second.getByTestId('banner-other-tab')).toHaveCount(0);
});

// Chromium has sent a window's last launch again when it reloads, and opening the new project is a
// reload: the stand-in queue is set up again on every load, so the test sends the file again itself.
test('the same launch sent again after the reload imports nothing', async ({ page }) => {
  await openWithLaunchQueue(page);
  const paper = new TextEncoder().encode('= Launched paper');
  await launch(page, 'my-paper.typ', paper);
  await expect(page.getByTestId('project-switcher')).toHaveText('my-paper');
  await page.waitForFunction(() => (window as unknown as Launch).__launch !== undefined);
  await launch(page, 'my-paper.typ', paper);
  // A launch of another file goes through: once it has opened, a resend would have imported too.
  await launch(page, 'other.typ', new TextEncoder().encode('= Other'));
  await expect(page.getByTestId('project-switcher')).toHaveText('other');
  expect((await projectNames(page)).filter(name => name === 'my-paper')).toHaveLength(1);
});
