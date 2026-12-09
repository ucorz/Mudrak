import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, TIMING } from '../core/constants';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { MSG } from '../core/messages';
import type { Diagnostic } from '../core/types';
import type { CompileResult, EngineClient } from '../engine/client';
import { encodeShare } from '../core/share';
import { compileWithPackages, createAutosave, createUntitled, openForBoot, openInEngine, openStartupProject, saveOnLeave, takeShareHash, untitledName } from './project-loader';

// Moved out of main.ts in M4-T03, unchanged: hiding the page saves, and leaving it with a save
// pending asks first.
describe('saveOnLeave', () => {
  it('saves when the page is hidden, and asks before leaving with a save pending', () => {
    const handlers = new Map<string, (e: { preventDefault(): void }) => void>();
    const on = (type: string, fn: (e: { preventDefault(): void }) => void) => { handlers.set(type, fn); };
    const doc = { visibilityState: 'visible', addEventListener: on };
    let flushed = 0;
    let pending = true;
    saveOnLeave({ flush: async () => { flushed += 1; }, pending: () => pending }, doc as never, { addEventListener: on } as never);
    const event = { preventDefault: vi.fn() };
    handlers.get('visibilitychange')?.(event);
    expect(flushed).toBe(0);
    doc.visibilityState = 'hidden';
    handlers.get('visibilitychange')?.(event);
    expect(flushed).toBe(1);
    handlers.get('beforeunload')?.(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(flushed).toBe(2);
    pending = false;
    handlers.get('beforeunload')?.(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(flushed).toBe(2);
  });
});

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

  // M4-T08: a share link opens as a new project, never synced; a damaged one says so.
  it('opens a share link as a new project "Shared document" that is never synced', async () => {
    const store = createIdbStore(await openMudrakDb(`mudrak-boot-${Math.random()}`));
    await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'x' }] });
    const opened = await openForBoot(store, 'http://localhost/', `#share=${await encodeShare('= Shared\nनमस्ते')}`);
    expect(opened).toMatchObject({ name: 'Shared document', mainFile: 'main.typ', folders: [], warning: null });
    expect(opened.files.map(f => [f.path, f.text])).toEqual([['main.typ', '= Shared\nनमस्ते']]);
    expect(await store.getProject(opened.projectId ?? '')).toMatchObject({ origin: 'link', sync: { enabled: false } });
  });

  it('opens the last project and says so when the share link is damaged', async () => {
    const store = createIdbStore(await openMudrakDb(`mudrak-boot-${Math.random()}`));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'x' }] });
    expect(await openForBoot(store, 'http://localhost/', '#share=!!!')).toMatchObject({ projectId: project.id, name: 'P', warning: MSG.shareInvalid });
    expect((await store.listProjects()).map(p => p.name)).toEqual(['P']);
  });

  it('opens a share link unsaved when storage is blocked', async () => {
    const opened = await openForBoot(null, 'http://127.0.0.1:9/', `#share=${await encodeShare('= Shared')}`);
    expect(opened).toMatchObject({ projectId: null, name: 'Shared document', mainFile: 'main.typ', warning: MSG.storageBlocked });
    expect(opened.files.map(f => [f.path, f.text])).toEqual([['main.typ', '= Shared']]);
  });
});

