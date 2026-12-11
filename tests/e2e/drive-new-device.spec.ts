import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { connectDrive, openSync, pill, routeDrive, syncedProject } from '../support/drive-ui';
import { createFakeDrive } from '../support/fake-drive';
import { item, storedFiles } from '../support/projects';

// A project on a new device (spec §11.2, M5-T09): device B, a browser with empty storage, finds the
// project device A synced, downloads it, and the two stay in step.
test.describe.configure({ timeout: 120_000 });

test('a project synced on one device downloads on another, and edits travel back', async ({ page, browser }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake, { 'main.typ': '= From A', 'ch/one.typ': 'One' });
  const deviceB = await browser.newContext();
  const b = await deviceB.newPage();
  await routeDrive(b, fake);
  await b.goto('./?e2e=1');
  await connectDrive(b);
  const row = b.getByTestId('remote-project').filter({ hasText: 'Paper' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Download' }).click();
  // The starter project is "Academic Paper", so the name alone can't tell: wait for the download's folder.
  await expect(item(b, 'ch')).toBeVisible();
  expect(await storedFiles(b)).toEqual(await storedFiles(page));

  // The token never outlives a page, so B reconnects once after the download opened the project.
  await openSync(b);
  const reconnect = b.getByTestId('btn-drive-connect');
  await expect(reconnect).toHaveText(MSG.driveReconnect);
  await expect(reconnect).toBeEnabled();
  await reconnect.click();
  await expect(pill(b)).toHaveText(MSG.sync.synced);
  await b.locator('.cm-content').click();
  await b.keyboard.press('ControlOrMeta+End');
  await b.keyboard.type(' and B');
  await b.getByTestId('btn-sync-now').click();
  const main = fake.files().find(f => f.name === 'main.typ' && !f.trashed)!;
  await expect.poll(() => new TextDecoder().decode(fake.content(main.id))).toBe('= From A and B');

  await page.getByTestId('btn-sync-now').click();
  await expect(page.locator('.cm-content')).toHaveText('= From A and B');
  await deviceB.close();
});
