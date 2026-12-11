import { describe, expect, it } from 'vitest';
import { SYNC } from '../core/constants';
import { createDriveClient, DriveAuthError, DriveHttpError, type DriveFile } from './drive-client';
import { appPropertyQuery, backoffDelay, childrenQuery, DRIVE_API, DRIVE_FILE_FIELDS, FOLDER_MIME } from './drive-http';

const TOKEN = 'tok-secret-123';
const random = () => 0.5;

interface Sent { method: string; url: URL; headers: Headers; body: BodyInit | null | undefined }
interface Reply { status: number; body?: unknown; headers?: Record<string, string> }

// A Drive that answers from a queue and records what it was sent; an empty queue answers 200 {}.
function setup(replies: Reply[], token: string | null = TOKEN) {
  const sent: Sent[] = [];
  const delays: number[] = [];
  const fetchStub = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    sent.push({ method: init.method ?? 'GET', url: new URL(String(input)), headers: new Headers(init.headers), body: init.body });
    const r = replies.shift() ?? { status: 200, body: {} };
    const body = r.body instanceof Uint8Array ? (r.body as Uint8Array<ArrayBuffer>) : JSON.stringify(r.body ?? {});
    return new Response(body, { status: r.status, headers: r.headers });
  }) as typeof fetch;
  const drive = createDriveClient({ fetch: fetchStub, getToken: () => token, sleep: async ms => { delays.push(ms); }, random });
  return { drive, sent, delays };
}

const file = (id: string): DriveFile => ({ id, name: `${id}.typ`, mimeType: 'text/plain' });
const ok = (body: unknown): Reply => ({ status: 200, body });
const fail = (status: number, reason?: string, message = 'Failed'): Reply =>
  ({ status, body: { error: { code: status, message, errors: reason ? [{ reason, message }] : [] } } });
const bytes = (n: number) => new Uint8Array(n).map((_, i) => 48 + (i % 10));
const meta = { name: 'a.typ', parentId: 'folder-1', appProperties: { tsFile: 'f-1' } };

// The metadata and the bytes of a multipart request, read back from its body. The body is bytes, not a
// Blob: WebKit doesn't hand a Blob body to Playwright's request routing, so the fake Drive couldn't read it.
async function multipart(s: Sent) {
  const boundary = /^multipart\/related; boundary=(.+)$/.exec(s.headers.get('Content-Type') ?? '')?.[1];
  expect(boundary).toBeTruthy();
  expect(s.body).toBeInstanceOf(Uint8Array);
  const [, first, second] = new TextDecoder().decode(s.body as Uint8Array).split(`--${boundary}`);
  return { meta: JSON.parse(first.split('\r\n\r\n')[1]) as unknown, media: second.split('\r\n\r\n')[1].replace(/\r\n$/, '') };
}

