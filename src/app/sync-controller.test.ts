import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { MSG } from '../core/messages';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import type { ProjectStore } from '../storage/project-store';
import { createDriveClient } from '../sync/drive-client';
import { createTokenManager, type GisOAuth2 } from '../sync/tokens';
import { createFakeDrive } from '../../tests/support/fake-drive';
import { fakeLocks } from '../../tests/support/fake-locks';
import type { DriveConnection } from './drive-connect';
import { withFileEvents } from './file-events';
import { createSyncController } from './sync-controller';

// The controller (M5-T06) over a real store, the fake Drive and a token manager with a stand-in for
// Google's script, in a page stand-in whose clock and network the tests set.
async function harness(opts: { locks?: LockManager; fetch?: (base: typeof fetch) => typeof fetch; wrap?: (s: ProjectStore) => ProjectStore; resync?: () => Promise<void> } = {}) {
  const db = await openMudrakDb(`mudrak-sync-controller-${Math.random()}`);
  const store = withFileEvents(createIdbStore(db));
  const fake = createFakeDrive();
  const clock = { now: 0 };
  let answer: ((r: { access_token: string; expires_in: number }) => void) | null = null;
  const gis: GisOAuth2 = { initTokenClient: cfg => { answer = cfg.callback; return { requestAccessToken: () => answer?.({ access_token: 'tok', expires_in: 3600 }) }; }, revoke: () => undefined };
  const tokens = createTokenManager(() => clock.now);
  tokens.prepare(gis, '123-abc.apps.googleusercontent.com');
  tokens.request();
  const drive = createDriveClient({ fetch: opts.fetch ? opts.fetch(fake.fetch) : fake.fetch, getToken: () => tokens.getToken(), sleep: async () => undefined, random: () => 0 });
  const connection = { tokens, drive } as unknown as DriveConnection;
  const win = { navigator: { onLine: true }, setTimeout, clearTimeout, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as Window;
  const notes: string[] = [];
  const locks = opts.locks ?? fakeLocks();   // Node's own navigator.locks would be shared by every test
  const open = async (name: string, o: { synced?: boolean; editing?: boolean } = {}) => {
    const project = await store.createProject({ name, origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: `= ${name}` }] });
    if (o.synced) await store.updateProject(project.id, { sync: { enabled: true } });
    const controller = await createSyncController({
      projectId: project.id, store: opts.wrap ? opts.wrap(store) : store, db, connection, editing: o.editing ?? true, win,
      notify: text => notes.push(text), flush: async () => undefined, resync: opts.resync ?? (async () => undefined), locks,
    });
    return { project, controller };
  };
  return { store, fake, clock, tokens, notes, open };
}

const settled = (c: { status(): string }, status: string) => vi.waitFor(() => expect(c.status()).toBe(status));

describe('sync controller', () => {
  it('a token that expires between passes asks for Reconnect', async () => {
    const h = await harness();
    const { controller } = await h.open('A', { synced: true });
    controller.syncNow();
    await settled(controller, 'synced');
    h.clock.now = 3_600_000;
    controller.syncNow();
    await settled(controller, 'reconnect-needed');
    expect(h.tokens.state).toBe('expired');
  });

  it('two tabs editing two synced projects both sync, one pass at a time', async () => {
    const locks = fakeLocks();
    const h = await harness({ locks });
    const a = await h.open('A', { synced: true });
    const b = await h.open('B', { synced: true });
    expect(locks.names()).toEqual([]);
    a.controller.syncNow();
    b.controller.syncNow();
    await settled(a.controller, 'synced');
    await settled(b.controller, 'synced');
    expect([a.controller.follower(), b.controller.follower()]).toEqual([false, false]);
    await vi.waitFor(() => expect(locks.names()).toEqual([]));
  });

  it('a pass waits while another tab is in one, then runs', async () => {
    const locks = fakeLocks();
    const h = await harness({ locks });
    const { controller } = await h.open('A', { synced: true });
    // Another tab's pass starts now and holds the lock.
    let release: () => void = () => undefined;
    void locks.request('mudrak:sync', { mode: 'exclusive' }, () => new Promise<void>(resolve => { release = resolve; }));
    controller.syncNow();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(controller.status()).not.toBe('synced');
    release();
    await settled(controller, 'synced');
  });

  it('the editor is reloaded right after a pull, while the pass still runs', async () => {
    // The manifest is written last in a pass: still at its first revision means the pass isn't over.
    const seen: (string | undefined)[] = [];
    let manifest = (): string | undefined => undefined;
    const h = await harness({ resync: async () => { seen.push(manifest()); } });
    manifest = () => h.fake.files().find(f => f.name === '.typst-manifest.json')?.headRevisionId;
    const { controller, project } = await h.open('A', { synced: true });
    controller.syncNow();
    await settled(controller, 'synced');
    const main = h.fake.files().find(f => f.name === 'main.typ')!;
    h.fake.editRemote(main.id, new TextEncoder().encode('= From Drive'));
    controller.syncNow();
    await vi.waitFor(async () => expect((await h.store.readFile(project.id, 'main.typ'))?.text).toBe('= From Drive'));
    await settled(controller, 'synced');
    expect(seen[0]).toBe('r1');
  });

  it('errors show as statuses: server errors, the network gone, and a bug', async () => {
    let offline = false;
    const h = await harness({ fetch: base => (async (input, init) => { if (offline) throw new TypeError('Failed to fetch'); return base(input, init); }) as typeof fetch });
    const { controller } = await h.open('A', { synced: true });
    h.fake.failNext(500, { times: 6 });   // every attempt the client makes at the first request
    controller.syncNow();
    await settled(controller, 'error');
    offline = true;
    controller.syncNow();
    await settled(controller, 'offline');
    offline = false;
    controller.syncNow();
    await settled(controller, 'synced');

    const broken = await harness({ wrap: s => ({ ...s, listFolders: async () => { throw new TypeError('folders is not a function'); } }) });
    const b = await broken.open('B', { synced: true });
    b.controller.syncNow();
    await settled(b.controller, 'error');
  });

  it('Sync now in a tab that only follows says so, and only for a project that syncs', async () => {
    const h = await harness({ locks: fakeLocks() });
    const synced = await h.open('A', { synced: true, editing: false });
    synced.controller.syncNow();
    const quiet = await h.open('B', { editing: false });
    quiet.controller.syncNow();
    expect(h.notes).toEqual([MSG.syncOtherTab]);
  });

  it('a trigger during a pass queues one more, not one each', async () => {
    const h = await harness();
    const { controller } = await h.open('A', { synced: true });
    controller.syncNow();
    controller.syncNow();
    controller.syncNow();
    await settled(controller, 'synced');
    await new Promise(resolve => setTimeout(resolve, 50));
    // Each pass writes the manifest once: two passes leave its second revision.
    expect(h.fake.files().filter(f => f.name === '.typst-manifest.json').map(f => f.headRevisionId)).toEqual(['r2']);
  });
});
