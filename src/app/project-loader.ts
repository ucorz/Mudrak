import { LIMITS, SETTINGS_KEYS, TEXT_EXT, TIMING } from '../core/constants';
import { fontKey, installedPacks, isFontPath, packFileId } from '../core/font-packs';
import { sha256Hex } from '../core/hash';
import { MSG } from '../core/messages';
import { withPackageDiagnostics } from '../core/package-diagnostics';
import type { FileEntry, FileId, HistoryEntry, NewFile, Project, ProjectId } from '../core/types';
import type { CompileResult, EngineClient } from '../engine/client';
import type { EngineFile } from '../engine/protocol';
import { isStorageFull } from '../storage/errors';
import type { IDBPDatabase } from 'idb';
import type { MudrakSchema } from '../storage/db';
import type { FontStore } from '../storage/fonts';
import { listVersions, saveVersion, shouldSaveInterval } from '../storage/history';
import type { ProjectStore } from '../storage/project-store';
import type { PackagesLoop } from './packages-loop';
import { getSetting, setSetting } from './settings';

// First run and later visits (spec §9.5, §7.1): open the project used last, or create "Academic
// Paper" from the built-in template, and save every edit locally a moment after the last keystroke.

export interface TemplateEntry { id: string; name: string; description: string; main: string; files: string[] }
export interface OpenedProject { project: Project; files: FileEntry[] }

const TEMPLATE_ID = 'academic-paper';
// Used only if the template can't be fetched, so the first screen still has a document.
const FALLBACK: NewFile[] = [{ path: 'main.typ', text: '= Untitled\n\nStart writing here.\n' }];

const isText = (path: string) => (TEXT_EXT as readonly string[]).includes(path.slice(path.lastIndexOf('.') + 1).toLowerCase());

export async function fetchTemplate(base: string, id = TEMPLATE_ID): Promise<{ name: string; main: string; files: NewFile[] }> {
  const get = async (path: string) => {
    const res = await fetch(new URL(path, base));
    if (!res.ok) throw new Error(`Template file ${path} not found (HTTP ${res.status}).`);
    return res;
  };
  const index = (await (await get('templates/index.json')).json()) as TemplateEntry[];
  const entry = index.find(t => t.id === id);
  if (!entry) throw new Error(`No template ${id}.`);
  const files = await Promise.all(entry.files.map(async (path): Promise<NewFile> => {
    const res = await get(`templates/${entry.id}/${path}`);
    return isText(path) ? { path, text: await res.text() } : { path, blob: await res.blob() };
  }));
  return { name: entry.name, main: entry.main, files };
}

export async function openStartupProject(store: ProjectStore, base: string): Promise<OpenedProject> {
  const lastId = getSetting(SETTINGS_KEYS.currentProject);
  const last = lastId ? await store.getProject(lastId) : undefined;
  // Without a readable setting (localStorage blocked), the project edited last is the best guess;
  // only an empty store gets a new project.
  const project = last && last.trashedAt === undefined ? last : (await store.listProjects())[0];
  if (project) return { project, files: await store.listFiles(project.id) };

  const template = await fetchTemplate(base).catch(() => null);
  const created = template
    ? await store.createProject({ name: template.name, origin: 'template', mainFile: template.main, files: template.files })
    : await store.createProject({ name: 'Untitled', origin: 'new', mainFile: 'main.typ', files: FALLBACK });
  setSetting(SETTINGS_KEYS.currentProject, created.id);
  return { project: created, files: await store.listFiles(created.id) };
}

// The switcher's "New project" (M2-T06): the first free name of "Untitled", "Untitled 2", …
export function untitledName(names: string[]): string {
  const taken = new Set(names);
  if (!taken.has('Untitled')) return 'Untitled';
  let n = 2;
  while (taken.has(`Untitled ${n}`)) n += 1;
  return `Untitled ${n}`;
}

export async function createUntitled(store: ProjectStore): Promise<Project> {
  const name = untitledName((await store.listProjects()).map(p => p.name));
  return store.createProject({ name, origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '= Untitled' }] });
}

// What the page opens at startup: the stored project with its folders, or, when storage fails, the
// template unsaved with the warning to show (a full disk, or a browser that blocks storage).
// A share link (M4-T08) is taken off the address at startup, so a reload doesn't open it again.
export function takeShareHash(win: Pick<Window, 'location' | 'history'>): string | null {
  const { hash, pathname, search } = win.location;
  if (!hash.startsWith('#share=')) return null;
  win.history.replaceState(null, '', pathname + search);
  return hash;
}

// A share link's text, or null when the link is damaged or too large. The decoder loads only here.
async function sharedText(shareHash: string): Promise<string | null> {
  const { decodeShare, readShareHash } = await import('../core/share');
  return decodeShare(readShareHash(shareHash) ?? '').catch(() => null);
}

