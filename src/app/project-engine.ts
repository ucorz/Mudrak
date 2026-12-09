import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS } from '../core/constants';
import type { CompileResult, EngineClient } from '../engine/client';
import { createZipClient, type ZipClient } from '../import/zip-client';
import type { MudrakSchema } from '../storage/db';
import { createPackageCache } from '../storage/packages';
import type { ProjectStore } from '../storage/project-store';
import type { ProjectId } from '../core/types';
import { createPackagesLoop } from './packages-loop';
import { createProjectOffline, type ProjectOffline } from './project-offline';
import { compileWithPackages, openInEngine } from './project-loader';
import type { Session } from './session';
import { getSetting } from './settings';

// The open project's side of the engine, with Typst Universe packages (spec §6.4): opening (or
// re-opening after a restart) sends the cached packages, and a compile fetches what the engine missed
// and compiles again. Kept out of main.ts to keep it short.
export interface ProjectEngine {
  open(files: { path: string; text?: string; blob?: Blob }[]): Promise<void>;
  compile(): Promise<CompileResult>;
  offline: ProjectOffline | null;   // packages and offline use of the open project (M3-T06)
}

export function connectProjectEngine(deps: {
  db: IDBPDatabase<MudrakSchema> | null; store: ProjectStore | null; projectId: ProjectId | null;
  offline: { setMissingPackages(specs: string[]): void }; warm(): void; engine: Pick<EngineClient, 'openProject' | 'addPackage' | 'compile'>;
  session: Pick<Session, 'mainFile' | 'openPath' | 'text'>; notify(text: string): void;
}): ProjectEngine {
  const { engine, session } = deps;
  let zip: ZipClient | null = null;
  // Without any database (not even the in-memory one) packages can't be kept, so none are fetched.
  const autoDownload = () => getSetting(SETTINGS_KEYS.autoPackages) !== 'false';
  const cache = deps.db ? createPackageCache(deps.db) : null;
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
    onMissing: deps.offline.setMissingPackages,
  }) : null;
  // The texts a missing package is looked for in: the files sent with the project, read at their
  // latest state, with the main file and the file in the editor.
  let paths: string[] = [];
  const sources = () => {
    const mainFile = session.mainFile();
    const files = [...new Set([mainFile, session.openPath(), ...paths])].flatMap(path => {
      const text = session.text(path);
      return text === undefined ? [] : [{ path, text }];
    });
    return { mainFile, files };
  };
  return {
    async open(files) {
      paths = files.map(f => f.path);
      await openInEngine(engine, loop, session.mainFile(), files);
      void offline?.refresh().catch(() => undefined);
    },
    // A compile may have fetched packages, so the status bar is worked out again after it.
    compile: () => compileWithPackages(() => engine.compile(session.mainFile()), loop, sources)
      .finally(() => void offline?.refresh().catch(() => undefined)),
    offline,
  };
}
