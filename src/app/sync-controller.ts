import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS, SYNC } from '../core/constants';
import { sha256Hex } from '../core/hash';
import { MSG } from '../core/messages';
import type { Project, ProjectId, SyncStatus } from '../core/types';
import type { MudrakSchema } from '../storage/db';
import { saveVersion } from '../storage/history';
import { markSafeCopy } from '../storage/kv';
import { acquireSyncLeader, createChannel } from '../storage/locks';
import type { ProjectStore } from '../storage/project-store';
import { createSyncRecordStore } from '../storage/sync-records';
import { DriveAuthError } from '../sync/drive-client';
import { createSyncEngine, type SyncConflict, type SyncDeps } from '../sync/sync-engine';
import type { BusyTracker } from './busy';
import type { DriveConnection } from './drive-connect';
import { onFilesChanged, withoutFileEvents } from './file-events';
import { noteError } from './message';
import { getSetting } from './settings';
import { resolveWithDialog } from './sync-conflicts';

// When and where a project syncs (spec §8.5, §11.4; M5-T06). Only the tab that edits the project and
// holds `mudrak:sync` runs passes; the others show its status. Passes run one at a time, a trigger
// during one queues one more, and a failed pass never touches local edits.

export interface SyncControllerDeps {
  projectId: ProjectId; store: ProjectStore; db: IDBPDatabase<MudrakSchema>; connection: DriveConnection; editing: boolean; win: Window;
  busy?: BusyTracker; notify(text: string): void; flush(): Promise<void>; resync(): Promise<void>;
  locks?: LockManager;   // navigator.locks when not given
}
export interface SyncController {
  status(): SyncStatus; lastSyncAt(): number | undefined; follower(): boolean; conflicts(): SyncConflict[];
  project(): Project | undefined; canEnable(): boolean;
  setEnabled(on: boolean): Promise<void>;
  syncNow(): void;
  onChange(cb: () => void): () => void;
  stop(): void;   // lets go of the sync lock and stops listening
}

