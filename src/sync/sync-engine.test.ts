import { describe, expect, it } from 'vitest';
import { isWrite, remote, remoteText, setup, utf8, writes } from '../../tests/support/sync-fixture';
import { DriveAuthError } from './drive-client';

describe('sync engine: one pass per decide row', () => {
  it('create-remote: a first pass uploads every file with its ids', async () => {
    const { fake, project, idOf, sync, safeCopies, store } = await setup();
    const result = await sync();
    expect(result.createdRemote).toBe(2);
    const main = remote(fake, project.id).get('main.typ');
    expect(main?.appProperties).toEqual({ tsRole: 'file', tsProject: project.id, tsFile: await idOf('main.typ') });
    expect(remoteText(fake, project.id, 'notes.typ')).toBe('Notes');
    expect(safeCopies).toEqual([project.id]);
    expect((await store.getProject(project.id))?.sync).toMatchObject({ lastSyncAt: 5000, driveFolderId: expect.any(String) });
  });

  it('none: a second pass with no changes writes nothing', async () => {
    const { fake, sync } = await setup();
    await sync();
    const before = writes(fake);
    const result = await sync();
    expect([result.pushed, result.pulled, result.createdRemote, result.createdLocal, result.conflicts]).toEqual([0, 0, 0, 0, []]);
    expect(writes(fake) - before).toBe(1);   // the manifest only
  });

  it('push: a local edit goes to Drive', async () => {
    const { fake, store, project, sync } = await setup();
    await sync();
    await store.writeText(project.id, 'main.typ', '= Changed here');
    expect((await sync()).pushed).toBe(1);
    expect(remoteText(fake, project.id, 'main.typ')).toBe('= Changed here');
  });

  it('pull: a Drive edit comes here, and the local version goes to history first', async () => {
    const { fake, store, project, sync, history, idOf } = await setup();
    await sync();
    fake.editRemote(remote(fake, project.id).get('main.typ')!.id, utf8('= Changed on Drive'));
    expect((await sync()).pulled).toBe(1);
    expect((await store.readFile(project.id, 'main.typ'))?.text).toBe('= Changed on Drive');
    expect(history).toEqual([expect.objectContaining({ projectId: project.id, fileId: await idOf('main.typ'), path: 'main.typ', reason: 'before-sync-overwrite', text: '= Hello' })]);
  });

  it('adopt: the same edit on both sides needs no transfer', async () => {
    const { fake, store, project, sync } = await setup();
    await sync();
    await store.writeText(project.id, 'main.typ', '= Same');
    fake.editRemote(remote(fake, project.id).get('main.typ')!.id, utf8('= Same'));
    const result = await sync();
    expect([result.pushed, result.pulled, result.conflicts]).toEqual([0, 0, []]);
    const before = writes(fake);
    await sync();
    expect(writes(fake) - before).toBe(1);
  });

  it('compare-content: without Drive checksums the content is downloaded and compared', async () => {
    const { fake, store, project, sync } = await setup({ omitSha256: true });
    await sync();
    await store.writeText(project.id, 'main.typ', '= Same');
    fake.editRemote(remote(fake, project.id).get('main.typ')!.id, utf8('= Same'));
    await store.writeText(project.id, 'notes.typ', 'Mine');
    fake.editRemote(remote(fake, project.id).get('notes.typ')!.id, utf8('Theirs'));
    const result = await sync();
    expect([result.pushed, result.pulled]).toEqual([0, 0]);
    expect(result.conflicts).toEqual([{ fileId: expect.any(String), path: 'notes.typ', kind: 'content' }]);
  });

  it('create-local: a file made on another device arrives with its tsFile as its id', async () => {
    const { drive, store, project, sync } = await setup();
    await sync();
    const folderId = (await store.getProject(project.id))!.sync.driveFolderId!;
    const chapters = await drive.createFolder('chapters', folderId, { tsRole: 'folder', tsProject: project.id });
    await drive.createFile({ name: 'one.typ', parentId: chapters.id, appProperties: { tsRole: 'file', tsProject: project.id, tsFile: 'remote-1' }, bytes: utf8('= One') });
    await drive.createFile({ name: 'logo.png', parentId: folderId, appProperties: { tsRole: 'file', tsProject: project.id, tsFile: 'remote-2' }, bytes: new Uint8Array([137, 80, 78, 71, 0, 1]) });
    expect((await sync()).createdLocal).toBe(2);
    const one = await store.readFile(project.id, 'chapters/one.typ');
    expect([one?.id, one?.text]).toEqual(['remote-1', '= One']);
    const logo = await store.readFile(project.id, 'logo.png');
    expect([logo?.id, logo?.kind]).toEqual(['remote-2', 'binary']);
  });

  it('trash-remote: a file deleted here goes to the Drive bin', async () => {
    const { fake, store, project, sync, records, idOf } = await setup();
    await sync();
    const id = await idOf('notes.typ');
    await store.trashPath(project.id, 'notes.typ');
    expect((await sync()).trashedRemote).toBe(1);
    expect(remote(fake, project.id).has('notes.typ')).toBe(false);
    expect(await records.get(id)).toBeUndefined();
  });

  it('trash-local: a file deleted on Drive goes to the Trash here', async () => {
    const { fake, store, project, sync } = await setup();
    await sync();
    fake.trashRemote(remote(fake, project.id).get('notes.typ')!.id);
    expect((await sync()).trashedLocal).toBe(1);
    expect(await store.readFile(project.id, 'notes.typ')).toBeUndefined();
    expect((await store.listTrashedFiles(project.id)).map(f => f.path)).toEqual(['notes.typ']);
  });

  it('drop-record: deleted on both sides, only the record goes', async () => {
    const { fake, store, project, sync, records, idOf } = await setup();
    await sync();
    const id = await idOf('notes.typ');
    fake.trashRemote(remote(fake, project.id).get('notes.typ')!.id);
    await store.trashPath(project.id, 'notes.typ');
    const result = await sync();
    expect([result.trashedLocal, result.trashedRemote]).toEqual([0, 0]);
    expect(await records.get(id)).toBeUndefined();
  });

  it('the three conflicts change nothing on either side and are listed', async () => {
    const { fake, store, project, sync, idOf } = await setup({ files: { 'main.typ': 'A', 'b.typ': 'B', 'c.typ': 'C' } });
    await sync();
    const ids = { main: await idOf('main.typ'), b: await idOf('b.typ'), c: await idOf('c.typ') };
    const on = remote(fake, project.id);
    await store.writeText(project.id, 'main.typ', 'A here');
    fake.editRemote(on.get('main.typ')!.id, utf8('A there'));
    await store.trashPath(project.id, 'b.typ');
    fake.editRemote(on.get('b.typ')!.id, utf8('B there'));
    await store.writeText(project.id, 'c.typ', 'C here');
    fake.trashRemote(on.get('c.typ')!.id);
    const result = await sync();
    expect(result.conflicts.sort((x, y) => x.path.localeCompare(y.path))).toEqual([
      { fileId: ids.b, path: 'b.typ', kind: 'deleted-here' },
      { fileId: ids.c, path: 'c.typ', kind: 'deleted-other' },
      { fileId: ids.main, path: 'main.typ', kind: 'content' },
    ]);
    expect((await store.readFile(project.id, 'main.typ'))?.text).toBe('A here');
    expect((await store.readFile(project.id, 'c.typ'))?.text).toBe('C here');
    expect(remoteText(fake, project.id, 'main.typ')).toBe('A there');
    expect(remoteText(fake, project.id, 'b.typ')).toBe('B there');
    expect(fake.files().find(f => f.id === on.get('c.typ')!.id)?.trashed).toBe(true);
  });
});

