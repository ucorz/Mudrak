import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMING } from '../core/constants';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { MSG } from '../core/messages';
import { createAutosave, createUntitled, openForBoot, openStartupProject, untitledName } from './project-loader';

describe('autosave', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('saves the last text once, after the pause', async () => {
    const saved: string[] = [];
    const autosave = createAutosave(async text => { saved.push(text); }, { saved: () => {}, failed: () => {} });
    autosave.change('a');
    autosave.change('ab');
    await vi.advanceTimersByTimeAsync(TIMING.autosaveMs);
    expect(saved).toEqual(['ab']);
  });

  it('knows when a change is not saved yet', async () => {
    const autosave = createAutosave(async () => {}, { saved: () => {}, failed: () => {} });
    expect(autosave.pending()).toBe(false);
    autosave.change('a');
    expect(autosave.pending()).toBe(true);
    await vi.advanceTimersByTimeAsync(TIMING.autosaveMs);
    expect(autosave.pending()).toBe(false);
  });

  it('keeps the text of a failed save, so the next save writes it', async () => {
    const saved: string[] = [];
    let fail = true;
    const failures: unknown[] = [];
    const autosave = createAutosave(async text => {
      if (fail) throw new Error('QuotaExceededError');
      saved.push(text);
    }, { saved: () => {}, failed: err => failures.push(err) });
    autosave.change('draft');
    await vi.advanceTimersByTimeAsync(TIMING.autosaveMs);
    expect(failures).toHaveLength(1);
    expect(autosave.pending()).toBe(true);
    fail = false;
    await autosave.flush();
    expect(saved).toEqual(['draft']);
    expect(autosave.pending()).toBe(false);
  });
});

describe('startup project', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('opens the latest project when the last one opened is unknown, instead of creating another', async () => {
    // localStorage blocked: nothing can be read or written.
    vi.stubGlobal('window', { get localStorage(): Storage { throw new Error('SecurityError'); } });
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: URL) => { fetched.push(String(url)); return new Response('', { status: 404 }); });
    const store = createIdbStore(await openMudrakDb(`loader-${Math.random()}`));
    const existing = await store.createProject({ name: 'Thesis', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '= Mine' }] });
    const opened = await openStartupProject(store, 'https://example.test/Mudrak/');
    expect(opened.project.id).toBe(existing.id);
    expect(fetched).toEqual([]);
    expect((await store.listProjects()).length).toBe(1);
  });
});

// The switcher's "New project" (M2-T06): "Untitled", then "Untitled 2" and so on.
describe('new project', () => {
  it('names a new project after the first free "Untitled"', () => {
    expect(untitledName([])).toBe('Untitled');
    expect(untitledName(['Paper', 'Untitled'])).toBe('Untitled 2');
    expect(untitledName(['Untitled', 'Untitled 2', 'Untitled 4'])).toBe('Untitled 3');
  });

  it('creates it with main.typ holding "= Untitled"', async () => {
    const store = createIdbStore(await openMudrakDb(`mudrak-untitled-${Math.random()}`));
    const first = await createUntitled(store);
    const second = await createUntitled(store);
    expect([first.name, second.name]).toEqual(['Untitled', 'Untitled 2']);
    expect(first).toMatchObject({ origin: 'new', mainFile: 'main.typ' });
    expect((await store.readFile(first.id, 'main.typ'))?.text).toBe('= Untitled');
  });
});

// Startup (moved out of main.ts in M2-T08): the stored project, or the template unsaved with a warning.
describe('openForBoot', () => {
  it('opens the stored project with its folders', async () => {
    const store = createIdbStore(await openMudrakDb(`mudrak-boot-${Math.random()}`));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'x' }], folders: ['empty'] });
    const opened = await openForBoot(store, 'http://localhost/');
    expect(opened).toMatchObject({ projectId: project.id, name: 'P', mainFile: 'main.typ', folders: ['empty'], warning: null });
  });

  it('opens an unsaved project with a warning when storage is blocked', async () => {
    const opened = await openForBoot(null, 'http://127.0.0.1:9/');
    expect(opened).toMatchObject({ projectId: null, folders: [], warning: MSG.storageBlocked });
    expect(opened.files.length).toBeGreaterThan(0);
  });
});
