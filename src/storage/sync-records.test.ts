import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openMudrakDb } from './db';
import { createSyncRecordStore } from './sync-records';

let n = 0;
const fresh = async () => createSyncRecordStore(await openMudrakDb(`mudrak-sync-${(n += 1)}-${Math.random()}`));

describe('sync records', () => {
  it('put, get, list by project and remove', async () => {
    const records = await fresh();
    await records.put({ fileId: 'f1', projectId: 'p1', driveFileId: 'd1', lastSyncedHash: 'h1', remoteRevision: 'r1', remotePath: 'main.typ' });
    await records.put({ fileId: 'f2', projectId: 'p1', driveFileId: 'd2' });
    await records.put({ fileId: 'f3', projectId: 'p2', driveFileId: 'd3' });
    expect(await records.get('f1')).toEqual({ fileId: 'f1', projectId: 'p1', driveFileId: 'd1', lastSyncedHash: 'h1', remoteRevision: 'r1', remotePath: 'main.typ' });
    expect((await records.list('p1')).map(r => r.fileId).sort()).toEqual(['f1', 'f2']);
    await records.put({ fileId: 'f1', projectId: 'p1', driveFileId: 'd1', lastSyncedHash: 'h2', remoteRevision: 'r2' });
    expect((await records.get('f1'))?.lastSyncedHash).toBe('h2');
    await records.remove('f1');
    expect(await records.get('f1')).toBeUndefined();
    expect((await records.list('p1')).map(r => r.fileId)).toEqual(['f2']);
    expect(await records.list('p3')).toEqual([]);
  });
});
