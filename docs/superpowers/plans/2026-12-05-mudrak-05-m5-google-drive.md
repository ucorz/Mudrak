# Mudrak M5 (v0.5): Google Drive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax. Without skills, follow AGENTS.md §4. Read `AGENTS.md` and the index first.

**Goal:** Optional sync of chosen projects to the user's own Google Drive, with a three-way decision per file, conflict handling, snapshot backups and download on a new device. Nothing touches Google before the user clicks Connect.

**Architecture:** `src/sync` holds pure logic (`decide`, names, paths) and DOM-free services (Drive REST client, token manager, layout, sync engine, backups) that take `fetch` and the stores as parameters. `src/app` loads Google's sign-in script on demand and drives the UI. Tests run against an in-memory fake Drive and a stub sign-in script; no test reaches Google.

**Tech stack:** index §3.1. No new dependencies in M5.

**Spec:** §2 (anti-goals), §8.5, §11 (all), §12.2 items 5–6, §12.4, §14, §15, §16 (Fake Google, Review focus 1–2).

**Branch:** `m5-google-drive`. **Tag at the end:** `v0.5.0`.

## Global constraints

Index §3 applies to every task. M5 adds five rules:
- The only scope is `https://www.googleapis.com/auth/drive.file`.
- The access token lives in memory only. It never goes into storage, logs, error messages, `DECISIONS.md` or test snapshots.
- `https://accounts.google.com/gsi/client` is loaded only after the user clicks "Connect Google Drive", or on idle in later visits once `SETTINGS_KEYS.driveOptIn` is `'true'`. Never when framed (`isFramed`), never in safe mode.
- `appProperties` hold ids only (`tsRole`, `tsProject`, `tsFile`), never paths.
- Every Drive request asks for a minimal `fields` list (`DRIVE_FILE_FIELDS` or less).

## Review focus

1. **Token expires mid-sync:** nothing is lost, the pill reads "Reconnect needed", and after Reconnect the sync finishes with no duplicate Drive files (M5-T06 test `token expiry mid-sync recovers without duplicates`).
2. **Two tabs on one project:** only one tab syncs (M5-T06 test `only the leader tab syncs`).
3. **A create whose response is lost:** the retried create doesn't make a second file (M5-T06 test `lost create response makes no duplicate`).
4. **Corrupted backup:** restore stops with a clear message and changes nothing (M5-T08 test `restore rejects a corrupted backup`).
5. **No Google traffic before Connect:** a full session without connecting makes no request to any Google host (M5-T04 test `no Google request before Connect`).

---

### M5-T01: Decision table

**Tier:** 1 · **Depends on:** M4 · **Read:** spec §11.4 (decision function and table)

**Files:**
- Create: `src/sync/decide.ts`, `src/sync/decide.test.ts`

**Interfaces:**
```ts
export interface SyncBase { lastSyncedHash: string; remoteRevision: string }   // from SyncRecord; undefined = no record
export interface LocalSide { state: 'present' | 'deleted' | 'absent'; hash?: string }   // deleted: a record exists but the local file is trashed or gone
export interface RemoteSide { state: 'present' | 'trashed' | 'absent'; revision?: string; sha256?: string }
export type SyncAction =
  | 'none' | 'push' | 'pull' | 'adopt' | 'compare-content'
  | 'create-remote' | 'create-local' | 'trash-remote' | 'trash-local' | 'drop-record'
  | 'conflict-content' | 'conflict-deleted-here' | 'conflict-deleted-remote';
export function decide(base: SyncBase | undefined, local: LocalSide, remote: RemoteSide): SyncAction;
```

**Steps:**
- [x] Brief.
- [x] Write the failing table test. One `it` per row, named after the row. "Changed" locally means `hash ≠ base.lastSyncedHash`; remotely, `revision ≠ base.remoteRevision`. `sha256` is compared case-insensitively with the local hash. A local `absent` with a base counts as `deleted`; `trashed` and `absent` remotes behave the same.

  | Base | Local | Remote | Action |
  |---|---|---|---|
  | yes | present, unchanged | present, unchanged | `none` |
  | yes | present, changed | present, unchanged | `push` |
  | yes | present, unchanged | present, changed | `pull` |
  | yes | present, changed | present, changed, same sha256 | `adopt` |
  | yes | present, changed | present, changed, no sha256 | `compare-content` |
  | yes | present, changed | present, changed, other sha256 | `conflict-content` |
  | yes | deleted | present, unchanged | `trash-remote` |
  | yes | deleted | present, changed | `conflict-deleted-here` |
  | yes | present, unchanged | trashed or absent | `trash-local` |
  | yes | present, changed | trashed or absent | `conflict-deleted-remote` |
  | yes | deleted | trashed or absent | `drop-record` |
  | no | present | absent or trashed | `create-remote` |
  | no | absent | present | `create-local` |
  | no | present | present, same sha256 | `adopt` |
  | no | present | present, no sha256 | `compare-content` |
  | no | present | present, other sha256 | `conflict-content` |
  | no | absent | absent or trashed | `none` |

  Add one test that `'ABC'` and `'abc'` count as the same sha256.
