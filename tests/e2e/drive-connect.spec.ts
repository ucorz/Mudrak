import type { Page } from '@playwright/test';
import { loadEnv } from 'vite';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { CLIENT_ID_RE } from '../../src/sync/tokens';
import { expect, test } from '../support/csp';
import { createFakeDrive, type FakeDrive } from '../support/fake-drive';
import { routeFakeGis } from '../support/fake-gis';

// Connecting Google Drive (spec §11.1, M5-T04), against the fake sign-in script and the fake Drive.
test.describe.configure({ timeout: 120_000 });

const CLIENT_ID = '123-abc.apps.googleusercontent.com';
const OTHER_ID = '456-def.apps.googleusercontent.com';
const GIS = 'https://accounts.google.com/gsi/client';
type FakeGisRecord = { prompts: (string | null)[]; revoked: string[]; clientIds: string[] };
// The Client ID built into the app under test, read as `vite build` reads it: the shell first, then
// the .env files. CI builds the deployed site with the repository variable and gives the test step
// the same variable (M6-H3), so each run tests the case its build is in.
const BUILT_IN = (loadEnv('production', process.cwd(), 'VITE_').VITE_GOOGLE_CLIENT_ID ?? '').trim();
const HAS_BUILT_IN = CLIENT_ID_RE.test(BUILT_IN);

const connectButton = (page: Page) => page.getByTestId('btn-drive-connect');
const stored = (page: Page, key: string) => page.evaluate(k => localStorage.getItem(k), key);
const gisRecord = (page: Page) => page.evaluate(() => (window as unknown as { __fakeGis: FakeGisRecord }).__fakeGis);

// The fake Drive and sign-in script are routed, and (unless told not to) a Client ID is in Settings.
async function start(page: Page, opts: { fail?: 'popup_closed'; clientId?: boolean } = {}): Promise<{ fake: FakeDrive; gisLoads: string[] }> {
  const fake = createFakeDrive();
  await fake.route(page);
  await routeFakeGis(page, opts.fail ? { fail: opts.fail } : {});
  const gisLoads: string[] = [];
  page.on('request', r => { if (r.url() === GIS) gisLoads.push(r.url()); });
  if (opts.clientId !== false) {
    await page.addInitScript(([key, id]) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, id); }, [SETTINGS_KEYS.googleClientId, CLIENT_ID]);
  }
  await page.goto('./?e2e=1');
  return { fake, gisLoads };
}

async function openSync(page: Page) {
  await page.getByTestId('explorer-mode-sync').click();
  await expect(page.getByTestId('sync-view')).toBeVisible();
}

async function connect(page: Page) {
  await openSync(page);
  await connectButton(page).click();
  await expect(connectButton(page)).toHaveText(MSG.driveContinue);
  await connectButton(page).click();
  await expect(page.getByTestId('drive-account')).toContainText('Fake User');
}

test('two-click connect', async ({ page }) => {
  const { fake, gisLoads } = await start(page);
  await openSync(page);
  await expect(connectButton(page)).toHaveText(MSG.driveConnect);
  await expect(page.getByTestId('drive-state')).toHaveText(MSG.sync['not-connected']);
  expect(gisLoads).toEqual([]);
  await connectButton(page).click();
  await expect(connectButton(page)).toHaveText(MSG.driveContinue);
  expect(gisLoads).toHaveLength(1);
  await connectButton(page).click();
  await expect(page.getByTestId('drive-account')).toContainText('Fake User');
  await expect(page.getByTestId('drive-account')).toContainText('fake.user@example.com');
  await expect(connectButton(page)).toBeHidden();
  expect((await gisRecord(page)).prompts).toEqual([null]);
  expect(await stored(page, SETTINGS_KEYS.driveOptIn)).toBe('true');
  // Connecting reads (the account, and since M5-T09 the projects on Drive) and writes nothing.
  expect(fake.requests().map(r => new URL(r.url).pathname)).toContain('/drive/v3/about');
  expect(fake.requests().filter(r => r.method !== 'GET')).toEqual([]);
});

test('popup closed', async ({ page }) => {
  await start(page, { fail: 'popup_closed' });
  await openSync(page);
  await connectButton(page).click();
  await expect(connectButton(page)).toHaveText(MSG.driveContinue);
  await connectButton(page).click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.popupClosed);
  await expect(page.getByTestId('drive-state')).toHaveText(MSG.sync['not-connected']);
  await expect(page.getByTestId('drive-account')).toBeHidden();
  await expect(connectButton(page)).toBeVisible();
  expect(await stored(page, SETTINGS_KEYS.driveOptIn)).toBeNull();
});

test('reconnect on a later visit', async ({ page }) => {
  const { gisLoads } = await start(page);
  await connect(page);
  await page.reload();
  // The sign-in script loads once the page is idle, without a click and before the Sync tab is opened.
  await expect.poll(() => gisLoads.length, { timeout: 15_000 }).toBe(2);
  await openSync(page);
  await expect(connectButton(page)).toHaveText(MSG.driveReconnect);
  await expect(connectButton(page)).toBeEnabled();
  await connectButton(page).click();
  await expect(page.getByTestId('drive-account')).toContainText('Fake User');
  expect((await gisRecord(page)).prompts).toEqual(['']);
});

test('disconnect forgets the token', async ({ page }) => {
  await start(page);
  await connect(page);
  await page.getByTestId('btn-drive-disconnect').click();
  await expect(page.getByTestId('drive-state')).toHaveText(MSG.sync['not-connected']);
  await expect(page.getByTestId('drive-account')).toBeHidden();
  expect((await gisRecord(page)).revoked).toEqual(['fake-token-1']);
  expect(await stored(page, SETTINGS_KEYS.driveOptIn)).toBeNull();
  await expect(connectButton(page)).toBeVisible();
});

