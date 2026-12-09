import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { EngineFile } from '../engine/protocol';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { createSession } from './session';

// The open project in the page (M2-T07): after a change in the store, the engine gets exactly the
// files that changed, and the open file follows moves or falls back to the main file.
async function setup(paths: Record<string, string | Uint8Array>) {
  const store = createIdbStore(await openMudrakDb(`mudrak-session-${Math.random()}`));
  const project = await store.createProject({
    name: 'P', origin: 'new', mainFile: 'main.typ',
    files: Object.entries(paths).map(([path, c]) => (typeof c === 'string' ? { path, text: c } : { path, blob: new Blob([c as Uint8Array<ArrayBuffer>]) })),
  });
  const calls: string[] = [];
  const docs: [string, string][] = [];
  const trees: { open: string; main: string }[] = [];
  const engine = {
    updateFile: (f: EngineFile) => { calls.push(`update ${f.path}${f.text !== undefined ? `=${f.text}` : ` (${f.bytes?.byteLength} bytes)`}`); },
    removeFile: (path: string) => { calls.push(`remove ${path}`); },
  };
  const session = createSession(
    { projectId: project.id, mainFile: 'main.typ', files: await store.listFiles(project.id), folders: [] },
    { store, engine, view: { showDoc: (path, text) => docs.push([path, text]), showTree: (_f, _d, main, open) => trees.push({ open, main }) } },
  );
  return { store, id: project.id, session, calls, docs, trees };
}

