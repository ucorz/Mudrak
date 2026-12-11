import { expect, type Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import type { FakeDrive } from './fake-drive';
import { routeFakeGis } from './fake-gis';
import { openWith } from './projects';

// The steps the Drive e2e tests share (M5-T06, M5-T07): the fake Drive and sign-in script routed, a
// Client ID in Settings, a project connected and switched to sync.
export const CLIENT_ID = '123-abc.apps.googleusercontent.com';
export const pill = (page: Page) => page.getByTestId('sync-pill');

export async function routeDrive(page: Page, fake: FakeDrive): Promise<void> {
  await fake.route(page);
  await routeFakeGis(page);
  await page.addInitScript(([key, id]) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, id); }, [SETTINGS_KEYS.googleClientId, CLIENT_ID]);
}

export async function openSync(page: Page): Promise<void> {
  await page.getByTestId('explorer-mode-sync').click();
  await expect(page.getByTestId('sync-view')).toBeVisible();
}

export async function connectDrive(page: Page): Promise<void> {
  await openSync(page);
  const button = page.getByTestId('btn-drive-connect');
  await button.click();
  await expect(button).toHaveText(MSG.driveContinue);
  await button.click();
  await expect(page.getByTestId('drive-account')).toContainText('Fake User');
}

export async function syncedProject(page: Page, fake: FakeDrive, files: Record<string, string> = { 'main.typ': '= Hello' }): Promise<void> {
  await routeDrive(page, fake);
  await openWith(page, files, 'Paper');
  await connectDrive(page);
  await page.getByTestId('sync-project-switch').check();
  await expect(pill(page)).toHaveText(MSG.sync.synced);
}
