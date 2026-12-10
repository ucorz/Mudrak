import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MSG } from '../core/messages';
import type { EngineClient } from '../engine/client';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { createPackageCache } from '../storage/packages';
import { connectProjectEngine } from './project-engine';

// M3-T07: re-opening the project in the engine (after a restart, or a font pack downloaded or removed)
// saves the last keystrokes, reads the project again, sends it with the installed packs, and compiles.
describe('connectProjectEngine', () => {
  it('reopen saves first, sends the stored files with the installed packs, then compiles', async () => {
    const db = await openMudrakDb(`mudrak-pe-${Math.random()}`);
    const store = createIdbStore(db);
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '= A' }] });
    const steps: string[] = [];
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const engine = {
      openProject: (p: Parameters<EngineClient['openProject']>[0]) => { steps.push('open'); opened.push(p); },
      addPackage: () => undefined,
      compile: async () => ({ ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] }),
    };
    const projectEngine = connectProjectEngine({
      db, store, projectId: project.id, engine, notify: () => undefined, warm: () => undefined,
      offline: { setMissingPackages: () => undefined, app: () => ({ swActive: false, warm: null }) },
      session: { mainFile: () => 'main.typ', openPath: () => 'main.typ', text: () => undefined },
      flush: async () => { steps.push('flush'); await store.writeText(project.id, 'main.typ', '= Typed'); },
      recompile: () => { steps.push('compile'); },
    });
    await projectEngine.fontPacks?.putPackFile('emoji', 'NotoColorEmoji.ttf', new Blob([new Uint8Array([7])]));
    await projectEngine.reopen();
    expect(steps).toEqual(['flush', 'open', 'compile']);
    expect(opened[0].files).toEqual([{ path: 'main.typ', text: '= Typed' }]);
    expect(opened[0].fontKey).toBe('pack:emoji');
    expect(opened[0].fonts).toHaveLength(1);
  });

  it('without storage, reopen sends the files it opened with', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const projectEngine = connectProjectEngine({
      db: null, store: null, projectId: null, notify: () => undefined, warm: () => undefined,
      engine: { openProject: p => { opened.push(p); }, addPackage: () => undefined, compile: async () => ({ ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] }) },
      offline: { setMissingPackages: () => undefined, app: () => ({ swActive: false, warm: null }) },
      session: { mainFile: () => 'main.typ', openPath: () => 'main.typ', text: () => undefined },
      flush: async () => undefined, recompile: () => undefined,
    });
    expect(projectEngine.fontPacks).toBeNull();
    await projectEngine.open([{ path: 'main.typ', text: '= Unsaved' }]);
    await projectEngine.reopen();
    expect(opened.map(p => p.files)).toEqual([[{ path: 'main.typ', text: '= Unsaved' }], [{ path: 'main.typ', text: '= Unsaved' }]]);
  });

  // Review M3 (Important 1): boot awaits open() before the editor mounts, and every restart, font
  // change and offline start goes through reopen(); an unreadable file stopped all of them.
  it('opens and reopens a project with an unreadable file, and says so once per file', async () => {
    const gone = () => Object.assign(new Blob([new Uint8Array([1])]), {
      arrayBuffer: () => Promise.reject(new DOMException('The requested file could not be read.', 'NotReadableError')),
    });
    const files = [{ path: 'main.typ', text: '= A' }, { path: 'img.png', blob: gone() }];
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const notes: string[] = [];
    const compiles: string[] = [];
    const projectEngine = connectProjectEngine({
      db: null, store: { listFiles: async () => files } as never, projectId: 'p1', notify: t => { notes.push(t); }, warm: () => undefined,
      engine: { openProject: p => { opened.push(p); }, addPackage: () => undefined, compile: async () => ({ ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] }) },
      offline: { setMissingPackages: () => undefined, app: () => ({ swActive: false, warm: null }) },
      session: { mainFile: () => 'main.typ', openPath: () => 'main.typ', text: () => undefined },
      flush: async () => undefined, recompile: () => { compiles.push('compile'); },
    });
    await projectEngine.open(files);
    await projectEngine.reopen();
    expect(opened.map(p => p.files.map(f => [f.path, f.text ?? f.bytes?.byteLength]))).toEqual([
      [['main.typ', '= A'], ['img.png', 0]], [['main.typ', '= A'], ['img.png', 0]],
    ]);
    expect(compiles).toEqual(['compile']);
    expect(notes).toEqual([MSG.fileUnreadable('img.png')]);
    // A resync that finds more of them names only the new ones.
    projectEngine.reportUnreadable(['img.png', 'a.png', 'b.png']);
    expect(notes).toEqual([MSG.fileUnreadable('img.png'), MSG.fileUnreadable('a.png', 1)]);
  });

  // M3-T08: each engine compile runs under the watchdog's guard, which gives null for a stopped one.
  it('compiles through the guard, and a stopped compile gives null', async () => {
    const compiled = { ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] };
    const guarded: string[] = [];
    let stop = false;
    const projectEngine = connectProjectEngine({
      db: null, store: null, projectId: null, notify: () => undefined, warm: () => undefined,
      engine: { openProject: () => undefined, addPackage: () => undefined, compile: async main => { guarded.push(`compile ${main}`); return compiled; } },
      offline: { setMissingPackages: () => undefined, app: () => ({ swActive: false, warm: null }) },
      session: { mainFile: () => 'main.typ', openPath: () => 'main.typ', text: () => undefined },
      flush: async () => undefined, recompile: () => undefined,
      guard: async run => {
        guarded.push('guard');
        const out = await run();
        return stop ? null : out;
      },
    });
    expect(await projectEngine.compile()).toEqual(compiled);
    stop = true;
    expect(await projectEngine.compile()).toBeNull();
    expect(guarded).toEqual(['guard', 'compile main.typ', 'guard', 'compile main.typ']);
  });

  // M4-T01: autocomplete offers the cached packages, then those the project's files name.
  it('lists cached package specs, then the specs the open files name', async () => {
    const db = await openMudrakDb(`mudrak-pe-${Math.random()}`);
    await createPackageCache(db, { blobs: true }).put({ spec: 'preview/cetz/0.4.2', tarGz: new Blob([new Uint8Array([1])]), size: 1, imports: [] }, 1);
    const texts: Record<string, string> = { 'main.typ': '#import "@preview/hello:0.1.0": *', 'ch.typ': '#import "@preview/cetz:0.4.2"\n#import "@preview/b:1.0.0"' };
    const projectEngine = connectProjectEngine({
      db, store: null, projectId: null, notify: () => undefined, warm: () => undefined,
      engine: { openProject: () => undefined, addPackage: () => undefined, compile: async () => ({ ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] }) },
      offline: { setMissingPackages: () => undefined, app: () => ({ swActive: false, warm: null }) },
      session: { mainFile: () => 'main.typ', openPath: () => 'main.typ', text: path => texts[path] },
      flush: async () => undefined, recompile: () => undefined,
    });
    await projectEngine.open([{ path: 'main.typ', text: texts['main.typ'] }, { path: 'ch.typ', text: texts['ch.typ'] }, { path: 'a.png', blob: new Blob([]) }]);
    expect(await projectEngine.packageSpecs()).toEqual(['@preview/cetz:0.4.2', '@preview/hello:0.1.0', '@preview/cetz:0.4.2', '@preview/b:1.0.0']);
  });
});