describe('Drive client: requests', () => {
  it('sends the token with every request, to the Drive API only', async () => {
    const { drive, sent } = setup([ok({ files: [] }), ok({ files: [] }), ok({}), ok(file('f1')), ok({ user: {} }), ok(file('d1'))]);
    await drive.findByAppProperty('tsRole', 'root');
    await drive.listChildren('folder-1');
    await drive.download('f1');
    await drive.updateMeta('f1', { name: 'b.typ' });
    await drive.about();
    await drive.createFolder('Mudrak', null, { tsRole: 'root' });
    expect(sent).toHaveLength(6);
    for (const s of sent) {
      expect(s.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
      expect(s.url.href.startsWith(`${DRIVE_API}/`)).toBe(true);
    }
  });

  it('calls fetch unbound, as browsers require', async () => {
    const browserFetch = function (this: unknown) {
      if (this !== undefined) throw new TypeError('Illegal invocation');
      return Promise.resolve(new Response('{}'));
    } as typeof fetch;
    const drive = createDriveClient({ fetch: browserFetch, getToken: () => TOKEN });
    expect(await drive.about()).toBeNull();
  });

  it('throws DriveAuthError with no token, before any request', async () => {
    const { drive, sent } = setup([], null);
    await expect(drive.findByAppProperty('tsRole', 'root')).rejects.toBeInstanceOf(DriveAuthError);
    await expect(drive.download('f1')).rejects.toBeInstanceOf(DriveAuthError);
    await expect(drive.createFile({ ...meta, bytes: bytes(10) })).rejects.toBeInstanceOf(DriveAuthError);
    expect(sent).toHaveLength(0);
  });

  it('findByAppProperty asks for minimal fields and follows the pages', async () => {
    const { drive, sent } = setup([ok({ files: [file('a')], nextPageToken: 'p2' }), ok({ files: [file('b')] })]);
    expect((await drive.findByAppProperty('tsProject', 'p-1')).map(f => f.id)).toEqual(['a', 'b']);
    expect(sent).toHaveLength(2);
    for (const s of sent) {
      expect([s.method, s.url.pathname]).toEqual(['GET', '/drive/v3/files']);
      expect(s.url.searchParams.get('q')).toBe(appPropertyQuery('tsProject', 'p-1'));
      expect(s.url.searchParams.get('fields')).toBe(`nextPageToken,files(${DRIVE_FILE_FIELDS})`);
      expect(s.url.searchParams.get('pageSize')).toBe('1000');
    }
    expect(sent[0].url.searchParams.has('pageToken')).toBe(false);
    expect(sent[1].url.searchParams.get('pageToken')).toBe('p2');
  });

  it("listChildren lists a folder's files", async () => {
    const { drive, sent } = setup([ok({ files: [file('a')] })]);
    expect(await drive.listChildren('folder-1')).toEqual([file('a')]);
    expect(sent[0].url.searchParams.get('q')).toBe(childrenQuery('folder-1'));
  });

  it('createFolder posts the folder metadata', async () => {
    const { drive, sent } = setup([ok(file('dir'))]);
    expect(await drive.createFolder('Projects', 'root-1', { tsRole: 'projects' })).toEqual(file('dir'));
    expect([sent[0].method, sent[0].url.pathname, sent[0].url.searchParams.get('fields')]).toEqual(['POST', '/drive/v3/files', DRIVE_FILE_FIELDS]);
    expect(JSON.parse(String(sent[0].body))).toEqual({ name: 'Projects', mimeType: FOLDER_MIME, parents: ['root-1'], appProperties: { tsRole: 'projects' } });
  });

  it('createFile of 10 bytes is one multipart upload', async () => {
    const { drive, sent } = setup([ok(file('f1'))]);
    expect(await drive.createFile({ ...meta, bytes: bytes(10), mimeType: 'image/png' })).toEqual(file('f1'));
    expect(sent).toHaveLength(1);
    expect([sent[0].method, sent[0].url.pathname]).toEqual(['POST', '/upload/drive/v3/files']);
    expect(sent[0].url.searchParams.get('uploadType')).toBe('multipart');
    expect(sent[0].url.searchParams.get('fields')).toBe(DRIVE_FILE_FIELDS);
    expect(await multipart(sent[0])).toEqual({
      meta: { name: 'a.typ', parents: ['folder-1'], appProperties: { tsFile: 'f-1' }, mimeType: 'image/png' },
      media: '0123456789',
    });
  });

  it('createFile over the threshold starts a resumable upload, then PUTs the bytes to its Location', async () => {
    const location = `${DRIVE_API}/upload/drive/v3/files?uploadType=resumable&upload_id=u1`;
    const { drive, sent } = setup([{ status: 200, headers: { Location: location } }, ok(file('big'))]);
    const big = bytes(SYNC.resumableThresholdBytes + 1);
    expect(await drive.createFile({ ...meta, bytes: big })).toEqual(file('big'));
    expect(sent).toHaveLength(2);
    expect([sent[0].method, sent[0].url.pathname, sent[0].url.searchParams.get('uploadType')]).toEqual(['POST', '/upload/drive/v3/files', 'resumable']);
    expect(sent[0].url.searchParams.get('fields')).toBe(DRIVE_FILE_FIELDS);
    expect(JSON.parse(String(sent[0].body))).toEqual({ name: 'a.typ', parents: ['folder-1'], appProperties: { tsFile: 'f-1' } });
    expect(sent[0].headers.get('X-Upload-Content-Length')).toBe(String(big.byteLength));
    expect([sent[1].method, sent[1].url.href]).toEqual(['PUT', location]);
    expect((sent[1].body as Uint8Array).byteLength).toBe(big.byteLength);
  });

  it('refuses a resumable upload address that is not the Drive API, before sending it anything', async () => {
    for (const headers of [{ Location: 'https://elsewhere.example/upload?u=1' }, {}] as Record<string, string>[]) {
      const { drive, sent } = setup([{ status: 200, headers }]);
      await expect(drive.createFile({ ...meta, bytes: bytes(SYNC.resumableThresholdBytes + 1) })).rejects.toThrow();
      expect(sent).toHaveLength(1);
    }
  });

  it('updateContent PATCHes the bytes, multipart when small and resumable when large', async () => {
    const location = `${DRIVE_API}/upload/drive/v3/files/f1?uploadType=resumable&upload_id=u2`;
    const { drive, sent } = setup([ok(file('f1')), { status: 200, headers: { Location: location } }, ok(file('f1'))]);
    expect(await drive.updateContent('f1', bytes(3))).toEqual(file('f1'));
    expect([sent[0].method, sent[0].url.pathname, sent[0].url.searchParams.get('uploadType')]).toEqual(['PATCH', '/upload/drive/v3/files/f1', 'multipart']);
    expect(await multipart(sent[0])).toEqual({ meta: {}, media: '012' });
    await drive.updateContent('f1', bytes(SYNC.resumableThresholdBytes + 1));
    expect([sent[1].method, sent[1].url.pathname, sent[1].url.searchParams.get('uploadType')]).toEqual(['PATCH', '/upload/drive/v3/files/f1', 'resumable']);
    expect([sent[2].method, sent[2].url.href]).toEqual(['PUT', location]);
  });

  it('updateMeta(id, { trashed: true }) PATCHes the file with {"trashed":true}', async () => {
    const { drive, sent } = setup([ok(file('f1'))]);
    await drive.updateMeta('f1', { trashed: true });
    expect([sent[0].method, sent[0].url.pathname]).toEqual(['PATCH', '/drive/v3/files/f1']);
    expect(sent[0].body).toBe('{"trashed":true}');
    expect(sent[0].headers.get('Content-Type')).toBe('application/json; charset=UTF-8');
  });

  it('updateMeta moves with addParents and removeParents, and renames in the body', async () => {
    const { drive, sent } = setup([ok(file('f1'))]);
    await drive.updateMeta('f1', { name: 'b.typ', addParents: 'p2', removeParents: 'p1' });
    expect(sent[0].url.searchParams.get('addParents')).toBe('p2');
    expect(sent[0].url.searchParams.get('removeParents')).toBe('p1');
    expect(sent[0].body).toBe('{"name":"b.typ"}');
  });

  it('download reads the bytes with alt=media', async () => {
    const { drive, sent } = setup([{ status: 200, body: new Uint8Array([1, 2, 3]) }]);
    expect([...(await drive.download('f1'))]).toEqual([1, 2, 3]);
    expect([sent[0].url.pathname, sent[0].url.searchParams.get('alt')]).toEqual(['/drive/v3/files/f1', 'media']);
  });

  it('about gives the name and address, or null without a user', async () => {
    const { drive, sent } = setup([ok({ user: { displayName: 'Ada', emailAddress: 'ada@example.com', photoLink: 'x' } }), ok({})]);
    expect(await drive.about()).toEqual({ displayName: 'Ada', emailAddress: 'ada@example.com' });
    expect([sent[0].url.pathname, sent[0].url.searchParams.get('fields')]).toEqual(['/drive/v3/about', 'user(displayName,emailAddress)']);
    expect(await drive.about()).toBeNull();
  });
});

describe('Drive client: retries and errors', () => {
  it('a 503 then a 200 on download retries once after backoffDelay(0, random)', async () => {
    const { drive, sent, delays } = setup([fail(503), { status: 200, body: new Uint8Array([7]) }]);
    expect([...(await drive.download('f1'))]).toEqual([7]);
    expect(sent).toHaveLength(2);
    expect(delays).toEqual([backoffDelay(0, random)]);
  });

  it('six 503s throw DriveHttpError 503 after 6 attempts', async () => {
    const { drive, sent, delays } = setup(Array.from({ length: 6 }, () => fail(503)));
    const err: unknown = await drive.download('f1').catch(e => e);
    expect(err).toBeInstanceOf(DriveHttpError);
    expect((err as DriveHttpError).status).toBe(503);
    expect(sent).toHaveLength(SYNC.retryAttempts);
    expect(delays).toEqual([0, 1, 2, 3, 4].map(a => backoffDelay(a, random)));
  });

  it('a large update whose PUT fails starts a new upload session', async () => {
    const session = (n: number): Reply => ({ status: 200, headers: { Location: `${DRIVE_API}/upload/drive/v3/files/f1?uploadType=resumable&upload_id=s${n}` } });
    const { drive, sent, delays } = setup([session(1), fail(503), session(2), ok(file('f1'))]);
    expect(await drive.updateContent('f1', bytes(SYNC.resumableThresholdBytes + 1))).toEqual(file('f1'));
    expect(sent.map(s => [s.method, s.url.searchParams.get('upload_id')])).toEqual([['PATCH', null], ['PUT', 's1'], ['PATCH', null], ['PUT', 's2']]);
    expect(delays).toEqual([backoffDelay(0, random)]);
  });

  it('a 401 throws DriveAuthError at once, with no retry', async () => {
    const { drive, sent, delays } = setup([fail(401, 'authError')]);
    await expect(drive.findByAppProperty('tsRole', 'root')).rejects.toBeInstanceOf(DriveAuthError);
    expect(sent).toHaveLength(1);
    expect(delays).toEqual([]);
  });

  it('a 403 that is not a rate limit fails at once, with its reason', async () => {
    const { drive, sent } = setup([fail(403, 'insufficientPermissions')]);
    const err = (await drive.download('f1').catch(e => e)) as DriveHttpError;
    expect([err.status, err.reason, sent.length]).toEqual([403, 'insufficientPermissions', 1]);
  });

  it('createFile and createFolder retry only on 429 and rate-limit 403s, never on 5xx', async () => {
    const limited = setup([fail(429), fail(403, 'rateLimitExceeded'), ok(file('f1')), fail(403, 'userRateLimitExceeded'), ok(file('dir'))]);
    await limited.drive.createFile({ ...meta, bytes: bytes(10) });
    await limited.drive.createFolder('Projects', 'root-1', {});
    expect(limited.sent).toHaveLength(5);
    for (const status of [500, 502, 503, 504]) {
      const { drive, sent } = setup([fail(status), fail(status), ok(file('dir'))]);
      await expect(drive.createFile({ ...meta, bytes: bytes(10) })).rejects.toMatchObject({ status });
      await expect(drive.createFolder('Projects', 'root-1', {})).rejects.toMatchObject({ status });
      expect(sent).toHaveLength(2);
    }
    const location = `${DRIVE_API}/upload/drive/v3/files?uploadType=resumable&upload_id=u3`;
    const resumable = setup([{ status: 200, headers: { Location: location } }, fail(503), ok(file('big'))]);
    await expect(resumable.drive.createFile({ ...meta, bytes: bytes(SYNC.resumableThresholdBytes + 1) })).rejects.toMatchObject({ status: 503 });
    expect(resumable.sent).toHaveLength(2);
  });

  it('no error message contains the token', async () => {
    const leaky = `token ${TOKEN} was refused`;
    const replies = [fail(401, 'authError', leaky), fail(404, 'notFound', leaky), fail(403, 'forbidden', leaky), ...Array.from({ length: 6 }, () => fail(503, 'backendError', leaky))];
    const { drive } = setup(replies);
    const errors: unknown[] = [];
    for (let i = 0; i < 4; i++) errors.push(await drive.download('f1').catch(e => e));
    expect(errors.map(e => (e as Error).constructor.name)).toEqual(['DriveAuthError', 'DriveHttpError', 'DriveHttpError', 'DriveHttpError']);
    for (const err of errors) {
      expect(String(err)).not.toContain(TOKEN);
      expect(JSON.stringify(err)).not.toContain(TOKEN);
      expect((err as Error).stack ?? '').not.toContain(TOKEN);
    }
    expect((errors[1] as Error).message).toContain('404');
  });
});
