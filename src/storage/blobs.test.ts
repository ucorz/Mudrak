import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '../core/hash';
import { canStoreBlobs, fromStored } from './blobs';
import { openMudrakDb } from './db';
import { createIdbStore } from './idb-store';

// WebKit won't keep a Blob in IndexedDB in a private (ephemeral) session: "Error preparing
// Blob/File data to be stored in object store". There a binary file is stored as its bytes, and
// readers still get a Blob (owner's decision, 2026-12-08).
const fresh = () => openMudrakDb(`mudrak-blobs-${Math.random()}`);
const bytesOf = async (blob: Blob | undefined) => [...new Uint8Array(await (blob ?? new Blob([])).arrayBuffer())];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fromStored', () => {
  it('turns stored bytes back into a Blob and leaves everything else alone', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const entry = fromStored({ id: 'f', projectId: 'p', path: 'a.bin', kind: 'binary', size: 3, sha256: 'x', blob: bytes, updatedAt: 0 });
    expect(entry.blob).toBeInstanceOf(Blob);
    expect(await bytesOf(entry.blob)).toEqual([1, 2, 3]);
    const blob = new Blob(['x']);
    expect(fromStored({ id: 'f', projectId: 'p', path: 'b.bin', kind: 'binary', size: 1, sha256: 'x', blob, updatedAt: 0 }).blob).toBe(blob);
    expect(fromStored({ id: 'f', projectId: 'p', path: 'a.typ', kind: 'text', size: 1, sha256: 'x', text: 't', updatedAt: 0 })).not.toHaveProperty('blob');
  });
});

describe('canStoreBlobs', () => {
  it('is true where IndexedDB keeps a Blob, and leaves nothing behind', async () => {
    const db = await fresh();
    expect(await canStoreBlobs(db)).toBe(true);
    expect(await db.getAll('kv')).toEqual([]);
  });

  it('is false where the browser refuses the Blob', async () => {
    const db = await fresh();
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if ((value as { value?: unknown }).value instanceof Blob) throw new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError');
      return put.call(this, value, key);
    });
    expect(await canStoreBlobs(db)).toBe(false);
    expect(await db.getAll('kv')).toEqual([]);
  });
});

describe('a store where Blobs are refused', () => {
  it('stores bytes and still hands out Blobs, in every way a binary file is written or copied', async () => {
    const db = await fresh();
    const store = createIdbStore(db, { blobs: false });
    const project = await store.createProject({ name: 'P', origin: 'import', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'm' }, { path: 'a.png', blob: new Blob([new Uint8Array([7, 8])]) }] });
    await store.writeBinary(project.id, 'b.bin', new Blob([new Uint8Array([9])]));
    await store.writeMany(project.id, [{ path: 'c.bin', blob: new Blob([new Uint8Array([4, 5, 6])]) }]);
    const stored = await db.getAll('files');
    expect(stored.filter(f => f.kind === 'binary').every(f => f.blob instanceof ArrayBuffer)).toBe(true);
    const a = await store.readFile(project.id, 'a.png');
    expect(a?.blob).toBeInstanceOf(Blob);
    expect(await bytesOf(a?.blob)).toEqual([7, 8]);
    expect(a).toMatchObject({ kind: 'binary', size: 2, sha256: await sha256Hex(new Uint8Array([7, 8])) });
    const listed = await store.listFiles(project.id);
    expect(await bytesOf(listed.find(f => f.path === 'c.bin')?.blob)).toEqual([4, 5, 6]);
    // Copies and moves keep the bytes.
    const copy = await store.duplicateProject(project.id, 'P copy');
    expect(await bytesOf((await store.readFile(copy.id, 'b.bin'))?.blob)).toEqual([9]);
    await store.renamePath(project.id, 'a.png', 'img/a.png');
    await store.trashPath(project.id, 'img/a.png');
    const [trashed] = await store.listTrashedFiles(project.id);
    expect(await bytesOf(trashed.blob)).toEqual([7, 8]);
    await store.restorePath(project.id, trashed.id);
    expect(await bytesOf((await store.readFile(project.id, 'img/a.png'))?.blob)).toEqual([7, 8]);
  });

  it('asks the browser once, on the first binary write', async () => {
    const db = await fresh();
    const store = createIdbStore(db);
    const transaction = vi.spyOn(db, 'transaction');
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'm' }] });
    const probes = () => transaction.mock.calls.filter(([names]) => names === 'kv').length;
    expect(probes()).toBe(0);
    await store.writeBinary(project.id, 'a.bin', new Blob(['a']));
    await store.writeBinary(project.id, 'b.bin', new Blob(['b']));
    expect(probes()).toBe(1);
    expect((await db.getAll('files')).filter(f => f.kind === 'binary').every(f => f.blob instanceof Blob)).toBe(true);
  });
});
