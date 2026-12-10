import type { IDBPDatabase } from 'idb';
import { TIMING } from '../core/constants';
import { sha256Hex } from '../core/hash';
import { MSG } from '../core/messages';
import { numberedPath } from '../core/paths';
import type { FileEntry, ProjectId } from '../core/types';
import type { MudrakSchema } from '../storage/db';
import { PathExistsError } from '../storage/errors';
import { isNotFound } from '../storage/folder-disk';
import { keepInTrash } from '../storage/folder-records';
import { conflictCopyName, externalChangeAction } from '../storage/folder-scan';
import type { FileMethods, FolderStore } from '../storage/folder-store';
import { saveVersion } from '../storage/history';
import { noteError } from './message';
import type { ConflictChoice, ConflictItem } from './dialogs/conflicts';
import type { Session } from './session';
import { e2eNumber, exposeTestHook } from './test-hook';

// Between the page and a live folder (spec §7.5). Saves and scans run one at a time. A scan that finds
// a file changed or deleted on disk marks it stale until the editor has read the folder again; a save
// to a stale path, or to one that changed on disk since the last scan or save, opens the conflict
// dialog instead of writing. So no save of text the editor held before a change overwrites it.

export interface FolderSession {
  projectId: ProjectId | null; editing: boolean;
  session: Pick<Session, 'resync' | 'openPath'>;
  pending(): boolean;   // keystrokes in the open file that aren't saved yet
  switchTo(id: ProjectId): Promise<void>;
  readOnly?(): void;    // the folder can't be read: nothing typed could be saved
}
export interface FolderGuard {
  methods: FileMethods;
  attach(open: FolderSession): void;   // the open project's session, for reloads
  scan(): Promise<void>;
  listen(): void;                      // scans on focus and every TIMING.folderPollMs while visible
}
type Ask = (items: ConflictItem[], opts: { otherLabel: 'disk' }) => Promise<Map<string, ConflictChoice>>;
type Local = { text?: string; blob?: Blob };

const FAILED_SCANS_BEFORE_NOTICE = 3;   // 15 s at the 5 s poll

const openDialog: Ask = async (items, opts) => (await import('./dialogs/conflicts')).openConflictDialog(items, opts);
const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const sizeOf = (local: Local) => (local.text !== undefined ? new TextEncoder().encode(local.text).byteLength : local.blob?.size ?? 0);

