import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SYNC } from '../../src/core/constants';
import { createDriveClient, DriveAuthError, DriveHttpError } from '../../src/sync/drive-client';
import { DRIVE_API, FOLDER_MIME } from '../../src/sync/drive-http';
import { createFakeDrive, type FakeDrive } from './fake-drive';

const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (algo: string, bytes: Uint8Array) => createHash(algo).update(bytes).digest('hex');

function connect(fake: FakeDrive, token = { value: 'token-1' }) {
  return createDriveClient({ fetch: fake.fetch, getToken: () => token.value, sleep: async () => undefined, random: () => 0 });
}

async function projectFolder(fake: FakeDrive) {
  return connect(fake).createFolder('Paper', null, { tsRole: 'project', tsProject: 'p1' });
}

describe('fake Drive', () => {
  it('gives created files appProperties, revision r1 and checksums; an update moves to r2', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const bytes = utf8('= Hello');
    const created = await drive.createFile({ name: 'main.typ', parentId: folder.id, appProperties: { tsRole: 'file', tsFile: 'f1' }, bytes });
    expect(created).toMatchObject({ name: 'main.typ', parents: [folder.id], appProperties: { tsRole: 'file', tsFile: 'f1' }, headRevisionId: 'r1', size: String(bytes.length) });
    expect(created.sha256Checksum).toBe(hex('sha256', bytes));
    expect(created.sha256Checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(created.md5Checksum).toBe(hex('md5', bytes));
    const updated = await drive.updateContent(created.id, utf8('= Changed'));
    expect(updated.headRevisionId).toBe('r2');
    expect(updated.sha256Checksum).toBe(hex('sha256', utf8('= Changed')));
    expect(updated.modifiedTime! > created.modifiedTime!).toBe(true);
    expect(fake.content(created.id)).toEqual(utf8('= Changed'));
  });

  it('findByAppProperty matches only that key and value, outside the bin', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const make = (tsFile: string) => drive.createFile({ name: `${tsFile}.typ`, parentId: folder.id, appProperties: { tsRole: 'file', tsFile }, bytes: utf8(tsFile) });
    const a = await make('a');
    await make('b');
    const trashed = await make('a');
    await drive.updateMeta(trashed.id, { trashed: true });
    expect((await drive.findByAppProperty('tsFile', 'a')).map(f => f.id)).toEqual([a.id]);
    expect(await drive.findByAppProperty('tsProject', 'a')).toEqual([]);
    expect((await drive.findByAppProperty('tsRole', 'project')).map(f => f.mimeType)).toEqual([FOLDER_MIME]);
    expect((await drive.listChildren(folder.id)).map(f => f.name).sort()).toEqual(['a.typ', 'b.typ']);
  });

  it('pageSize: 2 makes a listing of 5 files take 3 pages', async () => {
    const fake = createFakeDrive({ pageSize: 2 });
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    for (let i = 0; i < 5; i++) await drive.createFile({ name: `${i}.typ`, parentId: folder.id, appProperties: { tsRole: 'file' }, bytes: utf8(String(i)) });
    const before = fake.requests().length;
    expect(await drive.findByAppProperty('tsRole', 'file')).toHaveLength(5);
    expect(fake.requests().slice(before).map(r => r.method)).toEqual(['GET', 'GET', 'GET']);
  });

  it('multipart and resumable uploads both store the right bytes', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const small = new Uint8Array([0, 255, 13, 10, 45, 45, 1]);
    const big = new Uint8Array(SYNC.resumableThresholdBytes + 3).map((_, i) => i % 251);
    const a = await drive.createFile({ name: 'a.bin', parentId: folder.id, appProperties: {}, bytes: small });
    const b = await drive.createFile({ name: 'b.bin', parentId: folder.id, appProperties: {}, bytes: big });
    expect(fake.content(a.id)).toEqual(small);
    expect(fake.content(b.id)).toEqual(big);
    expect(await drive.download(b.id)).toEqual(big);
    expect(fake.requests().some(r => r.url.includes('uploadType=resumable'))).toBe(true);
    await drive.updateContent(a.id, big);
    expect(fake.content(a.id)).toEqual(big);
    expect(fake.files().find(f => f.id === a.id)?.headRevisionId).toBe('r2');
  });

  it('failNext(503, { afterApply: true }) stores the file, then answers 503', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    fake.failNext(503, { afterApply: true });
    const err: unknown = await drive.createFile({ name: 'x.typ', parentId: folder.id, appProperties: { tsFile: 'x' }, bytes: utf8('x') }).catch(e => e);
    expect(err).toBeInstanceOf(DriveHttpError);
    expect((err as DriveHttpError).status).toBe(503);
    expect(await drive.findByAppProperty('tsFile', 'x')).toHaveLength(1);
  });

  it('failNext fails the given number of requests with the given reason, and changes nothing without afterApply', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    fake.failNext(403, { times: 2, reason: 'rateLimitExceeded' });
    await drive.createFile({ name: 'x.typ', parentId: folder.id, appProperties: { tsFile: 'x' }, bytes: utf8('x') });
    expect(fake.requests().filter(r => r.method === 'POST')).toHaveLength(4);
    expect(await drive.findByAppProperty('tsFile', 'x')).toHaveLength(1);
  });

  it('after expireToken(), the old token gets 401 and a new one works', async () => {
    const fake = createFakeDrive();
    const token = { value: 'token-1' };
    const drive = connect(fake, token);
    await drive.about();
    fake.expireToken();
    await expect(drive.about()).rejects.toBeInstanceOf(DriveAuthError);
    token.value = 'token-2';
    expect(await drive.about()).toEqual({ displayName: expect.any(String), emailAddress: expect.any(String) });
  });

  it('omitSha256: true leaves sha256Checksum out', async () => {
    const fake = createFakeDrive({ omitSha256: true });
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const created = await drive.createFile({ name: 'a.typ', parentId: folder.id, appProperties: {}, bytes: utf8('a') });
    expect(created.sha256Checksum).toBeUndefined();
    expect(created.md5Checksum).toBe(hex('md5', utf8('a')));
  });
});

