import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { onFilesChanged, withFileEvents, withoutFileEvents } from './file-events';

describe('file events', () => {
  it('tell listeners which project changed after each kind of file change, until they stop', async () => {
    const store = withFileEvents(createIdbStore(await openMudrakDb(`mudrak-file-events-${Math.random()}`)));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'A' }] });
    const heard: string[] = [];
    const stop = onFilesChanged(id => heard.push(id));
    await store.writeText(project.id, 'main.typ', 'B');
    await store.writeBinary(project.id, 'a.bin', new Blob([new Uint8Array([1])]));
    await store.writeMany(project.id, [{ path: 'b.typ', text: 'b' }]);
    await store.createFolder(project.id, 'figures');
    await store.renamePath(project.id, 'b.typ', 'c.typ');
    await store.trashPath(project.id, 'c.typ');
    const [trashed] = await store.listTrashedFiles(project.id);
    await store.restorePath(project.id, trashed.id);
    expect(heard).toEqual(Array(7).fill(project.id));
    await store.listFiles(project.id);
    stop();
    await store.writeText(project.id, 'main.typ', 'C');
    expect(heard).toHaveLength(7);
  });

  it('a store without events (the sync engine\'s own writes) tells no one', async () => {
    const store = withFileEvents(createIdbStore(await openMudrakDb(`mudrak-file-events-${Math.random()}`)));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'A' }] });
    const heard: string[] = [];
    const stop = onFilesChanged(id => heard.push(id));
    const quiet = withoutFileEvents(store);
    await quiet.writeText(project.id, 'main.typ', 'B');
    await quiet.writeMany(project.id, [{ path: 'b.typ', text: 'b' }]);
    await quiet.renamePath(project.id, 'b.typ', 'c.typ');
    await quiet.trashPath(project.id, 'c.typ');
    expect(heard).toEqual([]);
    await store.writeText(project.id, 'main.typ', 'C');
    expect(heard).toEqual([project.id]);
    stop();
  });

  it("a save that overlaps the engine's write is still heard", async () => {
    const store = withFileEvents(createIdbStore(await openMudrakDb(`mudrak-file-events-${Math.random()}`)));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'A' }, { path: 'b.typ', text: 'b' }] });
    const heard: string[] = [];
    const stop = onFilesChanged(id => heard.push(id));
    const quiet = withoutFileEvents(store);
    await Promise.all([store.writeText(project.id, 'main.typ', 'typed'), quiet.writeText(project.id, 'b.typ', 'from Drive')]);
    expect(heard).toEqual([project.id]);
    stop();
  });
});
