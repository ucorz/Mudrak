import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MSG } from '../core/messages';
import { fakeRoot, listPaths, putFile, readText } from '../../tests/support/fake-fs';
import { openMudrakDb } from '../storage/db';
import { PathExistsError } from '../storage/errors';
import { addFolderProject } from '../storage/folder-records';
import { createFolderStore } from '../storage/folder-store';
import { listVersions } from '../storage/history';
import type { ConflictChoice, ConflictItem } from './dialogs/conflicts';
import { guardFolder } from './folder-watch';

// The guard between the editor and a live folder (spec §7.5): saves, outside changes and the conflict
// dialog, on an in-memory disk. `answer` is what the dialog's user chooses.
let n = 0;
async function guarded(answer: ConflictChoice | (() => Promise<ConflictChoice>), files: Record<string, string> = { 'main.typ': '= Start' }) {
  n += 1;
  const db = await openMudrakDb(`folder-watch-${n}-${Math.random()}`);
  const root = fakeRoot();
  for (const [path, text] of Object.entries(files)) await putFile(root, path, text);
  const { id } = await addFolderProject(db, { name: 'Thesis', handle: root });
  const store = createFolderStore(id, root, db);
  await store.scan();
  const asked: ConflictItem[][] = [];
  // A real resync saves the editor's last keystrokes first (`flush`), then reads the folder (`during`:
  // a key pressed meanwhile); `fail` makes it fail.
  const state: { pending: boolean; resyncs: number; fail?: boolean; flush?: () => Promise<unknown>; during?: () => void } = { pending: false, resyncs: 0 };
  const guard = guardFolder(store, {
    db, projectId: id, lost: () => undefined, now: () => new Date(2026, 11, 9, 18, 30),
    ask: async items => {
      asked.push(items);
      const choice = typeof answer === 'string' ? answer : await answer();
      return new Map(items.map(item => [item.path, choice]));
    },
  });
  guard.attach({
    projectId: id, editing: true, pending: () => state.pending, switchTo: async () => undefined,
    session: {
      openPath: () => 'main.typ',
      resync: async () => {
        await state.flush?.();
        state.during?.();
        if (state.fail) throw new Error('The folder could not be read.');
        state.resyncs += 1;
        return { mainMissing: false };
      },
    },
  });
  const versions = async (path: string) => {
    const file = (await db.getAllFromIndex('files', 'byProject', id)).find(f => f.path === path);
    return file ? (await listVersions(db, file.id)).map(v => [v.reason, v.text]) : [];
  };
  return { db, root, id, store, guard, asked, state, versions, save: (text: string, path = 'main.typ') => guard.methods.writeText(id, path, text) };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

describe('guardFolder', () => {
  // M4 review: a scan that fails for a reason other than a missing folder or permission (a database
  // that refuses the write, say) is tried again at the next poll, and said once when it keeps failing.
  it('says once when scans keep failing for another reason, and says nothing while they work', async () => {
    const db = await openMudrakDb(`folder-watch-failing-${Math.random()}`);
    const root = fakeRoot();
    await putFile(root, 'main.typ', '= Start');
    const { id } = await addFolderProject(db, { name: 'Thesis', handle: root });
    const real = createFolderStore(id, root, db);
    let failing = true;
    const store = { ...real, scan: () => (failing ? Promise.reject(new Error('The transaction was aborted.')) : real.scan()) };
    const lost: string[] = [];
    const said: string[] = [];
    const guard = guardFolder(store, { db, projectId: id, lost: kind => { lost.push(kind); }, notify: text => { said.push(text); } });
    for (let i = 0; i < 2; i++) await guard.scan();
    expect(said).toEqual([]);
    for (let i = 0; i < 4; i++) await guard.scan();
    expect(said).toEqual([MSG.folderScanFailed]);
    failing = false;
    await guard.scan();
    failing = true;
    for (let i = 0; i < 3; i++) await guard.scan();
    expect(said).toEqual([MSG.folderScanFailed, MSG.folderScanFailed]);
    expect(lost).toEqual([]);
  });

  it('saves straight to disk when the disk has not changed', async () => {
    const { root, asked, save } = await guarded('keep-both');
    await save('= Mine');
    expect(await readText(root, 'main.typ')).toBe('= Mine');
    expect(asked).toEqual([]);
  });

  it('asks before saving over a file changed on disk; Keep disk version leaves the disk as it is', async () => {
    const { root, asked, save, state, versions } = await guarded('keep-other');
    await putFile(root, 'main.typ', '= Disk');
    // Keystrokes typed on the old text before the dialog opened, saved by the reload's flush: dropped.
    state.flush = () => save('= Mine, typed on');
    await save('= Mine');
    expect(asked).toEqual([[expect.objectContaining({ path: 'main.typ', kind: 'content', localText: '= Mine', otherText: '= Disk' })]]);
    expect(await versions('main.typ')).toEqual([['before-conflict', '= Mine']]);
    await settle();
    expect(state.resyncs).toBe(1);
    expect(await readText(root, 'main.typ')).toBe('= Disk');
    delete state.flush;
    await save('= After the reload');
    expect(await readText(root, 'main.typ')).toBe('= After the reload');
    expect(asked).toHaveLength(1);
  });

  it('Keep local keeps the disk version in history, saves, and reloads the editor', async () => {
    const { root, save, state, versions } = await guarded('keep-local');
    await putFile(root, 'main.typ', '= Disk');
    await save('= Mine');
    expect(await readText(root, 'main.typ')).toBe('= Mine');
    expect(await versions('main.typ')).toEqual([['before-conflict', '= Disk']]);
    await settle();
    expect(state.resyncs).toBe(1);
  });

  it('Keep local keeps a binary\'s disk version in Trash, where it can be restored', async () => {
    const { root, id, store, guard } = await guarded('keep-local');
    await putFile(root, 'img.png', new Uint8Array([137, 80, 0, 1]));
    await store.scan();
    await putFile(root, 'img.png', new Uint8Array([137, 80, 0, 2]));
    await guard.methods.writeBinary(id, 'img.png', new Blob([new Uint8Array([137, 80, 0, 3])]));
    const trashed = await store.listTrashedFiles(id);
    expect(trashed.map(f => f.path)).toEqual(['img.png']);
    expect(new Uint8Array(await (trashed[0].blob ?? new Blob()).arrayBuffer())).toEqual(new Uint8Array([137, 80, 0, 2]));
  });

  it('asks when keystrokes arrive while the editor reloads', async () => {
    const { root, asked, guard, save, state } = await guarded('keep-other');
    await putFile(root, 'main.typ', '= Disk');
    state.during = () => { state.pending = true; };
    await guard.scan();
    await settle();
    expect(state.resyncs).toBe(1);
    await save('= Start x');
    expect(asked).toHaveLength(1);
    expect(await readText(root, 'main.typ')).toBe('= Disk');
  });

  it('asks again after Keep disk version when the reload fails, instead of dropping saves', async () => {
    const { root, asked, save, state } = await guarded('keep-other');
    state.fail = true;
    await putFile(root, 'main.typ', '= Disk');
    await save('= Mine');
    await settle();
    await save('= Mine again');
    expect(asked).toHaveLength(2);
    expect(await readText(root, 'main.typ')).toBe('= Disk');
  });

  it('shows a file made on disk before a scan saw it; Keep both keeps both versions', async () => {
    const { root, asked, save } = await guarded('keep-both');
    await putFile(root, 'notes.typ', 'from outside');
    await save('mine', 'notes.typ');
    expect(asked[0]).toEqual([expect.objectContaining({ path: 'notes.typ', kind: 'content', localText: 'mine', otherText: 'from outside' })]);
    expect(await readText(root, 'notes.typ')).toBe('mine');
    expect(await readText(root, 'notes (disk copy 2026-12-09 1830).typ')).toBe('from outside');
  });

  it('refuses to save over a file on disk that the folder hides, without asking', async () => {
    const { root, asked, save } = await guarded('keep-local', { 'main.typ': '= Start', 'notes/.DS_Store': 'x' });
    await expect(save('y', 'notes/.DS_Store')).rejects.toBeInstanceOf(PathExistsError);
    expect(asked).toEqual([]);
    expect(await readText(root, 'notes/.DS_Store')).toBe('x');
  });

  it('saves without asking when the disk already has the same text', async () => {
    const { root, asked, save } = await guarded('keep-other');
    await putFile(root, 'main.typ', '= Same');
    await save('= Same');
    expect(asked).toEqual([]);
    expect(await readText(root, 'main.typ')).toBe('= Same');
  });

  it('Keep both saves the disk version beside the file', async () => {
    const { root, save, state } = await guarded('keep-both');
    await putFile(root, 'main.typ', '= Disk');
    await save('= Mine');
    expect(await readText(root, 'main.typ')).toBe('= Mine');
    expect(await readText(root, 'main (disk copy 2026-12-09 1830).typ')).toBe('= Disk');
    await settle();
    expect(state.resyncs).toBe(1);
  });

  it('asks when a scan saw the change first and the editor still saves the old text', async () => {
    const { root, asked, guard, save, state } = await guarded('keep-other');
    await putFile(root, 'main.typ', '= Disk');
    state.pending = true;
    await guard.scan();
    await save('= Mine');
    expect(asked.map(items => items.map(i => i.path))).toEqual([['main.typ']]);
    expect(await readText(root, 'main.typ')).toBe('= Disk');
  });

  it('reloads after a scan that found an outside change, and not after one that found nothing', async () => {
    const { root, guard, state } = await guarded('keep-both');
    await guard.scan();
    await settle();
    expect(state.resyncs).toBe(0);
    await putFile(root, 'notes.typ', 'new');
    await guard.scan();
    await settle();
    expect(state.resyncs).toBe(1);
  });

  it('asks with deleted-other for a file deleted on disk; Keep disk version keeps the text in Trash', async () => {
    const { root, id, store, asked, save } = await guarded('keep-other', { 'main.typ': '= Start', 'b.typ': 'b' });
    await root.removeEntry('main.typ');
    await save('= Mine');
    expect(asked[0]).toEqual([expect.objectContaining({ path: 'main.typ', kind: 'deleted-other', localText: '= Mine' })]);
    expect(await listPaths(root)).toEqual(['b.typ']);
    expect(await store.listTrashedFiles(id)).toMatchObject([{ path: 'main.typ', text: '= Mine' }]);
  });

  it('holds other saves while the dialog waits for an answer', async () => {
    let choose: (choice: ConflictChoice) => void = () => undefined;
    const { root, save } = await guarded(() => new Promise(resolve => { choose = resolve; }), { 'main.typ': '= Start', 'b.typ': 'b' });
    await putFile(root, 'main.typ', '= Disk');
    const first = save('= Mine');
    const second = save('b, edited', 'b.typ');
    await settle();
    expect(await readText(root, 'b.typ')).toBe('b');
    choose('keep-local');
    await Promise.all([first, second]);
    expect(await readText(root, 'b.typ')).toBe('b, edited');
    expect(await readText(root, 'main.typ')).toBe('= Mine');
  });
});
