import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openMudrakDb } from './db';
import { estimateUsage, mudrakShare, requestPersistence } from './usage';

// Storage durability (spec §8.4): persistence, the origin's usage, and Mudrak's own share of it.
describe('requestPersistence', () => {
  it('is false where the browser has no persist()', async () => {
    expect(await requestPersistence({} as StorageManager)).toBe(false);
    expect(await requestPersistence(undefined)).toBe(false);
  });

  it('asks once more only when storage is not persistent yet', async () => {
    let asked = 0;
    const storage = (persisted: boolean, grant: boolean) => ({ persisted: async () => persisted, persist: async () => { asked++; return grant; } }) as unknown as StorageManager;
    expect(await requestPersistence(storage(true, false))).toBe(true);
    expect(asked).toBe(0);
    expect(await requestPersistence(storage(false, true))).toBe(true);
    expect(asked).toBe(1);
  });
});

describe('estimateUsage', () => {
  it('passes the estimate on, or null without one', async () => {
    expect(await estimateUsage({ estimate: async () => ({ usage: 10, quota: 100 }) } as StorageManager)).toEqual({ usage: 10, quota: 100 });
    expect(await estimateUsage({} as StorageManager)).toBeNull();
    expect(await estimateUsage(undefined)).toBeNull();
  });
});

describe('mudrakShare', () => {
  it('sums the sizes of files, history, packages and fonts', async () => {
    const db = await openMudrakDb(`mudrak-usage-${Math.random()}`);
    await db.put('files', { id: 'f1', projectId: 'p', path: 'a.typ', kind: 'text', size: 100, sha256: '', text: 'x', updatedAt: 0 });
    await db.put('files', { id: 'f2', projectId: 'p', path: 'b.png', kind: 'binary', size: 2000, sha256: '', blob: new Blob([]), updatedAt: 0 });
    await db.put('history', { id: 'h1', projectId: 'p', fileId: 'f1', path: 'a.typ', createdAt: 0, reason: 'save', sha256: '', text: 'héllo' });
    await db.put('history', { id: 'h2', projectId: 'p', fileId: 'f2', path: 'b.png', createdAt: 0, reason: 'save', sha256: '', blob: new Blob([new Uint8Array(30)]) });
    await db.put('packages', { spec: 'preview/x/0.1.0', tarGz: new Blob([]), size: 400, imports: [], fetchedAt: 0, lastUsedAt: 0 });
    await db.put('fonts', { id: 'font1', projectId: null, fileName: 'a.ttf', blob: new Blob([]), size: 5000 });
    // 'héllo' is 6 bytes in UTF-8.
    expect(await mudrakShare(db)).toBe(100 + 2000 + 6 + 30 + 400 + 5000);
  });
});