// `shareHash` (M4-T08) opens a new project "Shared document" with the link's text as main.typ: it is
// never synced (origin 'link', sync off). A damaged link says so, and the last project opens instead.
export async function openForBoot(store: ProjectStore | null, base: string, shareHash: string | null = null): Promise<{
  projectId: ProjectId | null; name: string; mainFile: string; files: (FileEntry | NewFile)[]; folders: string[]; warning: string | null;
}> {
  let failure: unknown = null;
  const shared = shareHash ? await sharedText(shareHash) : null;
  const sharedDoc = { name: 'Shared document', mainFile: 'main.typ', files: [{ path: 'main.typ', text: shared ?? '' }] };
  if (store) {
    const start = async () => {
      if (shared === null) return openStartupProject(store, base);
      const project = await store.createProject({ ...sharedDoc, origin: 'link' });
      setSetting(SETTINGS_KEYS.currentProject, project.id);
      return { project, files: await store.listFiles(project.id) };
    };
    const opened = await start().catch((err: unknown) => {
      failure = err;
      return null;
    });
    if (opened) {
      const { project } = opened;
      const warning = shareHash && shared === null ? MSG.shareInvalid : null;
      return { projectId: project.id, name: project.name, mainFile: project.mainFile, files: opened.files, folders: await store.listFolders(project.id), warning };
    }
  }
  return { projectId: null, folders: [], warning: isStorageFull(failure) ? MSG.storageFull : MSG.storageBlocked, ...(shared === null ? await openUnsaved(base) : sharedDoc) };
}

// Without storage (a browser that blocks IndexedDB) the template is opened unsaved.
export async function openUnsaved(base: string): Promise<{ name: string; mainFile: string; files: NewFile[] }> {
  const template = await fetchTemplate(base).catch(() => null);
  return template ? { name: template.name, mainFile: template.main, files: template.files } : { name: 'Untitled', mainFile: 'main.typ', files: FALLBACK };
}

// The browser can hand back a stored Blob whose file is gone (NotReadableError, after storage damage).
// Such a file goes to the engine empty rather than not at all, so the engine holds the same files as
// the store and the Explorer (a later update or removal finds it), and the caller reports its path:
// one damaged image must not stop the project, or the app, from opening.
export async function engineFileOf(f: { path: string; text?: string; blob?: Blob }): Promise<{ file: EngineFile; readable: boolean }> {
  if (f.text !== undefined) return { file: { path: f.path, text: f.text }, readable: true };
  const bytes = await (f.blob ?? new Blob([])).arrayBuffer().catch(() => null);
  return { file: { path: f.path, bytes: bytes ?? new ArrayBuffer(0) }, readable: bytes !== null };
}

export async function engineFilesOf(files: { path: string; text?: string; blob?: Blob }[]): Promise<{ files: EngineFile[]; unreadable: string[] }> {
  const read = await Promise.all(files.map(engineFileOf));
  return { files: read.map(r => r.file), unreadable: read.flatMap(r => (r.readable ? [] : [r.file.path])) };
}

// The fonts the engine registers (spec §6.3): the project's font files, whose bytes are the same
// buffers as the project files (sent once), and every pack stored whole. A key with the content hashes
// tells the worker when it needs a new compiler. Packs that can't be read are left out, from the fonts
// and the key: the browser can hand back a stored Blob whose file is gone (NotReadableError), and this
// runs before the editor and the Fonts dialog mount, so one bad pack must not stop every project. A
// project font that can't be read is left out the same way (its empty bytes are no font).
async function engineFonts(files: { path: string; sha256?: string }[], engineFiles: EngineFile[], packs: Pick<FontStore, 'listPacks'> | null, unreadable: string[]) {
  const own: { id: string; sha256: string; bytes: ArrayBuffer }[] = [];
  for (const [i, f] of engineFiles.entries()) {
    if (!f.bytes || !isFontPath(f.path) || unreadable.includes(f.path)) continue;
    own.push({ id: f.path, bytes: f.bytes, sha256: files[i]?.sha256 ?? (await sha256Hex(new Uint8Array(f.bytes))) });
  }
  const stored = packs ? await packs.listPacks().catch(() => []) : [];
  const byId = new Map(stored.map(e => [e.id, e]));
  const read = await Promise.all(installedPacks(stored).map(async pack => {
    try {
      const data = await Promise.all(pack.files.flatMap(f => byId.get(packFileId(pack.id, f.file)) ?? []).map(e => e.blob.arrayBuffer()));
      return [{ id: pack.id, data }];
    } catch {
      return [];
    }
  }));
  const usable = read.flat();
  return { fonts: [...own.map(f => f.bytes), ...usable.flatMap(p => p.data)], fontKey: fontKey(own, usable.map(p => p.id)) };
}