describe('createSession', () => {
  it('sends the engine only what changed', async () => {
    const { store, id, session, calls } = await setup({ 'main.typ': 'm', 'a.typ': 'a', 'c.typ': 'c' });
    await store.writeText(id, 'a.typ', 'new');
    await store.writeBinary(id, 'b.png', new Blob([new Uint8Array([1, 2, 3])]));
    await store.trashPath(id, 'c.typ');
    await session.resync();
    expect(calls.sort()).toEqual(['remove c.typ', 'update a.typ=new', 'update b.png (3 bytes)']);
    calls.length = 0;
    await session.resync();
    expect(calls).toEqual([]);
  });

  it('keeps the latest text of the open file and passes edits to the engine', async () => {
    const { session, calls } = await setup({ 'main.typ': 'm', 'a.typ': 'a' });
    expect(session.open('a.typ')).toBe(true);
    session.edit('a2');
    expect(session.text('a.typ')).toBe('a2');
    expect(calls).toEqual(['update a.typ=a2']);
  });

  it('refuses to open a binary file', async () => {
    const { session } = await setup({ 'main.typ': 'm', 'x.png': new Uint8Array([0x89, 0x50]) });
    expect(session.open('x.png')).toBe(false);
    expect(session.openPath()).toBe('main.typ');
  });

  it('the open file follows a move without reloading the editor', async () => {
    const { store, id, session, docs, trees } = await setup({ 'main.typ': 'm', 'ch/a.typ': 'a' });
    session.open('ch/a.typ');
    await store.renamePath(id, 'ch', 'chapters');
    await session.resync({ from: 'ch', to: 'chapters' });
    expect(session.openPath()).toBe('chapters/a.typ');
    expect(docs).toEqual([]);
    expect(trees.at(-1)).toEqual({ open: 'chapters/a.typ', main: 'main.typ' });
  });

  it('opens the main file when the open file goes, and reports a missing main file', async () => {
    const { store, id, session, docs } = await setup({ 'main.typ': 'm', 'a.typ': 'a', 'b.typ': 'b' });
    session.open('a.typ');
    await store.trashPath(id, 'a.typ');
    expect(await session.resync()).toEqual({ mainMissing: false });
    expect(docs).toEqual([['main.typ', 'm']]);
    await store.trashPath(id, 'main.typ');
    expect(await session.resync()).toEqual({ mainMissing: true });
    expect(session.openPath()).toBe('b.typ');
  });

  it('picks up a new main file', async () => {
    const { store, id, session, trees } = await setup({ 'main.typ': 'm', 'paper.typ': 'p' });
    await store.updateProject(id, { mainFile: 'paper.typ' });
    await session.resync();
    expect(session.mainFile()).toBe('paper.typ');
    expect(trees.at(-1)?.main).toBe('paper.typ');
  });

  // Review M2-R: a resync read the store before the last keystrokes were saved, so the open file's
  // text went stale and a later tab switch put the old text back in the editor.
  it('saves the last keystrokes before it reads the store', async () => {
    const store = createIdbStore(await openMudrakDb(`mudrak-session-${Math.random()}`));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'm' }] });
    const engine = { updateFile: () => undefined, removeFile: () => undefined };
    const session = createSession(
      { projectId: project.id, mainFile: 'main.typ', files: await store.listFiles(project.id), folders: [] },
      { store, engine, view: { showDoc: () => undefined, showTree: () => undefined }, flush: () => store.writeText(project.id, 'main.typ', 'typed').then(() => undefined) },
    );
    await session.resync();
    expect(session.text('main.typ')).toBe('typed');
  });

  // M3-T07: fonts register only when the engine opens a project, so a font change opens it again.
  it('adding, replacing or removing a font file opens the project again instead', async () => {
    const store = createIdbStore(await openMudrakDb(`mudrak-session-${Math.random()}`));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'm' }] });
    const id = project.id;
    const calls: string[] = [];
    const engine = { updateFile: (f: EngineFile) => { calls.push(`update ${f.path}`); }, removeFile: (path: string) => { calls.push(`remove ${path}`); } };
    const session = createSession(
      { projectId: id, mainFile: 'main.typ', files: await store.listFiles(id), folders: [] },
      { store, engine, view: { showDoc: () => undefined, showTree: () => undefined }, reopen: async files => { calls.push(`reopen ${files.map(f => f.path).sort().join(' ')}`); } },
    );
    const font = (...bytes: number[]) => new Blob([new Uint8Array(bytes)]);
    await store.writeBinary(id, 'fonts/A.otf', font(1));
    await store.writeText(id, 'main.typ', 'm2');
    await session.resync();
    expect(calls).toEqual(['reopen fonts/A.otf main.typ']);
    expect(session.text('main.typ')).toBe('m2');

    calls.length = 0;
    await store.writeBinary(id, 'fonts/A.otf', font(2));
    await session.resync();
    await store.writeText(id, 'main.typ', 'm3');
    await session.resync();
    await store.trashPath(id, 'fonts/A.otf');
    await session.resync();
    expect(calls).toEqual(['reopen fonts/A.otf main.typ', 'update main.typ', 'reopen main.typ']);
  });

  // Review M3 (Important 1): a changed file whose stored Blob can't be read (NotReadableError) made
  // the resync reject, so the file action that called it failed and the engine missed the others.
  it('sends a changed file it cannot read as empty, sends the rest, and names it', async () => {
    const gone = Object.assign(new Blob([new Uint8Array([1])]), {
      arrayBuffer: () => Promise.reject(new DOMException('The requested file could not be read.', 'NotReadableError')),
    });
    const files: { path: string; text?: string; blob?: Blob; sha256: string }[] = [{ path: 'main.typ', text: 'm', sha256: 'h1' }];
    const store = { listFiles: async () => files, listFolders: async () => [], getProject: async () => ({ mainFile: 'main.typ' }) };
    const calls: string[] = [];
    const reported: string[][] = [];
    const session = createSession({ projectId: 'p1', mainFile: 'main.typ', files: [...files], folders: [] }, {
      store: store as never,
      engine: { updateFile: (f: EngineFile) => { calls.push(`update ${f.path}${f.text !== undefined ? `=${f.text}` : ` (${f.bytes?.byteLength} bytes)`}`); }, removeFile: () => undefined },
      view: { showDoc: () => undefined, showTree: () => undefined },
      unreadable: paths => { reported.push(paths); },
    });
    files.push({ path: 'img.png', blob: gone, sha256: 'h2' }, { path: 'a.typ', text: 'a', sha256: 'h3' });
    await session.resync();
    expect(calls.sort()).toEqual(['update a.typ=a', 'update img.png (0 bytes)']);
    expect(reported).toEqual([['img.png']]);
  });
});
