import { isFontPath } from '../core/font-packs';
import type { ProjectId } from '../core/types';
import type { EngineFile } from '../engine/protocol';
import type { ProjectStore } from '../storage/project-store';
import { engineFileOf } from './project-loader';

// The project open in this page (M2-T07): the latest text of each text file, the file in the editor
// and the main file. Every file action changes the store and then calls resync(), which reads the
// project again and sends the engine only the files whose hash changed, so no action has to know
// how its change reaches the engine.

type StoredFile = { path: string; text?: string; blob?: Blob; sha256?: string };
export interface SessionView {
  showDoc(path: string, text: string): void;   // another file is now in the editor
  showTree(files: string[], folders: string[], mainFile: string, openPath: string, moved?: { from: string; to: string }): void;
}
export interface Session {
  readonly projectId: ProjectId | null;
  mainFile(): string;
  openPath(): string;
  text(path: string): string | undefined;
  edit(text: string): void;
  open(path: string): boolean;                 // false for a file the editor can't show
  resync(moved?: { from: string; to: string }): Promise<{ mainMissing: boolean }>;
}

const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
// The project's font files with their hashes, in one comparable string.
const fontsIn = (hashes: Map<string, string>) => [...hashes].filter(([path]) => isFontPath(path)).map(([path, hash]) => `${path}:${hash}`).sort().join('\n');
const az = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function createSession(
  init: { projectId: ProjectId | null; mainFile: string; files: StoredFile[]; folders: string[] },
  // `flush` saves the last keystrokes; a resync calls it first, so it never reads text older than the editor's.
  // `reopen` opens the project in the engine again, for a change to its fonts (M3-T07).
  // `unreadable` hears of changed files whose stored bytes can't be read; they go to the engine empty.
  deps: {
    store: ProjectStore | null; engine: { updateFile(f: EngineFile): void; removeFile(path: string): void }; view: SessionView;
    flush?(): Promise<void>; reopen?(files: StoredFile[]): Promise<void>; unreadable?(paths: string[]): void;
  },
): Session {
  const { store, engine, view } = deps;
  let mainFile = init.mainFile;
  let openPath = mainFile;
  let texts = new Map<string, string>();
  // What the engine holds: path → content hash.
  let known = new Map<string, string>();
  const take = (files: StoredFile[]) => {
    texts = new Map(files.flatMap(f => (f.text === undefined ? [] : [[f.path, f.text] as const])));
    known = new Map(files.map(f => [f.path, f.sha256 ?? '']));
  };
  take(init.files);

  return {
    projectId: init.projectId,
    mainFile: () => mainFile,
    openPath: () => openPath,
    text: path => texts.get(path),
    edit(text) {
      if (openPath === '') return;
      texts.set(openPath, text);
      engine.updateFile({ path: openPath, text });
    },
    open(path) {
      if (!texts.has(path)) return false;
      openPath = path;
      return true;
    },
    async resync(moved) {
      if (!store || init.projectId === null) return { mainMissing: false };
      await deps.flush?.();
      const id = init.projectId;
      const [files, folders, project] = await Promise.all([store.listFiles(id), store.listFolders(id), store.getProject(id)]);
      const next = new Map(files.map(f => [f.path, f.sha256]));
      // Fonts register only when the engine opens a project, so a font added, replaced or removed
      // opens it again; anything else goes file by file.
      if (deps.reopen && fontsIn(known) !== fontsIn(next)) {
        await deps.reopen(files);
      } else {
        for (const path of known.keys()) if (!next.has(path)) engine.removeFile(path);
        // One file at a time: each one's bytes move to the worker before the next is read.
        const unreadable: string[] = [];
        for (const file of files) {
          if (known.get(file.path) === file.sha256) continue;
          const read = await engineFileOf(file);
          engine.updateFile(read.file);
          if (!read.readable) unreadable.push(file.path);
        }
        if (unreadable.length > 0) deps.unreadable?.(unreadable);
      }
      take(files);
      mainFile = project?.mainFile ?? mainFile;
      // A moved file stays in the editor; a file that's gone gives way to the main file, or else
      // the first text file, A–Z.
      if (moved && under(openPath, moved.from)) openPath = `${moved.to}${openPath.slice(moved.from.length)}`;
      if (!texts.has(openPath)) {
        openPath = texts.has(mainFile) ? mainFile : [...texts.keys()].sort(az)[0] ?? '';
        view.showDoc(openPath, texts.get(openPath) ?? '');
      }
      view.showTree(files.map(f => f.path), folders, mainFile, openPath, moved);
      return { mainMissing: mainFile !== '' && !next.has(mainFile) };
    },
  };
}