describe('takeShareHash', () => {
  it('takes a share hash off the address, so a reload opens it only once', () => {
    const replaceState = vi.fn();
    const win = { location: { hash: '#share=abc', pathname: '/Mudrak/', search: '?e2e=1' }, history: { replaceState } };
    expect(takeShareHash(win as never)).toBe('#share=abc');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/Mudrak/?e2e=1');
  });

  it('leaves any other hash alone', () => {
    const replaceState = vi.fn();
    expect(takeShareHash({ location: { hash: '#other', pathname: '/', search: '' }, history: { replaceState } } as never)).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe('packages in the engine', () => {
  const result = (missingPackages: string[], diagnostics: Diagnostic[] = []): CompileResult => ({ ok: missingPackages.length === 0, ms: 1, pages: [], diagnostics, missingPackages });
  const raw: Diagnostic = { path: 'main.typ', severity: 'error', message: 'package not found (searched for @preview/nope:1.0.0)', line: 1, col: 9, endLine: 1, endCol: 30 };
  const sources = () => ({ mainFile: 'main.typ', files: [{ path: 'main.typ', text: '#import "@preview/nope:1.0.0": *' }] });

  it('opens the project with the cached packages its texts need', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const blobsFor = vi.fn(async () => [{ spec: 'preview/a/1.0.0', tarGz: new ArrayBuffer(2) }]);
    await openInEngine({ openProject: p => { opened.push(p); } }, { blobsFor }, 'main.typ', [
      { path: 'main.typ', text: '#import "@preview/a:1.0.0"' }, { path: 'img.png', blob: new Blob([new Uint8Array([1])]) },
    ]);
    expect(blobsFor).toHaveBeenCalledWith(['#import "@preview/a:1.0.0"']);
    expect(opened).toHaveLength(1);
    expect(opened[0].packages?.map(p => p.spec)).toEqual(['preview/a/1.0.0']);
    expect(opened[0].files.map(f => f.path)).toEqual(['main.typ', 'img.png']);
    await openInEngine({ openProject: p => { opened.push(p); } }, null, 'main.typ', []);
    expect(opened[1]).toEqual({ mainFile: 'main.typ', files: [], packages: [], fonts: [], fontKey: '' });
  });

  it('opens the project without packages when the package cache fails', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const blobsFor = vi.fn(async () => { throw new Error('Connection to Indexed Database server lost'); });
    await openInEngine({ openProject: p => { opened.push(p); } }, { blobsFor }, 'main.typ', [{ path: 'main.typ', text: '#import "@preview/a:1.0.0"' }]);
    expect(opened).toEqual([{ mainFile: 'main.typ', files: [{ path: 'main.typ', text: '#import "@preview/a:1.0.0"' }], packages: [], fonts: [], fontKey: '' }]);
  });

  // M3-T07: the project's .ttf/.otf/.ttc files and every fully stored pack go to the engine as fonts,
  // with the key that names them; a font file also stays a project file.
  const bytes = async (buffer: ArrayBuffer | undefined) => [...new Uint8Array(buffer ?? new ArrayBuffer(0))];
  const pack = (id: string, size = 1) => ({ id, projectId: null, fileName: id.slice(id.indexOf('/') + 1), blob: new Blob([new Uint8Array(size).fill(9)]), size });

  it('sends the project fonts and the installed packs, with their key', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const listPacks = vi.fn(async () => [pack('emoji/NotoColorEmoji.ttf'), pack('cjk-sc/NotoSansSC-Regular.otf', 2)]);
    await openInEngine({ openProject: p => { opened.push(p); } }, null, 'main.typ', [
      { path: 'main.typ', text: '= A' },
      { path: 'fonts/B.TTF', blob: new Blob([new Uint8Array([1, 2])]), sha256: 'hb' },
      { path: 'img.png', blob: new Blob([new Uint8Array([5])]), sha256: 'hi' },
      { path: 'a.otf', blob: new Blob([new Uint8Array([3])]), sha256: 'ha' },
    ], { listPacks });
    const [open] = opened;
    expect(open.files.map(f => f.path)).toEqual(['main.typ', 'fonts/B.TTF', 'img.png', 'a.otf']);
    expect(open.fontKey).toBe('a.otf:ha,fonts/B.TTF:hb,pack:emoji');
    expect(await Promise.all((open.fonts ?? []).map(bytes))).toEqual([[1, 2], [3], [9]]);
    // A font file's bytes go once: the same buffer is the project file and the font.
    expect(open.fonts?.[0]).toBe(open.files[1].bytes);
  });

  it('hashes a font file that has no hash yet, and opens without packs when they cannot be read', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const listPacks = vi.fn(async () => { throw new Error('idb'); });
    await openInEngine({ openProject: p => { opened.push(p); } }, null, 'main.typ', [
      { path: 'main.typ', text: '= A' }, { path: 'f.otf', blob: new Blob([new TextEncoder().encode('abc')]) },
    ], { listPacks });
    expect(opened[0].fontKey).toBe('f.otf:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(opened[0].fonts).toHaveLength(1);
  });

  // Review M3-T07: a stored Blob whose file is gone rejects arrayBuffer() (NotReadableError), and the
  // open ran before the editor and the Fonts dialog mount, so one bad pack stopped every project.
  it('leaves out a pack whose file cannot be read, from the fonts and the key', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const gone = Object.assign(new Blob([new Uint8Array([1])]), {
      arrayBuffer: () => Promise.reject(new DOMException('The requested file could not be read.', 'NotReadableError')),
    });
    const listPacks = vi.fn(async () => [
      { ...pack('emoji/NotoColorEmoji.ttf'), blob: gone },
      pack('cjk-sc/NotoSansSC-Regular.otf', 2), pack('cjk-sc/NotoSerifSC-Regular.otf', 3),
    ]);
    await openInEngine({ openProject: p => { opened.push(p); } }, null, 'main.typ', [
      { path: 'main.typ', text: '= A' }, { path: 'a.otf', blob: new Blob([new Uint8Array([4])]), sha256: 'ha' },
    ], { listPacks });
    expect(opened[0].fontKey).toBe('a.otf:ha,pack:cjk-sc');
    expect(await Promise.all((opened[0].fonts ?? []).map(bytes))).toEqual([[4], [9, 9], [9, 9, 9]]);
  });

  // Review M3 (Important 1): the same NotReadableError on a project file rejected the whole open, and
  // boot awaits it before the editor mounts, so one damaged image locked the user out of the app.
  it('opens the project with an unreadable file sent empty, kept out of the fonts, and names it', async () => {
    const opened: Parameters<EngineClient['openProject']>[0][] = [];
    const gone = () => Object.assign(new Blob([new Uint8Array([1])]), {
      arrayBuffer: () => Promise.reject(new DOMException('The requested file could not be read.', 'NotReadableError')),
    });
    const result = await openInEngine({ openProject: p => { opened.push(p); } }, null, 'main.typ', [
      { path: 'main.typ', text: '= A' }, { path: 'img.png', blob: gone() }, { path: 'f.otf', blob: gone(), sha256: 'hf' },
      { path: 'ok.png', blob: new Blob([new Uint8Array([5])]) },
    ]);
    expect(result).toEqual({ unreadable: ['img.png', 'f.otf'] });
    expect(opened).toHaveLength(1);
    expect(opened[0].files.map(f => [f.path, f.text ?? f.bytes?.byteLength])).toEqual([['main.typ', '= A'], ['img.png', 0], ['f.otf', 0], ['ok.png', 1]]);
    expect(opened[0].fonts).toEqual([]);
    expect(opened[0].fontKey).toBe('');
  });

  it('compiles again while the loop fetched something, and stops at the round limit', async () => {
    const compile = vi.fn(async () => result(['@preview/a:1.0.0']));
    const onCompiled = vi.fn(async () => 'recompile' as const);
    await compileWithPackages(compile, { onCompiled }, sources);
    expect(compile).toHaveBeenCalledTimes(LIMITS.packagesPerProject + 1);
    expect(onCompiled).toHaveBeenCalledTimes(LIMITS.packagesPerProject);

    const answers = ['recompile', 'done'] as const;
    const twice = vi.fn(async () => result([]));
    let n = 0;
    await compileWithPackages(twice, { onCompiled: async () => answers[n++] }, sources);
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it('shows a clear error for a package still missing, in place of the engine message', async () => {
    const out = await compileWithPackages(async () => result(['@preview/nope:1.0.0'], [raw]), { onCompiled: async () => 'done' }, sources);
    expect(out.diagnostics.map(d => [d.message, d.line])).toEqual([[MSG.packageMissing('@preview/nope:1.0.0'), 1]]);
    const failing = await compileWithPackages(async () => result(['@preview/nope:1.0.0'], [raw]), { onCompiled: async () => { throw new Error('idb'); } }, sources);
    expect(failing.diagnostics.map(d => d.message)).toEqual([MSG.packageMissing('@preview/nope:1.0.0')]);
    const plain = await compileWithPackages(async () => result([], [raw]), null, sources);
    expect(plain.diagnostics).toEqual([raw]);
  });

  // M3-T08: the watchdog times each engine compile on its own and gives null for one it stopped;
  // the package downloads in between aren't timed, and a stopped compile ends the rounds.
  it('ends at a compile the watchdog stopped, in the first round or a later one', async () => {
    const onCompiled = vi.fn(async () => 'recompile' as const);
    expect(await compileWithPackages(async () => null, { onCompiled }, sources)).toBeNull();
    expect(onCompiled).not.toHaveBeenCalled();

    const answers = [result(['@preview/a:1.0.0']), null];
    const compile = vi.fn(async () => answers.shift() ?? null);
    expect(await compileWithPackages(compile, { onCompiled }, sources)).toBeNull();
    expect(compile).toHaveBeenCalledTimes(2);
    expect(onCompiled).toHaveBeenCalledTimes(1);
  });
});
