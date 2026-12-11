import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../core/hash';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { createSyncRecordStore } from '../storage/sync-records';
import { setup } from '../../tests/support/sync-fixture';
import { downloadProject, listRemoteProjects } from './remote-projects';

// Device A is the fixture's synced project; device B is a second, empty store on the same Drive.
async function deviceB() {
  const db = await openMudrakDb(`mudrak-device-b-${Math.random()}`);
  return { store: createIdbStore(db), records: createSyncRecordStore(db) };
}

describe('projects on a new device', () => {
  it('lists Drive projects A–Z, saying which are on this device', async () => {
    const a = await setup();
    await a.sync();
    const other = await a.store.createProject({ name: 'Abstracts', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '= A' }] });
    await a.store.updateProject(other.id, { sync: { enabled: true } });
    await a.engine.syncProject(other.id);
    const listed = await listRemoteProjects(a.drive, new Set([other.id]));
    expect(listed.map(p => [p.name, p.projectId, p.onThisDevice])).toEqual([['Abstracts', other.id, true], ['Paper', a.project.id, false]]);
  });

  it('downloadProject makes the same project with its ids, records and sync on', async () => {
    const a = await setup({ files: { 'paper.typ': '= Paper', 'ch/one.typ': 'One', 'main.typ': '= Decoy' }, folders: ['figures'] });
    await a.store.updateProject(a.project.id, { mainFile: 'paper.typ' });
    await a.sync();
    const b = await deviceB();
    const [remote] = await listRemoteProjects(a.drive, new Set());
    const id = await downloadProject(remote, { drive: a.drive, store: b.store, records: b.records, hash: sha256Hex });
    expect(id).toBe(a.project.id);
    const project = await b.store.getProject(id);
    expect([project?.name, project?.mainFile, project?.sync.enabled, project?.sync.driveFolderId]).toEqual(['Paper', 'paper.typ', true, remote.folderId]);
    const files = await b.store.listFiles(id);
    const there = await a.store.listFiles(a.project.id);
    expect(files.map(f => [f.id, f.path, f.text]).sort()).toEqual(there.map(f => [f.id, f.path, f.text]).sort());
    expect(await b.store.listFolders(id)).toContain('figures');
    const records = await b.records.list(id);
    const fileRecords = records.filter(r => !r.fileId.startsWith('folder:'));
    expect(fileRecords).toHaveLength(3);
    const byFile = new Map(a.fake.files().filter(f => f.appProperties?.tsFile).map(f => [f.appProperties!.tsFile, f]));
    for (const r of fileRecords) {
      expect(r.remoteRevision).toBe(byFile.get(r.fileId)?.headRevisionId);
      expect(r.lastSyncedHash).toBe(files.find(f => f.id === r.fileId)?.sha256);
    }
  });

  it('refuses a project that is already on this device', async () => {
    const a = await setup();
    await a.sync();
    const [remote] = await listRemoteProjects(a.drive, new Set());
    await expect(downloadProject(remote, { drive: a.drive, store: a.store, records: a.records, hash: sha256Hex })).rejects.toThrow();
    expect(await a.store.listProjects()).toHaveLength(1);
  });
});
