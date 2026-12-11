import type { Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import type { DriveFile } from '../../src/sync/drive-client';
import { expect, test } from '../support/csp';
import { createFakeDrive, type FakeDrive } from '../support/fake-drive';
import { routeFakeGis } from '../support/fake-gis';
import { type Hook, openWith } from '../support/projects';

// Syncing a project with Drive (spec §11.4, M5-T06), against the fake sign-in script and fake Drive.
test.describe.configure({ timeout: 120_000 });

const CLIENT_ID = '123-abc.apps.googleusercontent.com';
const pill = (page: Page) => page.getByTestId('sync-pill');

async function route(page: Page, fake: FakeDrive) {
  await fake.route(page);
  await routeFakeGis(page);
  await page.addInitScript(([key, id]) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, id); }, [SETTINGS_KEYS.googleClientId, CLIENT_ID]);
}

async function openSync(page: Page) {
  await page.getByTestId('explorer-mode-sync').click();
  await expect(page.getByTestId('sync-view')).toBeVisible();
}

async function connect(page: Page) {
  await openSync(page);
  const button = page.getByTestId('btn-drive-connect');
  await button.click();
  await expect(button).toHaveText(MSG.driveContinue);
  await button.click();
  await expect(page.getByTestId('drive-account')).toContainText('Fake User');
}

// The project's ids, read through the test hook.
const ids = (page: Page, path: string) => page.evaluate(async ({ key, path }) => {
  const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
  const projectId = localStorage.getItem(key) ?? '';
  return { projectId, fileId: (await hook.store.readFile(projectId, path))?.id ?? '' };
}, { key: SETTINGS_KEYS.currentProject, path });

const drivePath = (fake: FakeDrive, file: DriveFile): string => {
  const byId = new Map(fake.files().map(f => [f.id, f]));
  const names: string[] = [];
  for (let at: DriveFile | undefined = file; at; at = byId.get(at.parents?.[0] ?? '')) names.unshift(at.name);
  return names.join('/');
};

async function syncedProject(page: Page, fake: FakeDrive, files: Record<string, string> = { 'main.typ': '= Hello' }) {
  await route(page, fake);
  await openWith(page, files, 'Paper');
  await connect(page);
  await page.getByTestId('sync-project-switch').check();
  await expect(pill(page)).toHaveText(MSG.sync.synced);
}

test('syncs a project', async ({ page }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  await page.getByTestId('btn-sync-now').click();
  await expect(pill(page)).toHaveText(MSG.sync.synced);
  const main = fake.files().find(f => f.name === 'main.typ' && !f.trashed);
  expect(main && drivePath(fake, main)).toBe('Mudrak/Projects/Paper/main.typ');
  const { projectId, fileId } = await ids(page, 'main.typ');
  expect(main?.appProperties).toEqual({ tsRole: 'file', tsProject: projectId, tsFile: fileId });
  expect(new TextDecoder().decode(fake.content(main!.id))).toBe('= Hello');
});

test('pulls a change from another device', async ({ page }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  const main = fake.files().find(f => f.name === 'main.typ')!;
  fake.editRemote(main.id, new TextEncoder().encode('= From another device'));
  await page.getByTestId('btn-sync-now').click();
  await expect(page.locator('.cm-content')).toHaveText('= From another device');
  await expect(pill(page)).toHaveText(MSG.sync.synced);
});

test('token expiry mid-sync recovers without duplicates', async ({ page }) => {
  const fake = createFakeDrive();
  await route(page, fake);
  // Registered after the fake, so it sees each upload first: the token expires after the second.
  let uploads = 0;
  await page.route('https://www.googleapis.com/upload/**', async r => {
    if (r.request().method() === 'POST' && (uploads += 1) === 3) fake.expireToken();
    await r.fallback();
  });
  await openWith(page, { 'main.typ': '= Main', 'a.typ': 'A', 'b.typ': 'B', 'c.typ': 'C' }, 'Paper');
  await connect(page);
  await page.getByTestId('sync-project-switch').check();
  await expect(pill(page)).toHaveText(MSG.sync['reconnect-needed']);
  const reconnect = page.getByTestId('btn-drive-connect');
  await expect(reconnect).toHaveText(MSG.driveReconnect);
  await reconnect.click();
  await expect(pill(page)).toHaveText(MSG.sync.synced);
  const tsFiles = fake.files().filter(f => !f.trashed && f.appProperties?.tsFile).map(f => f.appProperties!.tsFile);
  expect(tsFiles).toHaveLength(4);
  expect(new Set(tsFiles).size).toBe(4);
});

test('only the leader tab syncs', async ({ page }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  const second = await page.context().newPage();
  await route(second, fake);
  await second.goto('./?e2e=1');
  await expect(second.getByTestId('banner-other-tab')).toBeVisible();
  // Connected too, so only the leader rule keeps it from syncing (it shares the first tab's opt-in).
  await openSync(second);
  const reconnect = second.getByTestId('btn-drive-connect');
  await expect(reconnect).toHaveText(MSG.driveReconnect);
  await expect(reconnect).toBeEnabled();
  await reconnect.click();
  await expect(second.getByTestId('drive-account')).toContainText('Fake User');
  const before = fake.requests().length;
  await second.getByTestId('btn-sync-now').click();
  await second.waitForTimeout(1000);
  expect(fake.requests().length).toBe(before);
  // The second tab's pill follows the first tab's passes.
  await page.getByTestId('btn-sync-now').click();
  await expect(pill(second)).toHaveText(MSG.sync.synced);
  await expect(pill(second)).toHaveAttribute('title', new RegExp(MSG.syncOtherTab.replace('.', '\\.')));
  await second.close();
});
