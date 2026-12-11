import { SYNC } from '../core/constants';
import { appPropertyQuery, backoffDelay, childrenQuery, DRIVE_API, DRIVE_FILE_FIELDS, FOLDER_MIME, isRetryable, multipartBody } from './drive-http';

// The Drive REST calls of spec §11.3, over fetch alone. The token is read for each request and goes
// only into its Authorization header: never into a URL, a log or an error.

export interface DriveFile { id: string; name: string; mimeType: string; parents?: string[]; size?: string; modifiedTime?: string; headRevisionId?: string; md5Checksum?: string; sha256Checksum?: string; appProperties?: Record<string, string>; trashed?: boolean }

// The names are set because minified builds rename classes.
export class DriveAuthError extends Error {
  override name = 'DriveAuthError';
}

// Only the status and Google's reason code are kept: Google's message text is never copied in.
export class DriveHttpError extends Error {
  override name = 'DriveHttpError';
  constructor(readonly status: number, readonly reason?: string) {
    super(`Drive request failed: ${status}${reason ? ` ${reason}` : ''}`);
  }
}

export interface DriveClient {
  findByAppProperty(key: string, value: string): Promise<DriveFile[]>;   // follows nextPageToken
  listChildren(folderId: string): Promise<DriveFile[]>;
  createFolder(name: string, parentId: string | null, appProperties: Record<string, string>): Promise<DriveFile>;
  createFile(i: { name: string; parentId: string; appProperties: Record<string, string>; bytes: Uint8Array; mimeType?: string }): Promise<DriveFile>;
  updateContent(id: string, bytes: Uint8Array): Promise<DriveFile>;
  updateMeta(id: string, patch: { name?: string; addParents?: string; removeParents?: string; trashed?: boolean }): Promise<DriveFile>;
  download(id: string): Promise<Uint8Array>;
  about(): Promise<{ displayName: string; emailAddress: string } | null>;
}

type RetryRule = (status: number, reason?: string) => boolean;

// A create that failed with a server error may have made the file all the same, so creates retry only
// rate limits, which Drive answers before doing anything. The sync engine retries them with a lookup.
const createRetry: RetryRule = (status, reason) => status === 429 || (status === 403 && isRetryable(status, reason));
const noRetry: RetryRule = () => false;

interface Call { method?: string; url: string; headers?: Record<string, string>; body?: BodyInit; retry?: RetryRule }

const JSON_TYPE = { 'Content-Type': 'application/json; charset=UTF-8' };
const LIST_FIELDS = `nextPageToken,files(${DRIVE_FILE_FIELDS})`;

function apiUrl(path: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, value);
  return `${DRIVE_API}${path}?${query}`;
}

const filePath = (id: string, upload = false) => `${upload ? '/upload' : ''}/drive/v3/files/${encodeURIComponent(id)}`;
const asJson = async <T>(res: Response) => (await res.json()) as T;

async function reasonOf(res: Response): Promise<string | undefined> {
  try {
    const reason = (await asJson<{ error?: { errors?: { reason?: unknown }[] } }>(res)).error?.errors?.[0]?.reason;
    return typeof reason === 'string' ? reason : undefined;
  } catch {
    return undefined;
  }
}

