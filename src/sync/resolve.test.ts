import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../core/hash';
import type { HistoryEntry } from '../core/types';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { createSyncRecordStore } from '../storage/sync-records';
import { createFakeDrive } from '../../tests/support/fake-drive';
import { createDriveClient } from './drive-client';
import { driveCopyName } from './conflict-names';
import { type ConflictChoice, resolveConflict } from './resolve';
import { createSyncEngine, type SyncConflict, type SyncDeps } from './sync-engine';

const utf8 = (s: string) => new TextEncoder().encode(s);
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const NOW = new Date(2026, 11, 5, 14, 30).getTime();

// A synced project with main.typ, then one conflict of the given kind on it.
async function conflicted(kind: SyncConflict['kind']) {
  const db = await openMudrakDb(`mudrak-resolve-${Math.random()}`);
  const store = createIdbStore(db);
  const records = createSyncRecordStore(db);
  const fake = createFakeDrive();
  const drive = createDriveClient({ fetch: fake.fetch, getToken: () => 'token', sleep: async () => undefined, random: () => 0 });
  const history: Omit<HistoryEntry, 'id' | 'createdAt'>[] = [];
  const deps: SyncDeps = {
    store, records, drive, hash: sha256Hex, now: () => NOW, sleep: async () => undefined, random: () => 0,
    saveHistory: async e => { history.push(e); }, markSafeCopy: async () => undefined,
  };
  const project = await store.createProject({ name: 'Paper', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'base' }, { path: 'other.typ', text: 'other' }] });
  const engine = createSyncEngine(deps);
  await engine.syncProject(project.id);
  const fileId = (await store.readFile(project.id, 'main.typ'))!.id;
  const driveFile = () => fake.files().find(f => f.appProperties?.tsFile === fileId && !f.trashed);
  const driveId = driveFile()!.id;
  if (kind !== 'deleted-here') await store.writeText(project.id, 'main.typ', 'here');
  else await store.trashPath(project.id, 'main.typ');
  if (kind !== 'deleted-other') fake.editRemote(driveId, utf8('there'));
  else fake.trashRemote(driveId);
  const { conflicts } = await engine.syncProject(project.id);
  expect(conflicts).toEqual([{ fileId, path: 'main.typ', kind }]);
  const resolve = (choice: ConflictChoice) => resolveConflict(conflicts[0], choice, { ...deps, projectId: project.id });
  const localText = async (path = 'main.typ') => (await store.readFile(project.id, path))?.text;
  const record = () => records.get(fileId);
  // After resolving, a pass finds nothing left to decide.
  const settled = async () => {
    const after = await engine.syncProject(project.id);
    expect([after.conflicts, after.pushed, after.pulled]).toEqual([[], 0, 0]);
  };
  return { store, fake, project, fileId, driveFile, driveId, history, resolve, localText, record, settled };
}

describe('resolveConflict: changed on both sides', () => {
  it('keep-local overwrites Drive', async () => {
    const c = await conflicted('content');
    await c.resolve('keep-local');
    expect(text(c.fake.content(c.driveId))).toBe('here');
    expect(await c.localText()).toBe('here');
    expect((await c.record())?.remoteRevision).toBe(c.driveFile()?.headRevisionId);
    await c.settled();
  });

  it('keep-other saves the local version to history, then takes Drive’s', async () => {
    const c = await conflicted('content');
    await c.resolve('keep-other');
    expect(await c.localText()).toBe('there');
    expect(c.history).toEqual([expect.objectContaining({ fileId: c.fileId, path: 'main.typ', reason: 'before-conflict', text: 'here' })]);
    await c.settled();
  });

  it('keep-both saves Drive’s version as a Drive copy and pushes the local one', async () => {
    const c = await conflicted('content');
    await c.resolve('keep-both');
    const copy = driveCopyName('main.typ', new Date(NOW));
    expect(await c.localText(copy)).toBe('there');
    expect(await c.localText()).toBe('here');
    expect(text(c.fake.content(c.driveId))).toBe('here');
    await c.settled();
    expect(c.fake.files().filter(f => !f.trashed && f.name === copy.split('/').pop())).toHaveLength(1);
  });
});

describe('resolveConflict: deleted here, changed on Drive', () => {
  it('keep-local trashes the Drive file', async () => {
    const c = await conflicted('deleted-here');
    await c.resolve('keep-local');
    expect(c.driveFile()).toBeUndefined();
    expect(await c.record()).toBeUndefined();
    await c.settled();
  });

  it('keep-other brings the file back from Drive', async () => {
    const c = await conflicted('deleted-here');
    await c.resolve('keep-other');
    const back = await c.store.readFile(c.project.id, 'main.typ');
    expect([back?.id, back?.text]).toEqual([c.fileId, 'there']);
    await c.settled();
  });

  it('keep-both does what keep-other does', async () => {
    const c = await conflicted('deleted-here');
    await c.resolve('keep-both');
    expect(await c.localText()).toBe('there');
    await c.settled();
  });
});

describe('resolveConflict: changed here, deleted on Drive', () => {
  it('keep-local creates the file in Drive again with the same tsFile', async () => {
    const c = await conflicted('deleted-other');
    await c.resolve('keep-local');
    expect(c.driveFile()?.appProperties?.tsFile).toBe(c.fileId);
    expect(text(c.fake.content(c.driveFile()!.id))).toBe('here');
    await c.settled();
  });

  it('keep-other moves the local file to Trash', async () => {
    const c = await conflicted('deleted-other');
    await c.resolve('keep-other');
    expect(await c.store.readFile(c.project.id, 'main.typ')).toBeUndefined();
    expect((await c.store.listTrashedFiles(c.project.id)).map(f => f.id)).toEqual([c.fileId]);
    expect(await c.record()).toBeUndefined();
    await c.settled();
  });

  it('keep-both does what keep-local does', async () => {
    const c = await conflicted('deleted-other');
    await c.resolve('keep-both');
    expect(text(c.fake.content(c.driveFile()!.id))).toBe('here');
    await c.settled();
  });
});
