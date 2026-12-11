import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import type { DriveFile } from '../../src/sync/drive-client';
import { DRIVE_API, FOLDER_MIME } from '../../src/sync/drive-http';

// An in-memory Google Drive for tests (spec §16, Fake Google): the calls of spec §11.3, answered the
// way Drive answers them where the sync engine depends on it. Revisions are per file and move only
// when the content changes; files in a trashed folder count as trashed; responses hold only the
// fields asked for; an appProperty over 124 bytes is refused. No test reaches Google.

export interface FakeRequest { method: string; url: string; headers: Record<string, string>; body: Uint8Array | null }
export interface FakeResponse { status: number; headers: Record<string, string>; body: Uint8Array | string }
export interface FakeDrive {
  handle(req: FakeRequest): Promise<FakeResponse>;
  fetch: typeof fetch;                               // wraps handle, for unit tests
  route(page: Page): Promise<void>;                  // page.route('https://www.googleapis.com/**', …)
  files(): DriveFile[];                              // including trashed
  content(id: string): Uint8Array;
  editRemote(id: string, bytes: Uint8Array): void;   // another device: new headRevisionId and checksums
  trashRemote(id: string): void;
  failNext(status: number, opts?: { times?: number; reason?: string; afterApply?: boolean }): void;   // afterApply: apply the change, then fail
  expireToken(): void;                               // 401 until a request uses a token issued after this call
  requests(): { method: string; url: string }[];
}

interface Entry { meta: DriveFile; bytes: Uint8Array | null; revision: number; trashed: boolean }   // bytes: null for folders
interface Session { fileId: string | null; meta: Record<string, unknown>; fields: string | null }
interface Failure { status: number; reason: string; afterApply: boolean }

class FakeError extends Error {
  constructor(readonly status: number, readonly reason: string) { super(reason); }
}

const MY_DRIVE = 'my-drive';
const BASE_TIME = Date.UTC(2026, 0, 1);
const USER = { displayName: 'Fake User', emailAddress: 'fake.user@example.com' };
const DEFAULT_FIELDS = 'id,name,mimeType';
const STR = "'((?:[^'\\\\]|\\\\.)*)'";
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');
const digest = (algo: string, bytes: Uint8Array) => createHash(algo).update(bytes).digest('hex');
const json = (status: number, body: unknown, headers: Record<string, string> = {}): FakeResponse =>
  ({ status, headers: { 'content-type': 'application/json; charset=UTF-8', ...headers }, body: JSON.stringify(body) });
const googleError = (status: number, reason: string) =>
  json(status, { error: { code: status, message: reason, errors: [{ domain: 'global', reason, message: reason }] } });

// Drive's partial responses: "a,b" for a file, "nextPageToken,files(a,b)" for a list.
function pick(file: DriveFile, fields: string | null): Record<string, unknown> {
  const all = file as unknown as Record<string, unknown>;
  const keys = (fields ?? DEFAULT_FIELDS).split(',').map(k => k.trim());
  return keys.includes('*') ? all : Object.fromEntries(keys.filter(k => all[k] !== undefined).map(k => [k, all[k]]));
}
const listFields = (fields: string | null) => /files\(([^)]*)\)/.exec(fields ?? '')?.[1] ?? (fields?.split(',').includes('files') ? '*' : null);

function checkAppProperties(meta: Record<string, unknown>) {
  const props = (meta.appProperties ?? {}) as Record<string, string | null>;
  for (const [key, value] of Object.entries(props)) {
    if (new TextEncoder().encode(key + (value ?? '')).length > 124) throw new FakeError(400, 'invalidAppProperty');
  }
}

// Byte offsets of a multipart/related body: the JSON metadata part, then the media part.
function parseMultipart(body: Uint8Array, contentType: string): { meta: Record<string, unknown>; bytes: Uint8Array } {
  const boundary = /boundary=("?)([^";]+)\1/.exec(contentType)?.[2];
  if (!boundary || !body) throw new FakeError(400, 'badMultipart');
  const text = Buffer.from(body).toString('latin1');
  const delim = `--${boundary}`;
  const parts: Uint8Array[] = [];
  for (let at = text.indexOf(delim); at !== -1 && !text.startsWith('--', at + delim.length);) {
    const end = text.indexOf(`\r\n${delim}`, at);
    if (end === -1) throw new FakeError(400, 'badMultipart');
    parts.push(body.slice(text.indexOf('\r\n\r\n', at) + 4, end));
    at = end + 2;
  }
  if (parts.length !== 2) throw new FakeError(400, 'badMultipart');
  return { meta: JSON.parse(new TextDecoder().decode(parts[0])) as Record<string, unknown>, bytes: parts[1] };
}