// The project goes to the engine with the cached packages its texts import (spec §6.4) and its fonts.
// The package cache is only a cache: if it can't be read, the project opens without packages, and the
// first compile's misses fetch or send them again. The files that couldn't be read are returned.
export async function openInEngine(
  engine: Pick<EngineClient, 'openProject'>, packages: Pick<PackagesLoop, 'blobsFor'> | null, mainFile: string,
  files: { path: string; text?: string; blob?: Blob; sha256?: string }[], packs: Pick<FontStore, 'listPacks'> | null = null,
): Promise<{ unreadable: string[] }> {
  const { files: engineFiles, unreadable } = await engineFilesOf(files);
  const texts = files.flatMap(f => (f.text === undefined ? [] : [f.text]));
  const blobs = packages ? await packages.blobsFor(texts).catch(() => []) : [];
  engine.openProject({ mainFile, files: engineFiles, packages: blobs, ...(await engineFonts(files, engineFiles, packs, unreadable)) });
  return { unreadable };
}

// One compile as the user sees it: while the packages loop fetched or sent something the engine was
// missing, the engine compiles again, at most LIMITS.packagesPerProject more times. A package still
// missing then gets the clear message in place of the engine's own. Each engine compile is timed on
// its own by the watchdog (M3-T08), which gives null for one it stopped: that ends the rounds, and
// the downloads in between are never timed.
export async function compileWithPackages<R extends CompileResult | null>(
  compile: () => Promise<R>, packages: Pick<PackagesLoop, 'onCompiled'> | null,
  sources: () => { mainFile: string; files: { path: string; text: string }[] },
): Promise<R> {
  let result = await compile();
  for (let round = 0; result && packages && round < LIMITS.packagesPerProject; round += 1) {
    // A failure inside the loop (storage, say) ends it; the compile itself still counts.
    const next = await packages.onCompiled(result).catch(() => 'done' as const);
    if (next !== 'recompile') break;
    result = await compile();
  }
  if (!result || result.missingPackages.length === 0) return result;
  const { mainFile, files } = sources();
  return { ...result, diagnostics: withPackageDiagnostics(result.diagnostics, result.missingPackages, files, mainFile) };
}

export interface Autosave { change(text: string): void; flush(): Promise<void>; pending(): boolean }

// Saves the latest text TIMING.autosaveMs after the last change (spec §7.1). Saves never overlap: a
// change during a save is written right after it, so the last text always wins. A failed save keeps
// its text for the next save.
export function createAutosave(save: (text: string) => Promise<unknown>, on: { saved(): void; failed(err: unknown): void }): Autosave {
  let latest: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();
  let inFlight = false;

  const run = (): Promise<void> => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    saving = saving.then(async () => {
      const text = latest;
      if (text === null) return;
      latest = null;
      inFlight = true;
      try {
        await save(text);
        if (latest === null) on.saved();
      } catch (err) {
        latest ??= text;
        on.failed(err);
      } finally {
        inFlight = false;
      }
    });
    return saving;
  };

  return {
    change(text) {
      latest = text;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { void run(); }, TIMING.autosaveMs);
    },
    flush: run,
    pending: () => latest !== null || inFlight,
  };
}

// A pending save is started when the page is hidden. Saving is asynchronous (the hash comes first),
// so a reload or close while one is pending asks first instead of losing the last keystrokes.
export function saveOnLeave(autosave: Pick<Autosave, 'flush' | 'pending'>, doc: Document, win: Window): void {
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') void autosave.flush();
  });
  win.addEventListener('beforeunload', e => {
    if (!autosave.pending()) return;
    void autosave.flush();
    e.preventDefault();
  });
}

// Local history (spec §9.3): a version of a text file on every Mod+S and before a restore, and while
// editing one at most every HISTORY.minIntervalMs, skipped when the file hasn't changed since the
// newest version. A version holds the stored text, so it is taken after the save.
export function createHistoryKeeper(db: IDBPDatabase<MudrakSchema>, store: ProjectStore, projectId: ProjectId, now: () => number = Date.now): {
  record(path: string, reason: HistoryEntry['reason']): Promise<void>; edited(path: string): Promise<void>;
} {
  const lastAt = new Map<FileId, number>();
  async function record(path: string, reason: HistoryEntry['reason']): Promise<void> {
    const file = await store.readFile(projectId, path);
    if (!file || file.text === undefined) return;
    if (reason === 'interval' && (await listVersions(db, file.id))[0]?.sha256 === file.sha256) return;
    const at = now();
    await saveVersion(db, { projectId, fileId: file.id, path, reason, sha256: file.sha256, text: file.text, createdAt: at });
    lastAt.set(file.id, at);
  }
  return {
    record,
    async edited(path) {
      const file = await store.readFile(projectId, path);
      if (file && shouldSaveInterval(lastAt.get(file.id), now())) await record(path, 'interval');
    },
  };
}
