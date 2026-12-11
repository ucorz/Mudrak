import type { Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { restoredName } from '../../src/sync/backup-format';
import { expect, test } from '../support/csp';
import { connectDrive, openSync, routeDrive } from '../support/drive-ui';
import { createFakeDrive, type FakeDrive } from '../support/fake-drive';
import { type Hook, openWith, storedFiles } from '../support/projects';

// Snapshot backups (spec §11.5, M5-T08) against the fake Drive.
test.describe.configure({ timeout: 120_000 });

const FILES = { 'main.typ': '= Paper\n#include "ch/one.typ"', 'ch/one.typ': 'One' };

async function openBackups(page: Page) {
  await openSync(page);
  await page.getByTestId('btn-backup').click();
  const dialog = page.getByTestId('dialog-backups');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function withBackup(page: Page, fake: FakeDrive) {
  await routeDrive(page, fake);
  await openWith(page, FILES, 'Paper');
  await connectDrive(page);
  const dialog = await openBackups(page);
  await dialog.getByTestId('btn-backup-create').click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.backupCreated);
  await expect(dialog.getByTestId('backup-row')).toHaveCount(1);
  return dialog;
}

const projectNames = (page: Page) => page.evaluate(async () => (await (window as unknown as { __mudrak: Hook }).__mudrak.store.listProjects()).map(p => p.name).sort());

test('create and list a backup', async ({ page }) => {
  const fake = createFakeDrive();
  const dialog = await withBackup(page, fake);
  const row = dialog.getByTestId('backup-row');
  await expect(row).toContainText(new Date().getFullYear().toString());
  await expect(row).toContainText(/\d+(\.\d+)? (B|KB)/);
  const stored = fake.files().find(f => f.appProperties?.tsRole === 'backup');
  expect(stored?.name).toMatch(/^backup-paper-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.zip$/);
});

test('restore creates a new project', async ({ page }) => {
  const fake = createFakeDrive();
  const dialog = await withBackup(page, fake);
  const original = await storedFiles(page);
  const before = await projectNames(page);
  await dialog.getByTestId('backup-row').getByRole('button', { name: 'Restore' }).click();
  const name = restoredName('Paper', new Date());
  await expect(page.getByTestId('project-switcher')).toContainText(name);
  expect(await storedFiles(page)).toEqual(original);
  expect(await projectNames(page)).toEqual([...before, name].sort());
});

test('restore rejects a corrupted backup', async ({ page }) => {
  const fake = createFakeDrive();
  const dialog = await withBackup(page, fake);
  const backup = fake.files().find(f => f.appProperties?.tsRole === 'backup')!;
  fake.editRemote(backup.id, new TextEncoder().encode('not a zip any more'));
  const before = await projectNames(page);
  await dialog.getByTestId('backup-row').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('dock-message')).toHaveText(MSG.backupCorrupt(backup.name));
  expect(await projectNames(page)).toEqual(before);
});

test('download works without Drive', async ({ page }) => {
  await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [SETTINGS_KEYS.googleClientId, '123-abc.apps.googleusercontent.com']);
  await openWith(page, FILES, 'Paper');
  const dialog = await openBackups(page);
  await expect(dialog.getByTestId('btn-backup-create')).toBeDisabled();
  const downloading = page.waitForEvent('download');
  await dialog.getByTestId('btn-backup-download').click();
  expect((await downloading).suggestedFilename()).toMatch(/^backup-paper-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.zip$/);
});