export function createDriveClient(deps: { fetch: typeof fetch; getToken(): string | null; sleep?(ms: number): Promise<void>; random?(): number }): DriveClient {
  // Called unbound: browsers refuse fetch called as a method of another object ("Illegal invocation").
  const send = deps.fetch;
  const sleep = deps.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const random = deps.random ?? Math.random;

  async function call(c: Call): Promise<Response> {
    if (!c.url.startsWith(`${DRIVE_API}/`)) throw new Error('Refused a Drive request to another address');
    const retry = c.retry ?? isRetryable;
    for (let attempt = 0; ; attempt += 1) {
      const token = deps.getToken();
      if (!token) throw new DriveAuthError('Not connected to Google Drive');
      const res = await send(c.url, { method: c.method ?? 'GET', headers: { ...c.headers, Authorization: `Bearer ${token}` }, body: c.body });
      if (res.ok) return res;
      const reason = await reasonOf(res);
      if (res.status === 401) throw new DriveAuthError('Google Drive needs a new sign-in');
      if (attempt + 1 >= SYNC.retryAttempts || !retry(res.status, reason)) throw new DriveHttpError(res.status, reason);
      await sleep(backoffDelay(attempt, random));
    }
  }

  async function list(q: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const page = await asJson<{ files?: DriveFile[]; nextPageToken?: string }>(
        await call({ url: apiUrl('/drive/v3/files', { q, fields: LIST_FIELDS, pageSize: '1000', pageToken }) }));
      files.push(...(page.files ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  // A failed PUT starts a new upload session rather than sending the whole file to the old one again,
  // which Drive documents only for resuming from a byte it has confirmed.
  async function resumable(method: string, path: string, meta: object, bytes: Uint8Array, retry: RetryRule): Promise<DriveFile> {
    for (let attempt = 0; ; attempt += 1) {
      const started = await call({ method, url: apiUrl(path, { uploadType: 'resumable', fields: DRIVE_FILE_FIELDS }), headers: { ...JSON_TYPE, 'X-Upload-Content-Length': String(bytes.byteLength) }, body: JSON.stringify(meta), retry });
      const location = started.headers.get('Location');
      if (!location) throw new Error('Drive gave no upload address');
      try {
        return await asJson<DriveFile>(await call({ method: 'PUT', url: location, body: bytes as Uint8Array<ArrayBuffer>, retry: noRetry }));
      } catch (err) {
        if (!(err instanceof DriveHttpError) || attempt + 1 >= SYNC.retryAttempts || !retry(err.status, err.reason)) throw err;
        await sleep(backoffDelay(attempt, random));
      }
    }
  }

  async function upload(method: string, path: string, meta: object, bytes: Uint8Array, retry: RetryRule): Promise<DriveFile> {
    if (bytes.byteLength > SYNC.resumableThresholdBytes) return resumable(method, path, meta, bytes, retry);
    const boundary = `mudrak-${crypto.randomUUID()}`;
    // Sent as bytes, not as the Blob: WebKit doesn't hand a Blob body to Playwright's request routing,
    // so the fake Drive couldn't read uploads in the Safari tests. It costs one copy of at most 5 MiB.
    const body = new Uint8Array(await multipartBody(meta, bytes, boundary).arrayBuffer());
    return asJson<DriveFile>(await call({
      method, url: apiUrl(path, { uploadType: 'multipart', fields: DRIVE_FILE_FIELDS }),
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body, retry,
    }));
  }

  return {
    findByAppProperty: (key, value) => list(appPropertyQuery(key, value)),
    listChildren: folderId => list(childrenQuery(folderId)),
    async createFolder(name, parentId, appProperties) {
      const meta = { name, mimeType: FOLDER_MIME, parents: parentId ? [parentId] : undefined, appProperties };
      return asJson<DriveFile>(await call({ method: 'POST', url: apiUrl('/drive/v3/files', { fields: DRIVE_FILE_FIELDS }), headers: JSON_TYPE, body: JSON.stringify(meta), retry: createRetry }));
    },
    createFile: i => upload('POST', '/upload/drive/v3/files', { name: i.name, parents: [i.parentId], appProperties: i.appProperties, mimeType: i.mimeType }, i.bytes, createRetry),
    updateContent: (id, bytes) => upload('PATCH', filePath(id, true), {}, bytes, isRetryable),
    async updateMeta(id, patch) {
      const { addParents, removeParents, ...body } = patch;
      return asJson<DriveFile>(await call({ method: 'PATCH', url: apiUrl(filePath(id), { fields: DRIVE_FILE_FIELDS, addParents, removeParents }), headers: JSON_TYPE, body: JSON.stringify(body) }));
    },
    async download(id) {
      return new Uint8Array(await (await call({ url: apiUrl(filePath(id), { alt: 'media' }) })).arrayBuffer());
    },
    async about() {
      const { user } = await asJson<{ user?: { displayName?: string; emailAddress?: string } }>(
        await call({ url: apiUrl('/drive/v3/about', { fields: 'user(displayName,emailAddress)' }) }));
      return user ? { displayName: user.displayName ?? '', emailAddress: user.emailAddress ?? '' } : null;
    },
  };
}