export function guardFolder(store: FolderStore, deps: {
  db: IDBPDatabase<MudrakSchema>; projectId: ProjectId; lost(kind: 'gone' | 'permission'): void; ask?: Ask; now?(): Date;
  notify?(text: string): void;   // scans that keep failing for another reason (M4 review)
}): FolderGuard {
  const { db, projectId: id } = deps;
  const ask = deps.ask ?? openDialog;
  const now = deps.now ?? (() => new Date());
  let queue: Promise<unknown> = Promise.resolve();
  const run = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job);
    queue = next.catch(() => undefined);
    return next;
  };
  const stale = new Set<string>();
  // "Keep disk version": saves of the text the editor still holds are dropped until it reloads.
  const dropping = new Map<string, FileEntry>();
  let open: FolderSession | null = null;
  let scans = 0;
  let scheduled = false;   // a reload is coming that hasn't noted the stale paths yet: it covers new ones
  let running = false;     // a reload has noted them: a new one follows it
  let again = false;

  // A key pressed in the open file that isn't saved yet.
  const typing = (path: string) => !!open && path === open.session.openPath() && open.pending();

  // Once the work queued now is done, the editor reads the folder again; its resync saves the last
  // keystrokes first, and those meet the checks in `save`. Paths marked before it are then fresh,
  // unless the reload failed or keys were pressed while it read the folder: those keystrokes went
  // into the text the editor held before, so their save asks. Dropping saves ends with the reload
  // either way; after it, a save asks instead of vanishing.
  const reloadSoon = () => {
    if (!open || scheduled) return;
    if (running) {
      again = true;
      return;
    }
    scheduled = true;
    setTimeout(() => void (async () => {
      await queue;
      scheduled = false;
      running = true;
      const marked = [...stale, ...dropping.keys()];
      const fresh = await open?.session.resync().then(() => true, () => false);
      for (const path of marked) {
        dropping.delete(path);
        if (fresh && !typing(path)) stale.delete(path);
        else stale.add(path);
      }
      running = false;
      if (again) {
        again = false;
        reloadSoon();
      }
    })(), 0);
  };

  // A changed or deleted file is stale either way: 'reload' when it has no edits here, 'conflict'
  // when it has, whose waiting save then meets the dialog through the reload's flush.
  const mark = (diff: { added: string[]; removed: string[]; changed: string[] }) => {
    for (const path of [...diff.changed, ...diff.removed]) {
      if (externalChangeAction({ changedOnDisk: true, localDirty: typing(path) }) !== 'none') stale.add(path);
    }
    if (diff.added.length + diff.changed.length + diff.removed.length > 0) reloadSoon();
  };

  // The version a choice replaces stays recoverable: a text in History (its dialog shows texts), any
  // other file in Trash.
  const keepVersion = async (fileId: string, path: string, content: Local) => {
    if (content.text === undefined) return void (await keepInTrash(db, id, path, content));
    await saveVersion(db, { projectId: id, fileId, path, reason: 'before-conflict', sha256: await sha256Hex(content.text), text: content.text });
  };
  const write = (path: string, content: Local) => (content.text !== undefined ? store.writeText(id, path, content.text) : store.writeBinary(id, path, content.blob ?? new Blob([])));
  const free = async (path: string) => (await store.readFile(id, path)) === undefined && !(await store.isChangedOnDisk(path));
  const same = async (disk: FileEntry, local: Local) => (local.text !== undefined
    ? disk.text === local.text
    : disk.text === undefined && disk.sha256 === (await sha256Hex(new Uint8Array(await (local.blob ?? new Blob([])).arrayBuffer()))));

  // Inside a queued save: what is on disk now against what the editor wanted to save.
  async function resolve(path: string, local: Local): Promise<FileEntry> {
    let disk = await store.readFile(id, path);
    if (!disk) {
      // Made on disk since the last scan, or gone from it: a scan tells which, and shows a new file
      // with its content. A file it still doesn't show is one the folder hides; it is never written over.
      mark(await store.scan());
      disk = await store.readFile(id, path);
      if (!disk && (await store.isChangedOnDisk(path))) throw new PathExistsError(`${path} already exists on disk.`);
    }
    // The same content on both sides: nothing to choose.
    if (disk && (await same(disk, local))) {
      const written = await write(path, local);
      stale.delete(path);
      return written;
    }
    const item: ConflictItem = {
      path, kind: disk ? 'content' : 'deleted-other', localText: local.text, localBlob: local.blob, localSize: sizeOf(local), localTime: now().getTime(),
      ...(disk ? { otherText: disk.text, otherBlob: disk.blob, otherSize: disk.size, otherTime: disk.updatedAt } : {}),
    };
    const choice = (await ask([item], { otherLabel: 'disk' })).get(path) ?? 'keep-both';
    if (choice === 'keep-other') {
      // The local version stays recoverable: in History, or in Trash when the disk file is gone.
      if (disk) await keepVersion(disk.id, path, local);
      const kept = disk ?? (await keepInTrash(db, id, path, local));
      dropping.set(path, kept);
      mark(await store.scan());
      reloadSoon();
      return kept;
    }
    if (disk && choice === 'keep-local') await keepVersion(disk.id, path, { text: disk.text, blob: disk.blob });
    if (disk && choice === 'keep-both') {
      let copy = conflictCopyName(path, 'disk', now());
      for (let n = 2; !(await free(copy)); n++) copy = numberedPath(conflictCopyName(path, 'disk', now()), n);
      await write(copy, { text: disk.text, blob: disk.blob });
    }
    const written = await write(path, local);
    stale.delete(path);
    // The editor then shows what was saved, and the tree any copy (it may have read the disk meanwhile).
    reloadSoon();
    return written;
  }
  const save = (path: string, local: Local) => run(async () => {
    const dropped = dropping.get(path);
    if (dropped) return dropped;
    if (stale.has(path) || (await store.isChangedOnDisk(path))) return resolve(path, local);
    return write(path, local);
  });
  // After a move or a delete, nothing stale is left at the old paths.
  const settled = <T>(path: string, work: () => Promise<T>) => run(async () => {
    const result = await work();
    for (const p of stale) if (under(p, path)) stale.delete(p);
    return result;
  });

  let stopped = false;
  let failedScans = 0;
  const scan = () => run(async () => {
    if (stopped) return;
    try {
      mark(await store.scan());
      scans += 1;
      failedScans = 0;
    } catch (err) {
      const kind = isNotFound(err) ? 'gone' : err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError') ? 'permission' : null;
      // Any other failure (a database that refuses the write, say) may pass, so the next poll tries
      // again. Saves still check the disk first. One that persists is said once, until a scan works.
      if (!kind) {
        noteError(err instanceof Error ? err.message : String(err));
        failedScans += 1;
        if (failedScans === FAILED_SCANS_BEFORE_NOTICE) deps.notify?.(MSG.folderScanFailed);
        return;
      }
      stopped = true;
      deps.lost(kind);
    }
  });

  return {
    methods: {
      listFiles: pid => store.listFiles(pid),
      readFile: (pid, path) => store.readFile(pid, path),
      listFolders: pid => store.listFolders(pid),
      listTrashedFiles: pid => store.listTrashedFiles(pid),
      writeText: (pid, path, text) => (pid === id ? save(path, { text }) : store.writeText(pid, path, text)),
      writeBinary: (pid, path, blob) => (pid === id ? save(path, { blob }) : store.writeBinary(pid, path, blob)),
      writeMany: (pid, files) => run(() => store.writeMany(pid, files)),
      createFolder: (pid, path) => run(() => store.createFolder(pid, path)),
      renamePath: (pid, from, to) => settled(from, () => store.renamePath(pid, from, to)),
      trashPath: (pid, path) => settled(path, () => store.trashPath(pid, path)),
      restorePath: (pid, fileId) => run(() => store.restorePath(pid, fileId)),
    },
    attach(session) {
      open = session;
    },
    scan,
    listen() {
      exposeTestHook({ folderScans: () => scans });
      let busy = false;
      const tick = () => {
        if (busy || stopped) return;
        busy = true;
        void scan().finally(() => { busy = false; });
      };
      window.addEventListener('focus', tick);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
      setInterval(() => { if (document.visibilityState === 'visible') tick(); }, e2eNumber('folderPollMs', TIMING.folderPollMs));
      tick();
    },
  };
}