describe('fake Drive, like Drive', () => {
  it('editRemote and trashRemote act as another device', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const f = await drive.createFile({ name: 'a.typ', parentId: folder.id, appProperties: { tsFile: 'a' }, bytes: utf8('a') });
    fake.editRemote(f.id, utf8('b'));
    expect((await drive.findByAppProperty('tsFile', 'a'))[0]).toMatchObject({ headRevisionId: 'r2', sha256Checksum: hex('sha256', utf8('b')) });
    fake.trashRemote(f.id);
    expect(await drive.findByAppProperty('tsFile', 'a')).toEqual([]);
    expect(fake.files().find(x => x.id === f.id)?.trashed).toBe(true);
  });

  it('files inside a trashed folder count as trashed', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const sub = await drive.createFolder('chapters', folder.id, { tsRole: 'folder' });
    await drive.createFile({ name: 'a.typ', parentId: sub.id, appProperties: { tsFile: 'a' }, bytes: utf8('a') });
    await drive.updateMeta(folder.id, { trashed: true });
    expect(await drive.findByAppProperty('tsFile', 'a')).toEqual([]);
  });

  it('moves and renames with updateMeta', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    const folder = await projectFolder(fake);
    const sub = await drive.createFolder('chapters', folder.id, {});
    const f = await drive.createFile({ name: 'a.typ', parentId: folder.id, appProperties: {}, bytes: utf8('a') });
    const moved = await drive.updateMeta(f.id, { name: 'b.typ', addParents: sub.id, removeParents: folder.id });
    expect([moved.name, moved.parents, moved.headRevisionId]).toEqual(['b.typ', [sub.id], 'r1']);
  });

  it('answers only the fields asked for', async () => {
    const fake = createFakeDrive();
    const res = await fake.fetch(`${DRIVE_API}/drive/v3/files?q=${encodeURIComponent("trashed=false")}&fields=files(id)`, { headers: { Authorization: 'Bearer t' } });
    expect(res.status).toBe(200);
    await connect(fake).createFolder('A', null, {});
    const listed = await (await fake.fetch(`${DRIVE_API}/drive/v3/files?q=trashed%3Dfalse&fields=files(id)`, { headers: { Authorization: 'Bearer t' } })).json() as { files: object[] };
    expect(Object.keys(listed.files[0])).toEqual(['id']);
  });

  it('refuses an appProperty over 124 bytes, a request without a token, and a query it does not know', async () => {
    const fake = createFakeDrive();
    const drive = connect(fake);
    await expect(drive.createFolder('A', null, { tsPath: 'x'.repeat(119) })).rejects.toMatchObject({ status: 400 });
    expect((await fake.fetch(`${DRIVE_API}/drive/v3/about?fields=user`)).status).toBe(401);
    const odd = await fake.fetch(`${DRIVE_API}/drive/v3/files?q=${encodeURIComponent("name contains 'a'")}`, { headers: { Authorization: 'Bearer t' } });
    expect(odd.status).toBe(400);
  });
});
