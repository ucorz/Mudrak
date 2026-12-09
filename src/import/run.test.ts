import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { entry, hugeEntry } from '../../tests/support/hostile';
import { openMudrakDb } from '../storage/db';
import { StorageFullError } from '../storage/errors';
import { createIdbStore } from '../storage/idb-store';
import type { ProjectStore } from '../storage/project-store';
import { planImport } from './plan';
import { runImport, type NameConflictChoice } from './run';

// Spec §7.2 steps 6–10: read only what the plan accepted, then write it in one go.
let n = 0;
const fresh = async () => createIdbStore(await openMudrakDb(`mudrak-run-${++n}-${Math.random()}`));
const counting = (store: ProjectStore) => {
  const calls = { createProject: 0, writeMany: 0 };
  const wrapped: ProjectStore = {
    ...store,
    createProject: input => { calls.createProject += 1; return store.createProject(input); },
    writeMany: (id, files) => { calls.writeMany += 1; return store.writeMany(id, files); },
  };
  return { store: wrapped, calls };
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const ask = (answers: Record<string, NameConflictChoice>, applyToAll = false) => {
  const asked: string[] = [];
  const onConflict = async (path: string) => { asked.push(path); return { choice: answers[path] ?? 'skip', applyToAll }; };
  return { asked, onConflict };
};

describe('runImport', () => {
  it('imports a new project atomically', async () => {
    const { store, calls } = counting(await fresh());
    const plan = planImport([entry('Thesis/main.typ', '= Hi'), entry('Thesis/images/fig.png', PNG), entry('Thesis/refs.bib', '@book{a,}'), { ...hugeEntry(), path: 'Thesis/huge.bin' }]);
    const report = await runImport(plan, { kind: 'new', name: 'Thesis' }, { store });
    expect(calls).toEqual({ createProject: 1, writeMany: 0 });
    expect(report).toMatchObject({ imported: 3, bytes: 4 + PNG.byteLength + 9, mainFile: 'main.typ', fonts: [] });
    expect(report.skipped).toEqual([expect.objectContaining({ path: 'huge.bin', reason: 'too-large' })]);
    const project = await store.getProject(report.projectId);
    expect(project).toMatchObject({ name: 'Thesis', origin: 'import', mainFile: 'main.typ' });
    const files = await store.listFiles(report.projectId);
    expect(files.map(f => [f.path, f.kind]).sort()).toEqual([['images/fig.png', 'binary'], ['main.typ', 'text'], ['refs.bib', 'text']]);
    expect(files.find(f => f.path === 'main.typ')?.text).toBe('= Hi');
  });

  it('import is atomic on quota error', async () => {
    const real = await fresh();
    const store: ProjectStore = { ...real, createProject: () => Promise.reject(new StorageFullError('full')) };
    const plan = planImport([entry('main.typ', 'a'), entry('b.typ', 'b')]);
    await expect(runImport(plan, { kind: 'new', name: 'P' }, { store })).rejects.toBeInstanceOf(StorageFullError);
    expect(await real.listProjects()).toEqual([]);
  });

  it('existing project: replace, keep-both and skip', async () => {
    const { store, calls } = counting(await fresh());
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: ['main.typ', 'a.typ', 'b.typ', 'c.typ'].map(path => ({ path, text: 'old' })) });
    const before = await store.listFiles(project.id);
    const { asked, onConflict } = ask({ 'a.typ': 'replace', 'b.typ': 'keep-both', 'c.typ': 'skip' });
    const plan = planImport(['a.typ', 'b.typ', 'c.typ', 'd.typ'].map(path => entry(path, 'new')), { existingPaths: before.map(f => f.path) });
    const report = await runImport(plan, { kind: 'existing', projectId: project.id, folder: '', onConflict }, { store });
    expect(asked).toEqual(['a.typ', 'b.typ', 'c.typ']);
    expect(calls.writeMany).toBe(1);
    expect(report).toMatchObject({ projectId: project.id, imported: 3, mainFile: 'main.typ' });
    const after = await store.listFiles(project.id);
    const text = (path: string) => after.find(f => f.path === path)?.text;
    expect(after.map(f => f.path).sort()).toEqual(['a.typ', 'b (2).typ', 'b.typ', 'c.typ', 'd.typ', 'main.typ']);
    expect([text('a.typ'), text('b.typ'), text('b (2).typ'), text('c.typ'), text('d.typ')]).toEqual(['new', 'old', 'new', 'old', 'new']);
    expect(after.find(f => f.path === 'a.typ')?.id).toBe(before.find(f => f.path === 'a.typ')?.id);
  });

  it('applies one answer to all conflicts when asked to, and imports into a folder', async () => {
    const store = await fresh();
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }, { path: 'in/a.typ', text: 'old' }, { path: 'in/b.typ', text: 'old' }] });
    const { asked, onConflict } = ask({ 'in/a.typ': 'keep-both' }, true);
    const plan = planImport([entry('a.typ', 'new'), entry('b.typ', 'new')]);
    await runImport(plan, { kind: 'existing', projectId: project.id, folder: 'in', onConflict }, { store });
    expect(asked).toEqual(['in/a.typ']);
    expect((await store.listFiles(project.id)).map(f => f.path).sort()).toEqual(['in/a (2).typ', 'in/a.typ', 'in/b (2).typ', 'in/b.typ', 'main.typ']);
  });

  it('report lists fonts (.ttf/.otf/.ttc) and the main file', async () => {
    const store = await fresh();
    const plan = planImport(['paper.typ', 'fonts/A.TTF', 'fonts/b.otf', 'fonts/c.ttc', 'fonts/d.woff2'].map(path => entry(path, path.endsWith('.typ') ? '= x' : new Uint8Array([0, 1, 0, 0]))));
    const report = await runImport(plan, { kind: 'new', name: 'Fonts' }, { store });
    expect(report.mainFile).toBe('paper.typ');
    expect(report.fonts).toEqual(['fonts/A.TTF', 'fonts/b.otf', 'fonts/c.ttc']);
  });

  it('reports no main file when there is no .typ file', async () => {
    const store = await fresh();
    const report = await runImport(planImport([entry('notes.md', 'x')]), { kind: 'new', name: 'Notes' }, { store });
    expect(report.mainFile).toBeNull();
    expect((await store.getProject(report.projectId))?.mainFile).toBe('');
  });
});