- [x] Run it and see it fail. Implement as a pure function with no imports.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(sync): three-way decision table [M5-T01]`

**Done when:** all 18 tests pass.

---

### M5-T02: Drive client

**Tier:** 2 · **Depends on:** M4 · **Read:** spec §11.3, §14 (`SYNC`)

**Files:**
- Create: `src/sync/drive-client.ts`, `src/sync/drive-client.test.ts`, `src/sync/drive-http.ts`, `src/sync/drive-http.test.ts`

**Interfaces:**
```ts
// src/sync/drive-http.ts (pure helpers)
export const DRIVE_API = 'https://www.googleapis.com';
export const DRIVE_FILE_FIELDS = 'id,name,mimeType,parents,size,modifiedTime,headRevisionId,md5Checksum,sha256Checksum,appProperties,trashed';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export function appPropertyQuery(key: string, value: string): string;   // "appProperties has { key='k' and value='v' } and trashed=false"; ' and \ escaped with \
export function childrenQuery(folderId: string): string;               // "'<id>' in parents and trashed=false"
export function backoffDelay(attempt: number, random: () => number): number;   // Math.floor(random() * Math.min(SYNC.retryMaxMs, SYNC.retryBaseMs * 2 ** attempt))
export function isRetryable(status: number, reason?: string): boolean;   // 429, 500, 502, 503, 504; 403 with rateLimitExceeded or userRateLimitExceeded
export function multipartBody(meta: object, bytes: Uint8Array, boundary: string): Blob;
// src/sync/drive-client.ts
export interface DriveFile { id: string; name: string; mimeType: string; parents?: string[]; size?: string; modifiedTime?: string; headRevisionId?: string; md5Checksum?: string; sha256Checksum?: string; appProperties?: Record<string, string>; trashed?: boolean }
export class DriveAuthError extends Error {}
export class DriveHttpError extends Error { constructor(readonly status: number, readonly reason?: string) }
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
export function createDriveClient(deps: { fetch: typeof fetch; getToken(): string | null; sleep?(ms: number): Promise<void>; random?(): number }): DriveClient;
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `drive-http.test.ts`:
    - `appPropertyQuery('tsRole', 'root')` is `"appProperties has { key='tsRole' and value='root' } and trashed=false"`; a value `a'b` comes out as `a\'b`;
    - `backoffDelay(0, () => 0.5)` is 500; `backoffDelay(5, () => 1)` is 32000; `backoffDelay(9, () => 1)` is 32000;
    - `isRetryable(429)` and `isRetryable(403, 'userRateLimitExceeded')` are true; `isRetryable(403)`, `isRetryable(401)` and `isRetryable(404)` are false;
    - `multipartBody({ name: 'a.typ' }, utf8('hello'), 'b')` has the text `--b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.typ"}\r\n--b\r\nContent-Type: application/octet-stream\r\n\r\nhello\r\n--b--`.
  - `drive-client.test.ts` (a stub `fetch` records requests and returns queued responses; `sleep` resolves at once and records the delays):
    - every request carries `Authorization: Bearer <token>`; with no token, `DriveAuthError` is thrown before any request;
    - `findByAppProperty` sends `q`, `fields=nextPageToken,files(<DRIVE_FILE_FIELDS>)` and `pageSize=1000`, and follows two pages;
    - `createFile` of 10 bytes uses `uploadType=multipart` with `Content-Type: multipart/related; boundary=…`;
    - `createFile` of `SYNC.resumableThresholdBytes + 1` bytes POSTs `uploadType=resumable`, reads `Location`, then PUTs the bytes there;
    - a 503 then a 200 on `download` retries once after `backoffDelay(0, random)`;
    - six 503s throw `DriveHttpError` with status 503 after 6 attempts;
    - a 401 throws `DriveAuthError` at once, with no retry;
    - `createFile` and `createFolder` retry only on 429 and rate-limit 403s, never on 5xx (a 5xx may have created the file; M5-T06 retries with a lookup instead);
    - `updateMeta(id, { trashed: true })` PATCHes `/drive/v3/files/<id>` with the JSON body `{"trashed":true}`;
    - no error message contains the token.