export function createFakeDrive(opts: { omitSha256?: boolean; pageSize?: number } = {}): FakeDrive {
  const files = new Map<string, Entry>();
  const sessions = new Map<string, Session>();
  const failures: Failure[] = [];
  const log: { method: string; url: string }[] = [];
  const seenTokens = new Set<string>();
  const expiredTokens = new Set<string>();
  let nextId = 0;
  let clock = 0;
  const tick = () => new Date(BASE_TIME + (clock += 1) * 1000).toISOString();

  const isTrashed = (e: Entry, depth = 0): boolean =>
    e.trashed || (depth < 64 && (e.meta.parents ?? []).some(p => { const parent = files.get(p); return parent !== undefined && isTrashed(parent, depth + 1); }));
  const view = (e: Entry): DriveFile => ({ ...e.meta, trashed: isTrashed(e) });
  const entry = (id: string) => {
    const e = files.get(id);
    if (!e) throw new FakeError(404, 'notFound');
    return e;
  };
  const checkParent = (id: string) => { if (id !== MY_DRIVE) entry(id); };

  function setContent(e: Entry, bytes: Uint8Array) {
    e.bytes = bytes.slice();
    e.revision += 1;
    Object.assign(e.meta, { size: String(bytes.length), headRevisionId: `r${e.revision}`, md5Checksum: digest('md5', bytes), modifiedTime: tick() });
    if (!opts.omitSha256) e.meta.sha256Checksum = digest('sha256', bytes);
  }

  function create(meta: Record<string, unknown>, bytes: Uint8Array | null): Entry {
    checkAppProperties(meta);
    const parents = Array.isArray(meta.parents) && meta.parents.length > 0 ? (meta.parents as string[]) : [MY_DRIVE];
    parents.forEach(checkParent);
    const mimeType = typeof meta.mimeType === 'string' ? meta.mimeType : 'application/octet-stream';
    const id = `file-${(nextId += 1)}`;
    const e: Entry = { meta: { id, name: String(meta.name ?? 'Untitled'), mimeType, parents: [...parents], modifiedTime: tick() }, bytes: null, revision: 0, trashed: false };
    const props = meta.appProperties as Record<string, string> | undefined;
    if (props && Object.keys(props).length > 0) e.meta.appProperties = { ...props };
    if (mimeType !== FOLDER_MIME) setContent(e, bytes ?? new Uint8Array());
    files.set(id, e);
    return e;
  }

  // Metadata changes keep the revision: only content moves headRevisionId.
  function patchMeta(e: Entry, meta: Record<string, unknown>, params: URLSearchParams) {
    checkAppProperties(meta);
    if (typeof meta.name === 'string') e.meta.name = meta.name;
    if (typeof meta.trashed === 'boolean') e.trashed = meta.trashed;
    if (meta.appProperties) {
      const merged: Record<string, string> = { ...e.meta.appProperties };
      for (const [k, v] of Object.entries(meta.appProperties as Record<string, string | null>)) if (v === null) delete merged[k]; else merged[k] = v;
      e.meta.appProperties = merged;
    }
    const removed = params.get('removeParents')?.split(',') ?? [];
    const added = params.get('addParents')?.split(',') ?? [];
    added.forEach(checkParent);
    e.meta.parents = [...(e.meta.parents ?? []).filter(p => !removed.includes(p)), ...added.filter(p => !e.meta.parents?.includes(p))];
  }

  function list(params: URLSearchParams): FakeResponse {
    const q = params.get('q') ?? '';
    const filters: ((e: Entry) => boolean)[] = [];
    const rest = q
      .replace(new RegExp(`appProperties has \\{ key=${STR} and value=${STR} \\}`, 'g'), (_m, k: string, v: string) => {
        filters.push(e => e.meta.appProperties?.[unescape(k)] === unescape(v));
        return '';
      })
      .replace(new RegExp(`${STR} in parents`, 'g'), (_m, id: string) => {
        filters.push(e => e.meta.parents?.includes(unescape(id)) ?? false);
        return '';
      })
      .replace(/trashed\s*=\s*(true|false)/g, (_m, t: string) => {
        filters.push(e => isTrashed(e) === (t === 'true'));
        return '';
      });
    if (!/^(\s*and\s*)*\s*$/.test(rest)) throw new FakeError(400, 'invalidQuery');
    const matched = [...files.values()].filter(e => filters.every(f => f(e)));
    const size = Math.min(Number(params.get('pageSize') ?? 100), opts.pageSize ?? Infinity);
    const offset = Number(params.get('pageToken') ?? 0);
    const page = matched.slice(offset, offset + size).map(e => pick(view(e), listFields(params.get('fields'))));
    return json(200, offset + size < matched.length ? { files: page, nextPageToken: String(offset + size) } : { files: page });
  }

  const bodyJson = (req: FakeRequest) => (req.body?.length ? JSON.parse(new TextDecoder().decode(req.body)) : {}) as Record<string, unknown>;
  const fileResponse = (e: Entry, fields: string | null) => json(200, pick(view(e), fields));

  function upload(e: Entry | null, req: FakeRequest, params: URLSearchParams, path: string): FakeResponse {
    const fields = params.get('fields');
    const type = params.get('uploadType');
    if (type === 'resumable') {
      const meta = bodyJson(req);
      checkAppProperties(meta);
      const id = `session-${(nextId += 1)}`;
      sessions.set(id, { fileId: e?.meta.id ?? null, meta, fields });
      return { status: 200, headers: { location: `${DRIVE_API}${path}?uploadType=resumable&upload_id=${id}` }, body: '' };
    }
    const { meta, bytes } = type === 'multipart' ? parseMultipart(req.body ?? new Uint8Array(), req.headers['content-type'] ?? '')
      : type === 'media' ? { meta: {}, bytes: req.body ?? new Uint8Array() } : (() => { throw new FakeError(400, 'badUploadType'); })();
    if (!e) return fileResponse(create(meta, bytes), fields);
    patchMeta(e, meta, params);
    setContent(e, bytes);
    return fileResponse(e, fields);
  }

  function finishUpload(sessionId: string, bytes: Uint8Array): FakeResponse {
    const session = sessions.get(sessionId);
    if (!session) throw new FakeError(404, 'notFound');
    sessions.delete(sessionId);
    if (!session.fileId) return fileResponse(create(session.meta, bytes), session.fields);
    const e = entry(session.fileId);
    patchMeta(e, session.meta, new URLSearchParams());
    setContent(e, bytes);
    return fileResponse(e, session.fields);
  }

  function dispatch(req: FakeRequest, url: URL): FakeResponse {
    const { pathname: path, searchParams: params } = url;
    const fields = params.get('fields');
    const uploadId = params.get('upload_id');
    if (req.method === 'PUT' && uploadId) return finishUpload(uploadId, req.body ?? new Uint8Array());
    if (req.method === 'GET' && path === '/drive/v3/about') return json(200, { user: USER });
    if (req.method === 'GET' && path === '/drive/v3/files') return list(params);
    if (req.method === 'POST' && path === '/drive/v3/files') return fileResponse(create(bodyJson(req), null), fields);
    if (req.method === 'POST' && path === '/upload/drive/v3/files') return upload(null, req, params, path);
    const match = /^\/(upload\/)?drive\/v3\/files\/([^/]+)$/.exec(path);
    if (match) {
      const e = entry(decodeURIComponent(match[2]));
      if (req.method === 'PATCH' && match[1]) return upload(e, req, params, path);
      if (req.method === 'PATCH') { patchMeta(e, bodyJson(req), params); return fileResponse(e, fields); }
      if (req.method === 'GET' && params.get('alt') === 'media') {
        if (!e.bytes) throw new FakeError(403, 'fileNotDownloadable');
        return { status: 200, headers: { 'content-type': e.meta.mimeType }, body: e.bytes.slice() };
      }
      if (req.method === 'GET') return fileResponse(e, fields);
    }
    throw new FakeError(400, 'fakeDriveUnsupported');
  }

  async function handle(req: FakeRequest): Promise<FakeResponse> {
    log.push({ method: req.method, url: req.url });
    const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), v]));
    const token = /^Bearer (.+)$/.exec(headers.authorization ?? '')?.[1];
    if (!token || expiredTokens.has(token)) return googleError(401, 'authError');
    seenTokens.add(token);
    const failure = failures.shift();
    if (failure && !failure.afterApply) return googleError(failure.status, failure.reason);
    let res: FakeResponse;
    try {
      res = dispatch({ ...req, headers }, new URL(req.url));
    } catch (err) {
      if (!(err instanceof FakeError)) throw err;
      res = googleError(err.status, err.reason);
    }
    return failure ? googleError(failure.status, failure.reason) : res;
  }

  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const body = init?.body == null ? null : new Uint8Array(await request.arrayBuffer());
    const res = await handle({ method: request.method, url: request.url, headers: Object.fromEntries(request.headers), body });
    return new Response(typeof res.body === 'string' ? res.body : (res.body as Uint8Array<ArrayBuffer>), { status: res.status, headers: res.headers });
  }) as typeof fetch;

  return {
    handle,
    fetch: fakeFetch,
    async route(page) {
      const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Location' };
      await page.route(`${DRIVE_API}/**`, async route => {
        const r = route.request();
        if (r.method() === 'OPTIONS') {
          const asked = (await r.headerValue('access-control-request-headers')) ?? 'authorization, content-type';
          await route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET, POST, PATCH, PUT', 'access-control-allow-headers': asked } });
          return;
        }
        const data = r.postDataBuffer();
        const res = await handle({ method: r.method(), url: r.url(), headers: await r.allHeaders(), body: data ? new Uint8Array(data) : null });
        await route.fulfill({ status: res.status, headers: { ...res.headers, ...cors }, body: typeof res.body === 'string' ? res.body : Buffer.from(res.body) });
      });
    },
    files: () => [...files.values()].map(view),
    content: id => entry(id).bytes?.slice() ?? new Uint8Array(),
    editRemote: (id, bytes) => setContent(entry(id), bytes),
    trashRemote: id => { entry(id).trashed = true; },
    failNext(status, o = {}) {
      for (let i = 0; i < (o.times ?? 1); i++) failures.push({ status, reason: o.reason ?? 'backendError', afterApply: o.afterApply ?? false });
    },
    expireToken: () => { for (const t of seenTokens) expiredTokens.add(t); },
    requests: () => log.map(r => ({ ...r })),
  };
}
