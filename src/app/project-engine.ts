import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS } from '../core/constants';
import type { CompileResult, EngineClient } from '../engine/client';
import { createZipClient, type ZipClient } from '../import/zip-client';
import type { MudrakSchema } from '../storage/db';
import { createPackageCache } from '../storage/packages';
import { createPackagesLoop } from './packages-loop';
import { compileWithPackages, openInEngine } from './project-loader';
import type { Session } from './session';
import { getSetting } from './settings';

// The open project's side of the engine, with Typst Universe packages (spec §6.4): opening (or
// re-opening after a restart) sends the cached packages, and a compile fetches what the engine missed
// and compiles again. Kept out of main.ts to keep it short.
export interface ProjectEngine {
  open(files: { path: string; text?: string; blob?: Blob }[]): Promise<void>;
  compile(): Promise<CompileResult>;
}

export function connectProjectEngine(deps: {
  db: IDBPDatabase<MudrakSchema> | null; engine: Pick<EngineClient, 'openProject' | 'addPackage' | 'compile'>;
  session: Pick<Session, 'mainFile' | 'openPath' | 'text'>; notify(text: string): void;
}): ProjectEngine {
  const { engine, session } = deps;
  let zip: ZipClient | null = null;
  // Without any database (not even the in-memory one) packages can't be kept, so none are fetched.
  const loop = deps.db ? createPackagesLoop({
    cache: createPackageCache(deps.db), engine,
    zip: { scanPackage: tarGz => (zip ??= createZipClient()).scanPackage(tarGz) },
    fetch,
    online: () => navigator.onLine,
    autoDownload: () => getSetting(SETTINGS_KEYS.autoPackages) !== 'false',
    now: Date.now,
    onMessage: deps.notify,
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
    },
    compile: () => compileWithPackages(() => engine.compile(session.mainFile()), loop, sources),
  };
}