- [x] Run them and see them fail. Implement with `fetch` only (no Google library). Each request URL starts with `DRIVE_API`.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(sync): Drive REST client with retries [M5-T02]`

**Done when:** the tests pass.

---

### M5-T03: Fake Drive and fake sign-in

**Tier:** 2 · **Depends on:** M5-T02 · **Read:** spec §11.2, §11.3, §16 (Fake Google)

**Files:**
- Create: `tests/support/fake-drive.ts`, `tests/support/fake-drive.test.ts`, `tests/support/fake-gis.ts`
- Modify: `vite.config.ts` (test `include` adds `tests/support/**/*.test.ts`)

**Interfaces:**
```ts
// tests/support/fake-drive.ts
export interface FakeRequest { method: string; url: string; headers: Record<string, string>; body: Uint8Array | null }
export interface FakeResponse { status: number; headers: Record<string, string>; body: Uint8Array | string }
export interface FakeDrive {
  handle(req: FakeRequest): Promise<FakeResponse>;
  fetch: typeof fetch;                               // wraps handle, for unit tests
  route(page: import('@playwright/test').Page): Promise<void>;   // page.route('https://www.googleapis.com/**', …)
  files(): DriveFile[];                              // including trashed
  content(id: string): Uint8Array;
  editRemote(id: string, bytes: Uint8Array): void;   // another device: new headRevisionId and checksums
  trashRemote(id: string): void;
  failNext(status: number, opts?: { times?: number; reason?: string; afterApply?: boolean }): void;   // afterApply: apply the change, then fail
  expireToken(): void;                               // 401 until a request uses a token issued after this call
  requests(): { method: string; url: string }[];
}
export function createFakeDrive(opts?: { omitSha256?: boolean; pageSize?: number }): FakeDrive;
// tests/support/fake-gis.ts
export const FAKE_GIS_SCRIPT: string;   // defines window.google.accounts.oauth2.initTokenClient and revoke
export function routeFakeGis(page: import('@playwright/test').Page, opts?: { fail?: 'popup_closed' }): Promise<void>;
```

**Steps:**
- [x] Brief.
- [x] Write the failing `fake-drive.test.ts` (drive the fake through `createDriveClient` from M5-T02 with the fake's `fetch`):
  - created files get `appProperties`, `headRevisionId` `'r1'`, `sha256Checksum` (lowercase hex) and `md5Checksum`; an update moves the revision to `'r2'`;
  - `findByAppProperty` matches only files with that key and value that aren't trashed;
  - `pageSize: 2` makes a listing of 5 files take 3 pages;
  - multipart and resumable uploads both store the right bytes;
  - `failNext(503, { afterApply: true })` stores the file and then answers 503;
  - after `expireToken()`, requests with the old token get 401, and a new token works;
  - `omitSha256: true` leaves `sha256Checksum` out.
- [x] Run it and see it fail. Implement the endpoints of spec §11.3: list with `q` (`appProperties has { … }`, `'<id>' in parents`, `trashed=false`), `fields`, `pageSize` and `pageToken`; multipart and resumable uploads; `PATCH` of content and metadata; `alt=media`; and `about`. Use `node:crypto` for checksums. `modifiedTime` comes from a counter-based clock, so runs are deterministic.
- [x] `FAKE_GIS_SCRIPT`: `initTokenClient(cfg)` returns `{ requestAccessToken() }`, which calls `cfg.callback({ access_token: 'fake-token-<n>', expires_in: 3600 })` on a timer, with `n` counting up. With `fail: 'popup_closed'` it calls `cfg.error_callback({ type: 'popup_closed' })` instead. `revoke(token, done)` calls `done`. `routeFakeGis` fulfils `https://accounts.google.com/gsi/client` with that script as `text/javascript`.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `test(sync): fake Drive and fake Google sign-in [M5-T03]`

**Done when:** the tests pass; nothing under `src/` imports from `tests/`.

---

### M5-T04: Sign-in and settings

**Tier:** 2 · **Depends on:** M5-T03 · **Read:** spec §11.1, §12.2 items 5–6, §14 (`addOrigin`, `clientIdChange`, `popupClosed`)

**Files:**
- Create: `src/sync/tokens.ts`, `src/sync/tokens.test.ts`, `src/app/gis-loader.ts`, `src/app/drive-connect.ts`, `src/app/explorer/sync-view.ts`, `tests/e2e/drive-connect.spec.ts`
- Modify: `src/app/dialogs/settings.ts` (Google Drive section), `src/app/explorer/explorer.ts`, `tests/e2e/network.spec.ts`, `src/app/main.ts`, `src/core/messages.ts` (four keys)