export async function createSyncController(deps: SyncControllerDeps): Promise<SyncController> {
  const { projectId, store, connection, win } = deps;
  let project = await store.getProject(projectId);
  // The engine's writes tell no one (its pulls aren't changes to sync), and each read it makes to
  // check a file first saves the editor's last keystrokes, so typing during a pass is seen.
  const quiet = withoutFileEvents(store);
  const engineStore: ProjectStore = { ...quiet, readFile: async (id, path) => { await deps.flush(); return quiet.readFile(id, path); } };
  const syncDeps: SyncDeps = {
    store: engineStore, records: createSyncRecordStore(deps.db), drive: connection.drive,
    saveHistory: e => saveVersion(deps.db, e), markSafeCopy: id => markSafeCopy(deps.db, id, Date.now()), hash: sha256Hex,
    now: () => Date.now(), sleep: ms => new Promise<void>(resolve => win.setTimeout(resolve, ms)), random: Math.random,
  };
  const engine = createSyncEngine(syncDeps);
  // The conflict dialog (M5-T07) opens after a pass that found conflicts, once at a time; the answers
  // are carried out and another pass runs. Until then the engine leaves those files alone.
  let resolving = false;
  const resolve = (found: SyncConflict[]) => {
    if (resolving || found.length === 0) return;
    resolving = true;
    void resolveWithDialog(found, { ...syncDeps, projectId })
      .then(() => deps.resync(), err => noteError(err instanceof Error ? `Sync conflict: ${err.message}` : 'Sync conflict failed'))
      .finally(() => {
        resolving = false;
        void pass();
      });
  };
  const listeners = new Set<() => void>();
  let status: SyncStatus = 'not-connected';
  let lastSyncAt = project?.sync.lastSyncAt;
  let conflicts: SyncConflict[] = [];
  let dirty = false;
  let running = false;
  let queued = false;
  let timer: number | undefined;
  const enabled = () => project?.sync.enabled === true;
  // Only a tab that edits a project that syncs asks for the lock; one that didn't get it waits in
  // line and leads when the holder goes (spec §8.5).
  let lead: { readonly leader: boolean; release(): void } | null = null;
  const leading = () => lead?.leader === true;
  const takeLead = async () => {
    if (lead || !deps.editing || !enabled()) return;
    lead = await acquireSyncLeader(deps.locks, () => {
      set(idle());
      void pass();
    });
  };
  const channel = createChannel(m => {
    if (leading() || m.type !== 'sync-status' || m.projectId !== projectId) return;
    status = m.status;
    lastSyncAt = m.lastSyncAt;
    for (const cb of listeners) cb();
  });
  const set = (next: SyncStatus) => {
    status = next;
    if (leading()) channel.post({ type: 'sync-status', projectId, status, ...(lastSyncAt !== undefined ? { lastSyncAt } : {}) });
    for (const cb of listeners) cb();
  };
  // What to show between passes, from the connection and what changed.
  const idle = (): SyncStatus => {
    const state = connection.tokens.state;
    if (state === 'expired') return 'reconnect-needed';
    // Someone who connected before needs one click on a new visit: the token was never stored.
    if (state !== 'connected') return getSetting(SETTINGS_KEYS.driveOptIn) === 'true' ? 'reconnect-needed' : 'not-connected';
    if (!win.navigator.onLine) return 'offline';
    return dirty || lastSyncAt === undefined ? 'changes-not-synced' : conflicts.length > 0 ? 'conflict' : 'synced';
  };

  const pass = async (): Promise<void> => {
    if (!enabled() || !leading()) return;
    if (running) {
      queued = true;
      return;
    }
    // A token past its time is expired, though no request has said so yet: Reconnect shows.
    if (connection.tokens.getToken() === null && connection.tokens.state === 'connected') connection.tokens.markExpired();
    if (connection.tokens.getToken() === null || !win.navigator.onLine) return set(idle());
    running = true;
    dirty = false;
    set('syncing');
    const done = deps.busy?.begin('sync');
    try {
      await deps.flush();
      const result = await engine.syncProject(projectId);
      project = await store.getProject(projectId);
      lastSyncAt = project?.sync.lastSyncAt ?? Date.now();
      conflicts = result.conflicts;
      if (result.pulled + result.createdLocal + result.trashedLocal + result.moved > 0) await deps.resync();
      if (result.bothRenamed.length > 0) deps.notify(MSG.bothRenamed(result.bothRenamed.length));
      set(conflicts.length > 0 ? 'conflict' : dirty ? 'changes-not-synced' : 'synced');
      resolve(conflicts);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        connection.tokens.markExpired();
        set('reconnect-needed');
      } else if (!win.navigator.onLine || (err instanceof TypeError && /fetch|network|load failed/i.test(err.message))) {
        set('offline');   // fetch's own failure; any other TypeError is a bug and an error below
      } else {
        noteError(err instanceof Error ? `Sync: ${err.message}` : 'Sync failed');
        set('error');
      }
    } finally {
      done?.();
      running = false;
      if (queued) {
        queued = false;
        void pass();
      }
    }
  };

  // Triggers (spec §11.4): an edit (after SYNC.autoSyncDelayMs, unless switched off), coming back
  // online, focus after SYNC.focusResyncMs, a new token, and Sync now or Mod+S.
  const unwatch = onFilesChanged(id => {
    if (id !== projectId || !enabled()) return;
    dirty = true;
    if (!running) set(idle());
    win.clearTimeout(timer);
    if (getSetting(SETTINGS_KEYS.autoSync) !== 'false') timer = win.setTimeout(() => void pass(), SYNC.autoSyncDelayMs);
  });
  const online = () => void pass();
  const focus = () => { if (lastSyncAt === undefined || Date.now() - lastSyncAt > SYNC.focusResyncMs) void pass(); };
  win.addEventListener('online', online);
  win.addEventListener('focus', focus);
  const untoken = connection.tokens.onChange(state => {
    if (state === 'connected') void pass();
    else if (!running) set(idle());
  });
  await takeLead();
  if (leading()) set(idle());

  return {
    status: () => status,
    lastSyncAt: () => lastSyncAt,
    follower: () => !leading(),
    conflicts: () => conflicts,
    project: () => project,
    canEnable: () => deps.editing && project !== undefined && project.origin !== 'link',
    async setEnabled(on) {
      if (!project || (on && project.origin === 'link') || !deps.editing) return;
      project = await store.updateProject(projectId, { sync: { ...project.sync, enabled: on } });
      if (on) await takeLead();
      else {
        lead?.release();
        lead = null;
      }
      if (on) void pass();
      for (const cb of listeners) cb();
    },
    syncNow() {
      if (!enabled()) return;
      if (!leading()) deps.notify(MSG.syncOtherTab);
      else void pass();
    },
    onChange(cb) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
    stop() {
      lead?.release();
      lead = null;
      unwatch();
      untoken();
      channel.close();
      win.clearTimeout(timer);
      win.removeEventListener('online', online);
      win.removeEventListener('focus', focus);
      listeners.clear();
    },
  };
}
