import { SYNC } from '../core/constants';

// Google sign-in for Drive (spec §11.1). The access token lives in this closure only: never in
// storage, a log or an error. There is no refresh token; an expired token needs a click to renew.

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

// A valid override from Settings wins, then a valid build value, else null.
export function effectiveClientId(buildValue: string, override: string | null): string | null {
  for (const id of [override?.trim() ?? '', buildValue.trim()]) if (CLIENT_ID_RE.test(id)) return id;
  return null;
}

export interface GisTokenResponse { access_token?: string; expires_in?: number; error?: string; scope?: string }   // scope: those granted, space-separated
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

export function createTokenManager(now: () => number): TokenManager {
  let state: TokenState = 'not-connected';
  let oauth2: GisOAuth2 | null = null;
  let client: { requestAccessToken(o?: { prompt?: string }): void } | null = null;
  let token: { value: string; expiresAt: number } | null = null;
  // The last token Google gave, kept for revoke after it expired: Disconnect still ends the grant.
  let granted: string | null = null;
  const changes = new Set<(s: TokenState) => void>();
  const errors = new Set<(type: string) => void>();
  const setState = (next: TokenState) => {
    if (next === state) return;
    state = next;
    for (const cb of changes) cb(next);
  };
  const failed = (type: string) => { for (const cb of errors) cb(type); };
  const listen = <T>(set: Set<T>, cb: T) => {
    set.add(cb);
    return () => { set.delete(cb); };
  };

  return {
    get state() { return state; },
    prepare(gis, clientId) {
      oauth2 = gis;
      client = gis.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback(r) {
          if (!r.access_token || !r.expires_in) return failed(r.error ?? 'unknown');
          // Google's consent screen lets the user untick Drive and still returns a token (M5 review).
          if (r.scope !== undefined && !r.scope.split(' ').includes(DRIVE_SCOPE)) return failed('scope_declined');
          token = { value: r.access_token, expiresAt: now() + r.expires_in * 1000 - SYNC.tokenMarginS * 1000 };
          granted = r.access_token;
          setState('connected');
        },
        // Closed or blocked popups leave the state as it was: still ready for the next click.
        error_callback: e => failed(e.type),
      });
      if (state === 'not-connected') setState('ready');
    },
    request(prompt) {
      client?.requestAccessToken(prompt === undefined ? undefined : { prompt });
    },
    getToken: () => (token && now() < token.expiresAt ? token.value : null),
    markExpired() {
      token = null;
      setState('expired');
    },
    revoke() {
      if (granted) oauth2?.revoke(granted);
      token = null;
      granted = null;
      setState(client ? 'ready' : 'not-connected');
    },
    onChange: cb => listen(changes, cb),
    onError: cb => listen(errors, cb),
  };
}