**Interfaces:**
```ts
// src/sync/tokens.ts
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
export function effectiveClientId(buildValue: string, override: string | null): string | null;   // a valid override wins, then a valid build value, else null
export interface GisTokenResponse { access_token?: string; expires_in?: number; error?: string }
export interface GisOAuth2 {
  initTokenClient(cfg: { client_id: string; scope: string; callback(r: GisTokenResponse): void; error_callback?(e: { type: string }): void }): { requestAccessToken(o?: { prompt?: string }): void };
  revoke(token: string, done?: () => void): void;
}
export type TokenState = 'not-connected' | 'ready' | 'connected' | 'expired';
export interface TokenManager {
  readonly state: TokenState;
  prepare(oauth2: GisOAuth2, clientId: string): void;   // initTokenClient; state 'ready'
  request(prompt?: '' | 'consent'): void;                // call synchronously inside a click handler
  getToken(): string | null;                             // null when missing or past expiresAt
  markExpired(): void;
  revoke(): void;
  onChange(cb: (s: TokenState) => void): () => void;
  onError(cb: (type: string) => void): () => void;
}
export function createTokenManager(now: () => number): TokenManager;   // expiresAt = now + expires_in·1000 − SYNC.tokenMarginS·1000
// src/app/gis-loader.ts
export function loadGis(doc: Document): Promise<GisOAuth2>;   // injects the script once; resolves window.google.accounts.oauth2
```
New messages:
- `driveConnect: 'Connect Google Drive'`
- `driveContinue: 'Continue with Google'`
- `driveReconnect: 'Reconnect'`
- `clientIdMissing: 'Add a Google OAuth Client ID in Settings to use Google Drive.'`

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `tokens.test.ts` (fake `GisOAuth2`, controllable `now`):
    - `effectiveClientId('', null)` is `null`; a valid build value is used; a valid override wins; an invalid override is ignored;
    - `CLIENT_ID_RE` accepts `123-abc.apps.googleusercontent.com` and rejects `abc.apps.googleusercontent.com`;
    - after `prepare` and `request`, a callback with `expires_in: 3600` at `now = 0` makes `getToken()` return the token until 3,480,000 ms and `null` from then on;
    - `request` passes `prompt` through; `markExpired()` makes `getToken()` null and the state `'expired'`;
    - `error_callback({ type: 'popup_closed' })` reaches `onError` and leaves the state `'ready'`;
    - `revoke()` calls `oauth2.revoke` with the token and forgets it.
  - `network.spec.ts`, test `no Google request before Connect`: record every request in a session that opens the app, edits, compiles, exports a PDF and opens Settings; none goes to `accounts.google.com`, `apis.google.com`, `oauth2.googleapis.com` or `www.googleapis.com`.
  - `drive-connect.spec.ts` (fake GIS and fake Drive routed; a Client ID set in Settings):
    - `two-click connect`: the Sync tab button reads `MSG.driveConnect`; the first click loads `gsi/client` and the button becomes `MSG.driveContinue`; the second click connects; the account name from the fake `about` shows.
    - `popup closed`: with `fail: 'popup_closed'`, the dock shows `MSG.popupClosed` and the tab stays not connected.
    - `reconnect on a later visit`: after connecting, reload; the script loads on idle without a click, and one click on `MSG.driveReconnect` connects.
    - `disconnect forgets the token`: Disconnect calls `revoke`; `localStorage['mudrak:v1:driveOptIn']` is gone.
    - `client id settings`: an invalid ID shows `MSG.clientIdInvalid`; the dialog shows the page origin with a Copy button and `MSG.addOrigin(origin)`; changing a saved ID asks for confirmation with `MSG.clientIdChange`.
    - `token stays out of storage`: after connecting, neither `localStorage`, `sessionStorage` nor any IndexedDB store holds `fake-token`.
