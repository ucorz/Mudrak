import { SETTINGS_KEYS } from '../../src/core/constants';
import { MSG } from '../../src/core/messages';
import { expect, test } from '../support/csp';
import { pill, syncedProject } from '../support/drive-ui';
import { createFakeDrive } from '../support/fake-drive';
import { type Hook, storedFiles } from '../support/projects';

// A file changed here and on Drive (spec §11.4, M5-T07): the conflict dialog, then Keep both.
test.describe.configure({ timeout: 120_000 });

const COPY = /^main \(Drive copy \d{4}-\d{2}-\d{2} \d{4}\)\.typ$/;

test('a conflict is shown, and Keep both keeps both versions', async ({ page }) => {
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  const main = fake.files().find(f => f.name === 'main.typ')!;
  fake.editRemote(main.id, new TextEncoder().encode('= Hello from Drive'));
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' here');
  await page.getByTestId('btn-sync-now').click();
  const dialog = page.getByTestId('dialog-conflicts');
  await expect(dialog).toBeVisible();
  await expect(pill(page)).toHaveText(MSG.sync.conflict);
  await expect(dialog).toContainText('main.typ');
  await expect(dialog.locator('.cm-mergeView')).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep both' }).click();
  await expect(dialog).toBeHidden();
  await expect(pill(page)).toHaveText(MSG.sync.synced);
  const local = await storedFiles(page);
  const copy = Object.keys(local).find(path => COPY.test(path));
  expect([local['main.typ'], copy && local[copy]]).toEqual(['= Hello here', '= Hello from Drive']);
  const names = fake.files().filter(f => !f.trashed && f.appProperties?.tsRole === 'file').map(f => f.name);
  expect(names).toContain('main.typ');
  expect(names.some(name => COPY.test(name))).toBe(true);
});

// A 1×1 PNG, changed on each side by one byte of its pixel data.
const png = (shade: number) => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0, 58, 126, 155, 85, 0, 0, 0, 10, 73, 68, 65, 84, 8, 215, 99, shade, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);

test('an image conflict shows both versions as thumbnails, gone when the dialog closes', async ({ page }) => {
  // Firefox's image cache still shows a revoked blob: URL it has drawn, so the revokes are recorded.
  await page.addInitScript(() => {
    const revoke = URL.revokeObjectURL.bind(URL);
    (window as unknown as { __revoked: string[] }).__revoked = [];
    URL.revokeObjectURL = url => { (window as unknown as { __revoked: string[] }).__revoked.push(url); revoke(url); };
  });
  const fake = createFakeDrive();
  await syncedProject(page, fake);
  await page.evaluate(async ({ key, bytes }) => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    await hook.store.writeBinary(localStorage.getItem(key) ?? '', 'logo.png', new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
  }, { key: SETTINGS_KEYS.currentProject, bytes: [...png(96)] });
  await page.getByTestId('btn-sync-now').click();
  await expect(pill(page)).toHaveText(MSG.sync.synced);
  const logo = fake.files().find(f => f.name === 'logo.png' && !f.trashed)!;
  fake.editRemote(logo.id, png(160));
  await page.evaluate(async ({ key, bytes }) => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    await hook.store.writeBinary(localStorage.getItem(key) ?? '', 'logo.png', new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
  }, { key: SETTINGS_KEYS.currentProject, bytes: [...png(32)] });
  await page.getByTestId('btn-sync-now').click();
  const dialog = page.getByTestId('dialog-conflicts');
  const thumbs = dialog.locator('img.conflict-thumb');
  await expect(thumbs).toHaveCount(2);
  const sources = await thumbs.evaluateAll(images => images.map(img => (img as HTMLImageElement).src));
  expect(sources.every(src => src.startsWith('blob:'))).toBe(true);
  await dialog.getByRole('button', { name: 'Keep local' }).click();
  await expect(dialog).toBeHidden();
  const revoked = await page.evaluate(() => (window as unknown as { __revoked: string[] }).__revoked);
  expect(revoked).toEqual(expect.arrayContaining(sources));
  await expect(pill(page)).toHaveText(MSG.sync.synced);
});
