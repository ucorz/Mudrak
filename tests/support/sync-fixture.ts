import 'fake-indexeddb/auto';
import { sha256Hex } from '../../src/core/hash';
import type { HistoryEntry } from '../../src/core/types';
import { openMudrakDb } from '../../src/storage/db';
import { createIdbStore } from '../../src/storage/idb-store';
import type { ProjectStore } from '../../src/storage/project-store';
import { createSyncRecordStore } from '../../src/storage/sync-records';
import { createDriveClient, type DriveFile } from '../../src/sync/drive-client';
import { remotePaths } from '../../src/sync/remote-paths';
import { createSyncEngine } from '../../src/sync/sync-engine';
import { createFakeDrive, type FakeDrive } from './fake-drive';

// A synced-project test bed for the sync engine's tests (M5-T06, M5-T07): a project "Paper" in
// fake-indexeddb, the fake Drive, and an engine over both. `wrap` changes the store the engine sees
// (an unreadable folder, keystrokes saved mid-pass); `hooks` run before each request reaches Drive.

let n = 0;
export const utf8 = (s: string) => new TextEncoder().encode(s);
export const isWrite = (method: string) => method !== 'GET';

export async function setup(opts: { omitSha256?: boolean; files?: Record<string, string>; folders?: string[]; wrap?: (store: ProjectStore) => ProjectStore } = {}) {
  const db = await openMudrakDb(`mudrak-sync-engine-${(n += 1)}-${Math.random()}`);
  const store = createIdbStore(db);
  const records = createSyncRecordStore(db);
  const fake = createFakeDrive({ omitSha256: opts.omitSha256 });
  const token = { value: 'token-1' };
  const hooks: ((method: string, url: string, body: string) => void)[] = [];
  const fetchHooked = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : typeof init?.body === 'string' ? init.body : '';
    for (const hook of hooks) hook(init?.method ?? 'GET', String(input), body);
    return fake.fetch(input, init);
  }) as typeof fetch;
  const drive = createDriveClient({ fetch: fetchHooked, getToken: () => token.value, sleep: async () => undefined, random: () => 0 });
  const history: Omit<HistoryEntry, 'id' | 'createdAt'>[] = [];
  const safeCopies: string[] = [];
  const engine = createSyncEngine({
    store: opts.wrap ? opts.wrap(store) : store, records, drive, hash: sha256Hex, now: () => 5000, sleep: async () => undefined, random: () => 0,
    saveHistory: async e => { history.push(e); }, markSafeCopy: async id => { safeCopies.push(id); },
  });
  const files = opts.files ?? { 'main.typ': '= Hello', 'notes.typ': 'Notes' };
  const project = await store.createProject({ name: 'Paper', origin: 'new', mainFile: 'main.typ', files: Object.entries(files).map(([path, text]) => ({ path, text })), folders: opts.folders ?? [] });
  const idOf = async (path: string) => (await store.readFile(project.id, path))!.id;
  const sync = () => engine.syncProject(project.id);
  return { db, store, records, fake, token, drive, engine, project, history, safeCopies, hooks, idOf, sync };
}

// The project's live Drive files by path, as another device would see them.
export function remote(fake: FakeDrive, projectId: string): Map<string, DriveFile> {
  const live = fake.files().filter(f => !f.trashed);
  const folder = live.find(f => f.appProperties?.tsRole === 'project' && f.appProperties.tsProject === projectId);
  if (!folder) return new Map();
  const paths = remotePaths(live, folder.id);
  return new Map(live.filter(f => paths.has(f.id)).map(f => [paths.get(f.id)!, f]));
}
export const remoteText = (fake: FakeDrive, projectId: string, path: string) => new TextDecoder().decode(fake.content(remote(fake, projectId).get(path)!.id));
export const writes = (fake: FakeDrive) => fake.requests().filter(r => isWrite(r.method)).length;