- [x] Run them and see them fail.
- [x] Implement:
  - `loadGis` adds `<script src="https://accounts.google.com/gsi/client" async>` once, waits for `load`, and rejects on `error`.
  - The Sync tab (`explorer-mode-sync`): connection state, the Connect / Continue / Reconnect button, the account line, Disconnect, and (later tasks) the project's sync switch, the pill and backups.
  - First click: load GIS, `prepare`. Second click: `request()`, synchronously in the handler. On success store `SETTINGS_KEYS.driveOptIn = 'true'`. On later visits with the flag, load GIS in `requestIdleCallback` (or after 2 s where it's missing). Disconnect revokes, forgets and removes the flag.
  - Without a valid Client ID, the button is replaced by `MSG.clientIdMissing` with a link to Settings.
  - Settings → Google Drive section: the Client ID field (validated with `CLIENT_ID_RE`), the origin with Copy and `MSG.addOrigin(origin)`, and the `MSG.clientIdChange` confirmation. The override is stored under `SETTINGS_KEYS.googleClientId`; the build value is `import.meta.env.VITE_GOOGLE_CLIENT_ID`.
  - When framed or in safe mode, the Sync tab explains why Drive is off and never loads GIS.
- [x] Checks (all five). Record, then commit: `feat(sync): Google sign-in, token manager and settings [M5-T04]`

**Done when:** the tests pass; `grep -rn "localStorage\|indexedDB" src/sync` finds nothing.

---

### M5-T05: Drive layout

**Tier:** 2 · **Depends on:** M5-T02, T03 · **Read:** spec §11.2

**Files:**
- Create: `src/sync/layout.ts`, `src/sync/layout.test.ts`, `src/sync/remote-paths.ts`, `src/sync/remote-paths.test.ts`

**Interfaces:**
```ts
// src/sync/layout.ts
export interface DriveLayout { rootId: string; projectsId: string; backupsId: string }
export function ensureLayout(drive: DriveClient): Promise<DriveLayout>;   // finds by tsRole, creates what's missing
export function ensureProjectFolder(drive: DriveClient, layout: DriveLayout, project: Project): Promise<DriveFile>;   // tsRole=project, tsProject=<id>; renames it when the project name changed
export function ensureFolderPath(drive: DriveClient, projectFolderId: string, projectId: ProjectId, dir: string, known: Map<string, string>): Promise<string>;   // '' is the project folder; creates missing folders (tsRole=folder) and fills `known`
export function writeManifest(drive: DriveClient, projectFolderId: string, manifest: TypstManifest, existing?: DriveFile): Promise<DriveFile>;   // name .typst-manifest.json, tsRole=manifest, tsProject=<id>
export function readManifest(drive: DriveClient, projectId: ProjectId): Promise<TypstManifest | null>;
// src/sync/remote-paths.ts (pure)
export function remotePaths(files: DriveFile[], projectFolderId: string): Map<string, string>;   // Drive id → project-relative path; files outside the folder are left out
```
Folder names and roles: `Mudrak` (`tsRole=root`, in My Drive), `Mudrak/Projects` (`tsRole=projects`), `Mudrak/Backups` (`tsRole=backups`), `Projects/<project name>` (`tsRole=project`, `tsProject`), folders inside a project (`tsRole=folder`, `tsProject`).

**Steps:**
- [x] Brief.
- [x] Write the failing tests (fake Drive):
  - `ensureLayout` on an empty Drive creates the three folders with their roles; a second call creates nothing (count the fake's create requests);
  - `ensureProjectFolder` finds the project folder by `tsProject` even after the user renamed it in Drive, and renames it back to the project's name;
  - two projects with the same name get two folders;
  - `ensureFolderPath(…, 'a/b', …)` creates `a` and `a/b` once and returns `a/b`'s id;
  - `writeManifest` then `readManifest` round-trips; writing twice updates one file;
  - `remotePaths` maps nested files to `a/b/x.typ` and skips files outside the project folder.
- [x] Run them and see them fail. Implement.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(sync): Drive folder layout and project manifest [M5-T05]`

**Done when:** the tests pass.

---

### M5-T06: Sync engine

**Tier:** 3 · **Depends on:** M5-T01, T04, T05 · **Read:** spec §8.5 (sync lock), §11.4, §15 (`SyncRecord`); index §4

**Files:**
- Create: `src/storage/sync-records.ts`, `src/storage/sync-records.test.ts`, `src/sync/sync-engine.ts`, `src/sync/sync-engine.test.ts`, `src/sync/sync-steps.ts`, `src/app/sync-controller.ts`, `src/app/sync-pill.ts`, `tests/e2e/drive-sync.spec.ts`
- Modify: `src/storage/locks.ts` (sync leader and a status message), `src/app/explorer/sync-view.ts`, `src/app/main.ts`, `src/core/messages.ts` (two keys)

**Interfaces:**
```ts
// src/storage/sync-records.ts
export interface SyncRecordStore {
  list(projectId: ProjectId): Promise<SyncRecord[]>;
  get(fileId: FileId): Promise<SyncRecord | undefined>;
  put(r: SyncRecord): Promise<void>;
  remove(fileId: FileId): Promise<void>;
}
export function createSyncRecordStore(db: IDBPDatabase<MudrakSchema>): SyncRecordStore;
// src/sync/sync-engine.ts
export interface SyncConflict { fileId: FileId; path: string; kind: 'content' | 'deleted-here' | 'deleted-other' }
export interface SyncResult { pushed: number; pulled: number; createdRemote: number; createdLocal: number; trashedRemote: number; trashedLocal: number; moved: number; conflicts: SyncConflict[]; bothRenamed: string[] }
export interface SyncDeps {
  store: ProjectStore; records: SyncRecordStore; drive: DriveClient;
  saveHistory(e: Omit<HistoryEntry, 'id' | 'createdAt'>): Promise<void>;
  markSafeCopy(projectId: ProjectId): Promise<void>;
  hash(data: Uint8Array | string): Promise<string>;
  now(): number; sleep(ms: number): Promise<void>; random(): number;
}
export interface SyncEngine { syncProject(projectId: ProjectId): Promise<SyncResult> }
export function createSyncEngine(deps: SyncDeps): SyncEngine;
// src/storage/locks.ts (added)
export function acquireSyncLeader(locks?: LockManager): Promise<{ readonly leader: boolean; release(): void }>;   // LOCKS.sync, ifAvailable
// ChannelMessage gains { type: 'sync-status'; projectId: ProjectId; status: SyncStatus; lastSyncAt?: number }
```
New messages:
- `bothRenamed: (n: number) => \`${n} file(s) were renamed here and on Drive. Kept the names from this device.\``
- `syncOtherTab: 'Syncing runs in another Mudrak tab.'`

**Steps:**
- [x] Brief and scratch plan (a tier-3 task).
- [x] Write the failing `sync-engine.test.ts` with the fake Drive's `fetch`, fake-indexeddb stores and a fixed clock. One test per `decide` row, each driving a real pass:
  - push, pull (and a `before-sync-overwrite` history entry exists), adopt, compare-content (fake with `omitSha256`), create-remote, create-local (the local file keeps the Drive file's `tsFile` as its id), trash-remote, trash-local, drop-record, and the three conflicts (nothing changes on either side, and the result lists them);
  - `renames follow tsFile`: a local rename moves the Drive file; a Drive-side rename (fake `updateMeta` with a new name) renames locally; both renamed keeps the local name and lists it in `bothRenamed`;
  - `lost create response makes no duplicate`: `failNext(503, { afterApply: true })` on the create; after the pass, the fake holds exactly one file with that `tsFile`;
  - `token expiry mid-sync recovers without duplicates`: call `expireToken()` after the second upload; the pass throws `DriveAuthError`; with a new token, a second pass finishes; every `tsFile` appears once;
  - `manifest is written last`: in `requests()`, the manifest upload comes after every file request; a pass that fails part-way writes no manifest;
  - empty local folders exist in Drive after a pass; a Drive folder whose local folder and files are gone is trashed.
- [x] Run it and see it fail.
- [x] Implement `syncProject` (split helpers into `sync-steps.ts` to stay under 300 lines per file):
  1. `ensureLayout`, `ensureProjectFolder`; store `driveFolderId` in `project.sync`.
  2. List remote files by `tsProject`; map them by `tsFile`, and compute paths with `remotePaths`.
  3. List local files (live and trashed) and records. A record whose file is trashed or gone is `deleted`.
  4. For each file id in the union, call `decide` and carry out the action. `compare-content` downloads, hashes and decides again. `create-remote` is idempotent: up to `SYNC.retryAttempts` times, look up by `tsFile`, and create only if nothing is found, waiting `backoffDelay(attempt, random)` after a retryable error. `create-local` writes a `NewFile` with `id` set to the `tsFile`, as text or blob according to `classifyFile`. `pull` saves history first, then writes the downloaded bytes the same way. Each action updates or removes the record (`lastSyncedHash`, `remoteRevision`, `remoteModifiedTime`, `remotePath`).
  5. Apply path changes matched by `tsFile`, using `record.remotePath` to tell which side moved.
  6. Make sure local folders exist in Drive; trash orphan Drive folders.
  7. Write the manifest last, set `project.sync.lastSyncAt`, call `markSafeCopy`.
- [x] `sync-controller.ts` (DOM):
  - Per-project switch "Sync this project to Drive" in the Sync tab (default off; `project.sync.enabled`). Shared projects (origin `'link'`) can't be switched on.
  - Triggers: "Sync now", Mod+S, `SYNC.autoSyncDelayMs` after the last save (Settings switch "Sync automatically", `SETTINGS_KEYS.autoSync`, on by default), the `online` event, and window focus when the last sync was over `SYNC.focusResyncMs` ago. One pass at a time; a trigger during a pass queues one more.
  - Only the tab where `acquireSyncLeader` returns `leader: true` syncs. It posts `sync-status` on the channel; other tabs show it in their pill, with `MSG.syncOtherTab` as the tooltip.
  - Errors: `DriveAuthError` gives `reconnect-needed` (and `markExpired`); offline gives `offline`; other errors give `error`. Local edits are never touched by a failed pass.
  - Safe mode and framed pages don't sync. Passes run inside `busy.begin('sync')`.
- [x] `sync-pill.ts`: `sync-pill` in the dock shows `MSG.sync[status]`, with the last sync time as its tooltip.
- [x] Write `drive-sync.spec.ts` (fake GIS and fake Drive):
  - `syncs a project`: switch sync on, "Sync now"; the fake holds `Mudrak/Projects/<name>/main.typ` with the right `appProperties`; the pill reads `Synced`.
  - `pulls a change from another device`: `editRemote(main)`, "Sync now"; the editor shows the new text.
  - `token expiry mid-sync recovers without duplicates`: `expireToken()` during a pass; the pill reads `Reconnect needed`; one click on Reconnect, then the pass finishes; every `tsFile` appears once in `files()`.
  - `only the leader tab syncs`: two pages on one project; "Sync now" in the second page leaves the fake's request count unchanged, and its pill follows the first page.
- [ ] Checks (all five). Ask for a cross-review. Record, then commit: `feat(sync): sync engine with status and triggers [M5-T06]`

**Done when:** the tests pass; every `decide` row runs in at least one sync-engine test.

---

### M5-T07: Conflicts

**Tier:** 2 · **Depends on:** M5-T06 · **Read:** spec §11.4 (conflict dialog); M4-T09's card (the generic conflict dialog)

**Files:**
- Create: `src/sync/conflict-names.ts`, `src/sync/conflict-names.test.ts`, `src/sync/resolve.ts`, `src/sync/resolve.test.ts`, `tests/e2e/drive-conflicts.spec.ts`
- Modify: `src/app/dialogs/conflicts.ts` (image thumbnails), `src/app/sync-controller.ts`

**Interfaces:**
```ts
// src/sync/conflict-names.ts
export function driveCopyName(path: string, d: Date): string;   // local time: 'chapters/intro (Drive copy 2026-12-05 1430).typ'
// src/sync/resolve.ts
export function resolveConflict(c: SyncConflict, choice: ConflictChoice, deps: SyncDeps & { projectId: ProjectId }): Promise<void>;
```
What each choice does:

| Kind | `keep-local` | `keep-other` (Drive) | `keep-both` |
|---|---|---|---|
| `content` | push, overwriting Drive (Drive keeps its revision history) | save local to history (`before-conflict`), then pull | save Drive's version locally as `driveCopyName(…)` (a new file that syncs as new), then push local |
| `deleted-here` | trash the Drive file | restore the local file from Drive | same as `keep-other` |
| `deleted-other` | create the file in Drive again (same `tsFile`) | move the local file to Trash | same as `keep-local` |

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `conflict-names.test.ts`: `driveCopyName('chapters/intro.typ', new Date(2026, 11, 5, 14, 30))` is `'chapters/intro (Drive copy 2026-12-05 1430).typ'`; `driveCopyName('notes', …)` is `'notes (Drive copy 2026-12-05 1430)'`; `driveCopyName('a.b/c.tar.gz', …)` keeps `.gz` as the extension.
  - `resolve.test.ts` (fake Drive, fake-indexeddb): one test per cell of the table above, checking both sides and the record afterwards.
  - `drive-conflicts.spec.ts`: change `main.typ` here and with `editRemote`; "Sync now"; the pill reads `Conflict` and `dialog-conflicts` lists `main.typ` with a diff; choose Keep both; after the next pass the pill reads `Synced`, and both `main.typ` and `main (Drive copy …).typ` exist locally and in the fake.
- [ ] Run them and see them fail. Implement. The dialog opens after a pass that found conflicts, with `otherLabel: 'Drive'`. Image conflicts show both versions as `<img src="blob:…">` thumbnails; revoke the URLs when the dialog closes. After resolving, run another pass.
- [ ] Checks (all five). Record, then commit: `feat(sync): conflict dialog and resolutions [M5-T07]`

**Done when:** the tests pass; a conflicted file is never synced until it's resolved.

---

### M5-T08: Backups

**Tier:** 2 · **Depends on:** M5-T05 · **Read:** spec §11.5

**Files:**
- Create: `src/sync/backups.ts`, `src/sync/backups.test.ts`, `src/sync/backup-format.ts`, `src/sync/backup-format.test.ts`, `src/app/dialogs/backups.ts`, `tests/e2e/backups.spec.ts`
- Modify: `src/app/dialogs/settings.ts` (retention confirmation), `src/app/main.ts`, `src/core/messages.ts` (three keys)

**Interfaces:**
```ts
// src/sync/backup-format.ts (pure)
export interface BackupJson { app: 'Mudrak'; appVersion: string; typstVersion: string; createdAt: string; files: { path: string; sha256: string; size: number }[] }
export function backupFileName(slug: string, d: Date): string;   // UTC: 'backup-<slug>-2026-12-05T14-30-00Z.zip'; slug 'all' for every project
export function restoredName(name: string, d: Date): string;     // '<name> (restored 2026-12-05)', local date
export function backupsToTrash(list: { id: string; createdTime: string }[], keep: number): string[];   // ids beyond the newest `keep`
export function verifyBackup(files: { path: string; bytes: Uint8Array }[], hash: (b: Uint8Array) => Promise<string>):
  Promise<{ ok: true; json: BackupJson } | { ok: false; reason: 'no-manifest' | 'missing-file' | 'hash-mismatch'; path?: string }>;
// src/sync/backups.ts
export interface Backups {
  build(projectId: ProjectId | 'all'): Promise<{ name: string; bytes: Uint8Array }>;   // zip with backup.json; works without Drive
  upload(projectId: ProjectId | 'all', zip: { name: string; bytes: Uint8Array }): Promise<DriveFile>;   // into Backups/<slug>/ (tsRole=backup-folder, tsProject=<id>) or Backups/_all/ (tsProject=_all); the file gets tsRole=backup
  list(projectId: ProjectId | 'all'): Promise<DriveFile[]>;   // newest first
  restoreBytes(bytes: Uint8Array): Promise<ProjectId[]>;       // verify, then import as new projects
  remove(fileId: string): Promise<void>;                        // trash in Drive
  applyRetention(projectId: ProjectId | 'all'): Promise<number>;   // only after the user confirmed it once
}
export function createBackups(deps: { drive: DriveClient | null; store: ProjectStore; zip: ZipClient; hash(b: Uint8Array): Promise<string>; now(): number; appVersion: string; typstVersion: string; retentionConfirmed(): boolean; markSafeCopy(projectId: ProjectId): Promise<void> }): Backups;
```
New messages:
- `backupCreated: 'Backup saved to Google Drive.'`
- `backupCorrupt: (path: string) => \`This backup is damaged (${path}). Nothing was restored.\``
- `backupRetention: 'Keep only the newest 20 backups of each project (older ones go to the Drive bin).'`

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `backup-format.test.ts`:
    - `backupFileName('academic-paper', new Date(Date.UTC(2026, 11, 5, 14, 30, 0)))` is `'backup-academic-paper-2026-12-05T14-30-00Z.zip'`;
    - `restoredName('Thesis', new Date(2026, 11, 5))` is `'Thesis (restored 2026-12-05)'`;
    - `backupsToTrash` with 22 items and `keep: 20` returns the 2 oldest ids;
    - `verifyBackup`: a good set is `ok`; a changed byte gives `hash-mismatch` with its path; a missing file gives `missing-file`; no `backup.json` gives `no-manifest`.
  - `backups.test.ts` (fake Drive): `build` then `upload` stores the zip in `Backups/<slug>/` (a folder with `tsRole=backup-folder` and `tsProject`) with `tsRole=backup`; a second upload reuses that folder; `list` is newest first; with retention confirmed and 21 backups, `applyRetention` trashes 1, and without confirmation it trashes none; `restoreBytes` of an all-projects backup creates one project per folder.
  - `backups.spec.ts`:
    - `create and list a backup`: connected to the fake Drive, open `dialog-backups` from `btn-backup` and create a backup; the list shows it with its date and size.
    - `restore creates a new project`: Restore; a project named `<name> (restored <date>)` opens with the same files; the original is unchanged.
    - `restore rejects a corrupted backup`: change the zip in the fake with `editRemote`; Restore shows `MSG.backupCorrupt(…)` and no project is added.
    - `download works without Drive`: not connected, "Download backup" saves `backup-<slug>-….zip`.
- [ ] Run them and see them fail.
- [ ] Implement. An all-projects zip puts each project under `<project slug>/`, and `backup.json` lists the paths with that prefix. The zip work runs in the zip worker. `backup.json` paths and hashes come from the stored `FileEntry` data. Restore downloads (or takes the given bytes), unzips in the zip worker, verifies, then builds `ImportEntry` objects from the verified files (one project per top folder for an all-projects backup) and imports each through `planImport` and `runImport` with target `{ kind: 'new', name: restoredName(…) }`.
- [ ] Settings → Backups section: the retention switch with `MSG.backupRetention`, stored under `SETTINGS_KEYS.backupRetentionConfirmed`.
- [ ] A successful backup or download calls `markSafeCopy`.
- [ ] Checks (all five). Record, then commit: `feat(sync): snapshot backups with restore and retention [M5-T08]`

**Done when:** the tests pass; a restore never overwrites an existing project.

---

### M5-T09: Projects on a new device

**Tier:** 1 · **Depends on:** M5-T06 · **Read:** spec §11.2 (a new device)

**Files:**
- Create: `src/sync/remote-projects.ts`, `src/sync/remote-projects.test.ts`, `tests/e2e/drive-new-device.spec.ts`
- Modify: `src/app/explorer/sync-view.ts`

**Interfaces:**
```ts
export interface RemoteProject { projectId: ProjectId; name: string; folderId: string; onThisDevice: boolean }
export function listRemoteProjects(drive: DriveClient, localIds: Set<ProjectId>): Promise<RemoteProject[]>;   // tsRole=project, A–Z by name
export function downloadProject(p: RemoteProject, deps: { drive: DriveClient; store: ProjectStore; records: SyncRecordStore; hash(b: Uint8Array): Promise<string> }): Promise<ProjectId>;
```

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `remote-projects.test.ts` (fake Drive): two remote projects, one also local, list as `onThisDevice` false and true; `downloadProject` creates a project with the same id, the manifest's name and main file, each file with its `tsFile` as id, a record per file with the remote revision, and `sync.enabled: true`.
  - `drive-new-device.spec.ts`: page A syncs a project; page B in a new browser context (empty storage) connects to the same fake Drive; the Sync tab lists the project under "On Drive"; Download opens it with the same files; an edit in B synced, then "Sync now" in A, shows the edit in A.
- [ ] Run them and see them fail. Implement with `createProject` (with `id`) and one `NewFile` per file (with `id`), in one atomic call; then write the records.
- [ ] Checks (all five). Record, then commit: `feat(sync): download Drive projects on a new device [M5-T09]`

**Done when:** the tests pass.

---

### M5-T10: M5 release

**Tier:** 2 · **Depends on:** all M5 tasks · **Read:** spec §17 (M5 gates); this file's Review focus

**Steps:**
- [ ] Brief.
- [ ] Check the gates: every `decide` row is exercised by a sync-engine test (list them in `handoff.md`), Review focus 1 and 2 pass, and `no Google request before Connect` passes.
- [ ] Run `BASE_PATH=/Mudrak/ npm run test:e2e` (all five projects). Fix failures with `systematic-debugging`.
- [ ] Get a cross-review of the milestone with spec §12 in hand, paying attention to token handling (index prompt 2.5.1), and fix the findings (2.5.2).
- [ ] Set `package.json` to version `0.5.0`. Commit: `release: v0.5.0 Google Drive [M5-T10]`. Tag it: `git tag v0.5.0`.
- [ ] Stop and list the owner's manual checks. They need a real Google Cloud project (README steps arrive in M6-T03; until then, spec §18):
  - set the repository variable `VITE_GOOGLE_CLIENT_ID`, merge, push and wait for the deploy;
  - on `https://ucorz.github.io/Mudrak/`, connect a real Google account and sync a project; open the site in a second browser, connect and download the project; edit the same file in both and sync both to create a conflict, then resolve it; create a backup and restore it;
  - check in Drive that files have the expected names and that `sha256Checksum` is filled (Drive web UI → file details, or the Drive API explorer), and write what you saw in `DECISIONS.md`.

**Done when:** every automated M5 gate passes; the tag exists; the manual check is handed to the owner.
