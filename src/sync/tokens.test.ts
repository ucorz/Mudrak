import { describe, expect, it } from 'vitest';
import { CLIENT_ID_RE, createTokenManager, DRIVE_SCOPE, effectiveClientId, type GisOAuth2, type GisTokenResponse, type TokenState } from './tokens';

const BUILD_ID = '123-abc.apps.googleusercontent.com';
const OTHER_ID = '456-def.apps.googleusercontent.com';

type Config = Parameters<GisOAuth2['initTokenClient']>[0];

// A stand-in for google.accounts.oauth2 that records what it is asked and answers when told to.
function fakeGis() {
  const configs: Config[] = [];
  const requests: ({ prompt?: string } | undefined)[] = [];
  const revoked: string[] = [];
  const oauth2: GisOAuth2 = {
    initTokenClient(cfg) {
      configs.push(cfg);
      return { requestAccessToken: o => { requests.push(o); } };
    },
    revoke(token, done) {
      revoked.push(token);
      done?.();
    },
  };
  const last = () => configs[configs.length - 1];
  return { oauth2, configs, requests, revoked, respond: (r: GisTokenResponse) => last().callback(r), fail: (type: string) => last().error_callback?.({ type }) };
}

function connected(clock: { now: number }) {
  const gis = fakeGis();
  const tokens = createTokenManager(() => clock.now);
  tokens.prepare(gis.oauth2, BUILD_ID);
  tokens.request();
  gis.respond({ access_token: 'tok-1', expires_in: 3600 });
  return { gis, tokens };
}

describe('client id', () => {
  it('a valid override wins, then a valid build value, else null', () => {
    expect(effectiveClientId('', null)).toBeNull();
    expect(effectiveClientId(BUILD_ID, null)).toBe(BUILD_ID);
    expect(effectiveClientId(BUILD_ID, OTHER_ID)).toBe(OTHER_ID);
    expect(effectiveClientId(BUILD_ID, 'not-an-id')).toBe(BUILD_ID);
    expect(effectiveClientId('', 'not-an-id')).toBeNull();
    expect(effectiveClientId('not-an-id', null)).toBeNull();
  });

  it('CLIENT_ID_RE accepts a Google OAuth client id and nothing else', () => {
    expect(CLIENT_ID_RE.test('123-abc.apps.googleusercontent.com')).toBe(true);
    expect(CLIENT_ID_RE.test('abc.apps.googleusercontent.com')).toBe(false);
    expect(CLIENT_ID_RE.test('123-abc.apps.googleusercontent.com.evil.example')).toBe(false);
  });
});

describe('token manager', () => {
  it('starts not connected, and prepare makes it ready with the drive.file scope', () => {
    const gis = fakeGis();
    const tokens = createTokenManager(() => 0);
    expect(tokens.state).toBe('not-connected');
    tokens.prepare(gis.oauth2, BUILD_ID);
    expect(tokens.state).toBe('ready');
    expect([gis.configs[0].client_id, gis.configs[0].scope]).toEqual([BUILD_ID, DRIVE_SCOPE]);
    expect(DRIVE_SCOPE).toBe('https://www.googleapis.com/auth/drive.file');
  });

  it('a token for 3600 s at now = 0 is given out until 3,480,000 ms, and null from then on', () => {
    const clock = { now: 0 };
    const { tokens } = connected(clock);
    expect(tokens.state).toBe('connected');
    expect(tokens.getToken()).toBe('tok-1');
    clock.now = 3_479_999;
    expect(tokens.getToken()).toBe('tok-1');
    clock.now = 3_480_000;
    expect(tokens.getToken()).toBeNull();
  });

  it('request passes prompt through; markExpired forgets the token and says expired', () => {
    const gis = fakeGis();
    const tokens = createTokenManager(() => 0);
    tokens.prepare(gis.oauth2, BUILD_ID);
    tokens.request('consent');
    tokens.request('');
    tokens.request();
    expect(gis.requests).toEqual([{ prompt: 'consent' }, { prompt: '' }, undefined]);
    gis.respond({ access_token: 'tok-1', expires_in: 3600 });
    tokens.markExpired();
    expect(tokens.getToken()).toBeNull();
    expect(tokens.state).toBe('expired');
  });

  it('error_callback popup_closed reaches onError and leaves the state ready', () => {
    const gis = fakeGis();
    const tokens = createTokenManager(() => 0);
    const errors: string[] = [];
    tokens.onError(type => errors.push(type));
    tokens.prepare(gis.oauth2, BUILD_ID);
    tokens.request();
    gis.fail('popup_closed');
    expect(errors).toEqual(['popup_closed']);
    expect(tokens.state).toBe('ready');
    expect(tokens.getToken()).toBeNull();
  });

  it('a callback without a token, such as a refused consent, is an error too', () => {
    const gis = fakeGis();
    const tokens = createTokenManager(() => 0);
    const errors: string[] = [];
    tokens.onError(type => errors.push(type));
    tokens.prepare(gis.oauth2, BUILD_ID);
    tokens.request();
    gis.respond({ error: 'access_denied' });
    expect([errors, tokens.state, tokens.getToken()]).toEqual([['access_denied'], 'ready', null]);
  });

  it('revoke() calls oauth2.revoke with the token and forgets it', () => {
    const { gis, tokens } = connected({ now: 0 });
    tokens.revoke();
    expect(gis.revoked).toEqual(['tok-1']);
    expect(tokens.getToken()).toBeNull();
    expect(tokens.state).toBe('ready');
  });

  it('a token without the Drive scope (unticked on the consent screen) is an error, not a connection', () => {
    const gis = fakeGis();
    const tokens = createTokenManager(() => 0);
    const errors: string[] = [];
    tokens.onError(type => errors.push(type));
    tokens.prepare(gis.oauth2, BUILD_ID);
    tokens.request();
    gis.respond({ access_token: 'tok-1', expires_in: 3600, scope: 'openid email' });
    expect([errors, tokens.state, tokens.getToken()]).toEqual([['scope_declined'], 'ready', null]);
    gis.respond({ access_token: 'tok-2', expires_in: 3600, scope: `email ${DRIVE_SCOPE}` });
    expect(tokens.getToken()).toBe('tok-2');
  });

  it('revoke() after an expiry still revokes the last token, once', () => {
    const { gis, tokens } = connected({ now: 0 });
    tokens.markExpired();
    tokens.revoke();
    tokens.revoke();
    expect(gis.revoked).toEqual(['tok-1']);
  });

  it('onChange tells each state change until unsubscribed', () => {
    const gis = fakeGis();
    const tokens = createTokenManager(() => 0);
    const seen: TokenState[] = [];
    const stop = tokens.onChange(s => seen.push(s));
    tokens.prepare(gis.oauth2, BUILD_ID);
    tokens.request();
    gis.respond({ access_token: 'tok-1', expires_in: 3600 });
    tokens.markExpired();
    stop();
    tokens.revoke();
    expect(seen).toEqual(['ready', 'connected', 'expired']);
  });
});
