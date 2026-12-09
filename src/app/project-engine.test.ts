import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { EngineClient } from '../engine/client';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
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
      offline: { setMissingPackages: () => undefined },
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
      offline: { setMissingPackages: () => undefined },
      session: { mainFile: () => 'main.typ', openPath: () => 'main.typ', text: () => undefined },
      flush: async () => undefined, recompile: () => undefined,
    });
    expect(projectEngine.fontPacks).toBeNull();
    await projectEngine.open([{ path: 'main.typ', text: '= Unsaved' }]);
    await projectEngine.reopen();
    expect(opened.map(p => p.files)).toEqual([[{ path: 'main.typ', text: '= Unsaved' }], [{ path: 'main.typ', text: '= Unsaved' }]]);
  });

  // M3-T08: each engine compile runs under the watchdog's guard, which gives null for a stopped one.
  it('compiles through the guard, and a stopped compile gives null', async () => {
    const compiled = { ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] };
    const guarded: string[] = [];
    let stop = false;
    const projectEngine = connectProjectEngine({
      db: null, store: null, projectId: null, notify: () => undefined, warm: () => undefined,
      engine: { openProject: () => undefined, addPackage: () => undefined, compile: async main => { guarded.push(`compile ${main}`); return compiled; } },
      offline: { setMissingPackages: () => undefined },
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
});
