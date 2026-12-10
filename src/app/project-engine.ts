import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS } from '../core/constants';
import { MSG } from '../core/messages';
import type { OfflineInputs } from '../core/offline-state';
import type { CompileResult, EngineClient } from '../engine/client';
import { createZipClient, type ZipClient } from '../import/zip-client';
import type { MudrakSchema } from '../storage/db';
import { createFontStore, type FontStore } from '../storage/fonts';
import { scanPackageSpecs, specFromKey, specString } from '../core/packages-scan';
import { createPackageCache } from '../storage/packages';
import type { ProjectStore } from '../storage/project-store';
import type { ProjectId } from '../core/types';
import { createPackagesLoop } from './packages-loop';
import { createProjectOffline, type ProjectOffline } from './project-offline';
import { compileWithPackages, openInEngine } from './project-loader';
import type { Session } from './session';
import { getSetting } from './settings';

// The open project's side of the engine, with Typst Universe packages (spec §6.4) and fonts (§6.3):
// opening (or re-opening after a restart or a font change) sends the cached packages and the fonts,
// and a compile fetches what the engine missed and compiles again. Kept out of main.ts to keep it short.
type OpenFile = { path: string; text?: string; blob?: Blob; sha256?: string };
export interface ProjectEngine {
  open(files: OpenFile[]): Promise<void>;
  reopen(): Promise<void>;          // saves, reads the project again, opens it and compiles
  compile(): Promise<CompileResult | null>;   // null: the watchdog stopped it
  offline: ProjectOffline | null;   // packages and offline use of the open project (M3-T06)
  fontPacks: FontStore | null;      // the downloaded font packs (M3-T07)
  reportUnreadable(paths: string[]): void;   // stored files that can't be read: said once per file
  packageSpecs(): Promise<string[]>;   // for autocomplete (M4-T01): cached packages, and those the files name
}

export function connectProjectEngine(deps: {
  db: IDBPDatabase<MudrakSchema> | null; store: ProjectStore | null; projectId: ProjectId | null;
  offline: { setMissingPackages(specs: string[]): void; app(): Pick<OfflineInputs, 'swActive' | 'warm'> }; warm(): void; engine: Pick<EngineClient, 'openProject' | 'addPackage' | 'compile'>;
  session: Pick<Session, 'mainFile' | 'openPath' | 'text'>; notify(text: string): void;
  flush(): Promise<void>; recompile(): void;   // save the last keystrokes; compile now
  guard?(run: () => Promise<CompileResult>): Promise<CompileResult | null>;   // the watchdog (M3-T08): null when stopped
}): ProjectEngine {
  const { engine, session } = deps;
  const guard = deps.guard ?? (run => run());
  let zip: ZipClient | null = null;
  // Without any database (not even the in-memory one) packages can't be kept, so none are fetched.
  const autoDownload = () => getSetting(SETTINGS_KEYS.autoPackages) !== 'false';
  const cache = deps.db ? createPackageCache(deps.db) : null;
  const fontPacks = deps.db ? createFontStore(deps.db) : null;
  const loop = cache ? createPackagesLoop({
    cache, engine,
    zip: { scanPackage: tarGz => (zip ??= createZipClient()).scanPackage(tarGz) },
    fetch,
    online: () => navigator.onLine,
    autoDownload,
    now: Date.now,
    onMessage: deps.notify,
  }) : null;
  const offline = loop && cache && deps.store && deps.projectId ? createProjectOffline({
    store: deps.store, cache, loop, projectId: deps.projectId, warm: deps.warm,
    online: () => navigator.onLine, autoDownload,
    onMissing: deps.offline.setMissingPackages, app: deps.offline.app,
  }) : null;
  // The texts a missing package is looked for in: the files sent with the project, read at their
  // latest state, with the main file and the file in the editor.
  let paths: string[] = [];
  let opened: OpenFile[] = [];
  const sources = () => {
    const mainFile = session.mainFile();
    const files = [...new Set([mainFile, session.openPath(), ...paths])].flatMap(path => {
      const text = session.text(path);
      return text === undefined ? [] : [{ path, text }];
    });
    return { mainFile, files };
  };
  // Every re-open (a restart, a font change) reads the same damaged files again; the dock says so once
  // per file, so it doesn't hide what the restart itself says.
  const told = new Set<string>();
  const reportUnreadable = (unreadable: string[]) => {
    const fresh = unreadable.filter(path => !told.has(path));
    fresh.forEach(path => told.add(path));
    if (fresh.length > 0) deps.notify(MSG.fileUnreadable(fresh[0], fresh.length - 1));
  };
  const open = async (files: OpenFile[]) => {
    opened = files;
    paths = files.map(f => f.path);
    reportUnreadable((await openInEngine(engine, loop, session.mainFile(), files, fontPacks)).unreadable);
    void offline?.refresh().catch(() => undefined);
  };
  return {
    open,
    // Without storage, the files it was opened with.
    async reopen() {
      await deps.flush();
      await open(deps.store && deps.projectId ? await deps.store.listFiles(deps.projectId) : opened);
      deps.recompile();
    },
    // Each engine compile runs under the watchdog, the package downloads between them don't. A
    // compile may have fetched packages, so the status bar is worked out again after it.
    compile: () => compileWithPackages(() => guard(() => engine.compile(session.mainFile())), loop, sources)
      .finally(() => void offline?.refresh().catch(() => undefined)),
    offline,
    fontPacks,
    reportUnreadable,
    async packageSpecs() {
      const cached = cache ? await cache.list() : [];
      return [
        ...cached.flatMap(entry => { const spec = specFromKey(entry.spec); return spec ? [specString(spec)] : []; }),
        ...sources().files.flatMap(file => scanPackageSpecs(file.text)),
      ];
    },
  };
}