describe('sync engine: paths, failures and order', () => {
  it('renames follow tsFile', async () => {
    const { fake, drive, store, project, sync } = await setup({ files: { 'main.typ': 'M', 'a.typ': 'A', 'b.typ': 'B' } });
    await sync();
    await store.renamePath(project.id, 'a.typ', 'docs/a2.typ');
    await drive.updateMeta(remote(fake, project.id).get('b.typ')!.id, { name: 'b2.typ' });
    await store.renamePath(project.id, 'main.typ', 'here.typ');
    await drive.updateMeta(remote(fake, project.id).get('main.typ')!.id, { name: 'there.typ' });
    const result = await sync();
    expect(result.bothRenamed).toEqual(['here.typ']);
    expect((await store.listFiles(project.id)).map(f => f.path).sort()).toEqual(['b2.typ', 'docs/a2.typ', 'here.typ']);
    expect([...remote(fake, project.id).keys()].filter(p => p.endsWith('.typ') && !p.startsWith('.')).sort()).toEqual(['b2.typ', 'docs/a2.typ', 'here.typ']);
    expect(result.moved).toBe(3);
  });

  it('a rename with an edit keeps the new name and the edit, on either side', async () => {
    const { fake, drive, store, project, sync } = await setup({ files: { 'main.typ': 'M', 'a.typ': 'A', 'b.typ': 'B' } });
    await sync();
    await store.renamePath(project.id, 'a.typ', 'a2.typ');
    await store.writeText(project.id, 'a2.typ', 'A edited here');
    const b = remote(fake, project.id).get('b.typ')!;
    await drive.updateMeta(b.id, { name: 'b2.typ' });
    fake.editRemote(b.id, utf8('B edited there'));
    const result = await sync();
    expect([result.pushed, result.pulled, result.moved]).toEqual([1, 1, 2]);
    expect((await store.listFiles(project.id)).map(f => [f.path, f.text]).sort()).toEqual([['a2.typ', 'A edited here'], ['b2.typ', 'B edited there'], ['main.typ', 'M']]);
    expect(remoteText(fake, project.id, 'a2.typ')).toBe('A edited here');
    expect(remote(fake, project.id).has('b2.typ')).toBe(true);
    const again = await sync();
    expect([again.moved, again.pushed, again.pulled]).toEqual([0, 0, 0]);
  });

  it('lost create response makes no duplicate', async () => {
    const { fake, project, sync, hooks, idOf } = await setup();
    let armed = true;
    hooks.push((method, url, body) => {
      if (armed && method === 'POST' && url.includes('/upload/') && body.includes('notes.typ')) {
        armed = false;
        fake.failNext(503, { afterApply: true });
      }
    });
    await sync();
    const notesId = await idOf('notes.typ');
    expect(fake.files().filter(f => f.appProperties?.tsFile === notesId)).toHaveLength(1);
    expect(remoteText(fake, project.id, 'notes.typ')).toBe('Notes');
  });

  it('token expiry mid-sync recovers without duplicates', async () => {
    const { fake, token, project, sync, hooks, store } = await setup({ files: { 'main.typ': 'M', 'a.typ': 'A', 'b.typ': 'B', 'c.typ': 'C' } });
    let uploads = 0;
    hooks.push((method, url) => {
      if (method === 'POST' && url.includes('/upload/') && (uploads += 1) === 3) fake.expireToken();
    });
    await expect(sync()).rejects.toBeInstanceOf(DriveAuthError);
    token.value = 'token-2';
    await sync();
    const ids = (await store.listFiles(project.id)).map(f => f.id).sort();
    const remoteIds = fake.files().filter(f => !f.trashed && f.appProperties?.tsFile).map(f => f.appProperties!.tsFile).sort();
    expect(remoteIds).toEqual(ids);
  });

  it('manifest is written last, and a pass that fails part-way writes none', async () => {
    const ok = await setup();
    const log: { method: string; manifest: boolean }[] = [];
    ok.hooks.push((method, _url, body) => { if (isWrite(method)) log.push({ method, manifest: body.includes('.typst-manifest.json') }); });
    await ok.sync();
    expect(log.at(-1)?.manifest).toBe(true);
    expect(log.filter(l => l.manifest)).toHaveLength(1);

    const failing = await setup();
    failing.hooks.push((method, url, body) => {
      if (method === 'POST' && url.includes('/upload/') && body.includes('notes.typ')) failing.fake.failNext(400, { reason: 'badRequest' });
    });
    await expect(failing.sync()).rejects.toThrow();
    expect(failing.fake.files().some(f => f.name === '.typst-manifest.json')).toBe(false);
  });

  it('empty local folders exist in Drive; a Drive folder with nothing left here is trashed', async () => {
    const { fake, store, project, sync } = await setup({ files: { 'main.typ': 'M', 'old/a.typ': 'A' }, folders: ['figures', 'old'] });
    await sync();
    const folders = () => fake.files().filter(f => f.appProperties?.tsRole === 'folder' && !f.trashed).map(f => f.name).sort();
    expect(folders()).toEqual(['figures', 'old']);
    await store.trashPath(project.id, 'old');
    await sync();
    expect(folders()).toEqual(['figures']);
  });

  it('a Drive folder holding an unresolved conflict stays', async () => {
    const { fake, store, project, sync } = await setup({ files: { 'main.typ': 'M', 'old/a.typ': 'A' }, folders: ['old'] });
    await sync();
    await store.trashPath(project.id, 'old');
    fake.editRemote(remote(fake, project.id).get('old/a.typ')!.id, utf8('A changed on Drive'));
    const result = await sync();
    expect(result.conflicts.map(c => [c.path, c.kind])).toEqual([['old/a.typ', 'deleted-here']]);
    expect(remote(fake, project.id).has('old/a.typ')).toBe(true);
    expect(remoteText(fake, project.id, 'old/a.typ')).toBe('A changed on Drive');
  });
});