test('client id settings', async ({ page }) => {
  test.skip(HAS_BUILT_IN, 'this build has a built-in Client ID: see "built-in client id"');
  await start(page, { clientId: false });
  await openSync(page);
  await expect(page.getByTestId('drive-client-missing')).toContainText(MSG.clientIdMissing);
  await expect(connectButton(page)).toBeHidden();
  await page.getByTestId('btn-drive-settings').click();
  const dialog = page.getByTestId('dialog-settings');
  await expect(dialog).toBeVisible();
  const origin = new URL(page.url()).origin;
  await expect(dialog.getByTestId('client-id-origin')).toHaveText(origin);
  await expect(dialog).toContainText(MSG.addOrigin(origin));
  await expect(dialog.getByTestId('btn-copy-origin')).toBeVisible();
  const field = dialog.getByTestId('setting-client-id');
  const save = dialog.getByTestId('btn-client-id-save');
  await field.fill('not-an-id');
  await save.click();
  await expect(dialog.getByTestId('client-id-error')).toHaveText(MSG.clientIdInvalid);
  expect(await stored(page, SETTINGS_KEYS.googleClientId)).toBeNull();
  // The first ID needs no confirmation; changing it does.
  await field.fill(CLIENT_ID);
  await save.click();
  await expect(dialog.getByTestId('client-id-error')).toBeHidden();
  expect(await stored(page, SETTINGS_KEYS.googleClientId)).toBe(CLIENT_ID);
  await expect(dialog.getByTestId('client-id-confirm')).toBeHidden();
  await field.fill(OTHER_ID);
  await save.click();
  await expect(dialog.getByTestId('client-id-confirm')).toContainText(MSG.clientIdChange);
  await dialog.getByTestId('btn-client-id-cancel').click();
  await expect(dialog.getByTestId('client-id-confirm')).toBeHidden();
  expect(await stored(page, SETTINGS_KEYS.googleClientId)).toBe(CLIENT_ID);
  await field.fill(OTHER_ID);
  await save.click();
  await dialog.getByTestId('btn-client-id-change').click();
  expect(await stored(page, SETTINGS_KEYS.googleClientId)).toBe(OTHER_ID);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(connectButton(page)).toHaveText(MSG.driveConnect);
  await expect(page.getByTestId('drive-client-missing')).toBeHidden();
});

async function openSettings(page: Page) {
  await page.getByTestId('project-switcher').click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  const dialog = page.getByTestId('dialog-settings');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function connectFromSync(page: Page) {
  await connectButton(page).click();
  await expect(connectButton(page)).toHaveText(MSG.driveContinue);
  await connectButton(page).click();
  await expect(page.getByTestId('drive-account')).toContainText('Fake User');
}

// With a built-in ID and nothing pasted, Drive is ready to connect with that ID (M6-H3), and Settings
// keeps the ID out of sight: it is the host's, and another one would hide the user's Drive files (M6-H4).
test('built-in client id', async ({ page }) => {
  test.skip(!HAS_BUILT_IN, 'this build has no built-in Client ID: see "client id settings"');
  await start(page, { clientId: false });
  await openSync(page);
  await expect(page.getByTestId('drive-client-missing')).toBeHidden();
  await expect(connectButton(page)).toHaveText(MSG.driveConnect);
  const dialog = await openSettings(page);
  await expect(dialog.getByTestId('setting-auto-sync')).toBeVisible();
  for (const id of ['setting-client-id', 'btn-client-id-save', 'client-id-origin', 'btn-copy-origin']) await expect(dialog.getByTestId(id)).toHaveCount(0);
  await expect(dialog).not.toContainText('Client ID');
  await expect(dialog).not.toContainText(BUILT_IN);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await connectFromSync(page);
  expect((await gisRecord(page)).clientIds).toEqual([BUILT_IN]);
});

// An ID pasted before (or on a build without one) stays in Settings over a built-in one, so it can be
// cleared: clearing it asks first, then Drive uses the built-in ID (M6-H4).
test('pasted client id over a built-in one', async ({ page }) => {
  test.skip(!HAS_BUILT_IN, 'this build has no built-in Client ID: see "client id settings"');
  await start(page);
  await openSync(page);
  const dialog = await openSettings(page);
  const field = dialog.getByTestId('setting-client-id');
  await expect(field).toHaveValue(CLIENT_ID);
  await field.fill('');
  await dialog.getByTestId('btn-client-id-save').click();
  await expect(dialog.getByTestId('client-id-confirm')).toBeVisible();
  await dialog.getByTestId('btn-client-id-change').click();
  expect(await stored(page, SETTINGS_KEYS.googleClientId)).toBeNull();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await connectFromSync(page);
  expect((await gisRecord(page)).clientIds).toEqual([BUILT_IN]);
});

test('token stays out of storage', async ({ page }) => {
  await start(page);
  await connect(page);
  const found = await page.evaluate(async () => {
    const hits: string[] = [];
    for (const [name, store] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]] as const) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i) ?? '';
        if (`${key}=${store.getItem(key)}`.includes('fake-token')) hits.push(`${name}:${key}`);
      }
    }
    for (const info of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(info.name ?? '');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      for (const storeName of Array.from(db.objectStoreNames)) {
        const all = await new Promise<unknown[]>((resolve, reject) => {
          const get = db.transaction(storeName).objectStore(storeName).getAll();
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
        });
        if (JSON.stringify(all).includes('fake-token')) hits.push(`indexedDB:${info.name}/${storeName}`);
      }
      db.close();
    }
    return hits;
  });
  expect(found).toEqual([]);
});
