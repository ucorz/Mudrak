import { SETTINGS_KEYS } from '../core/constants';
import { MSG } from '../core/messages';
import { createDriveClient, type DriveClient } from '../sync/drive-client';
import { createTokenManager, effectiveClientId, type GisOAuth2, type TokenManager } from '../sync/tokens';
import { loadGis } from './gis-loader';
import { getSetting, removeSetting, setSetting, watchSetting } from './settings';

// The page's one Google Drive connection (spec §11.1, M5-T04). The first click loads Google's
// sign-in script; the next opens the popup, inside the click, because a script loaded between a
// click and the popup can use up the click's permission to open one (Safari is the strictest).

export interface DriveAccount { displayName: string; emailAddress: string }
export interface DriveConnection {
  readonly tokens: TokenManager;
  readonly drive: DriveClient;
  clientId(): string | null;
  account(): DriveAccount | null;
  button(): { label: string; disabled: boolean } | null;   // null: connected, so no button
  click(): void;
  disconnect(): void;
  prepareWhenIdle(): void;   // a later visit of someone who connected before: one click will reconnect
  onChange(cb: () => void): () => void;
}
export interface DriveConnectionDeps { doc: Document; win: Window; buildClientId: string; notify(text: string): void }

let shared: DriveConnection | null = null;
export const driveConnection = (deps: DriveConnectionDeps): DriveConnection => (shared ??= createDriveConnection(deps));

function createDriveConnection(deps: DriveConnectionDeps): DriveConnection {
  const tokens = createTokenManager(() => Date.now());
  const drive = createDriveClient({ fetch: (input, init) => deps.win.fetch(input, init), getToken: () => tokens.getToken() });
  const listeners = new Set<() => void>();
  const changed = () => { for (const cb of listeners) cb(); };
  let gis: GisOAuth2 | null = null;
  let preparedFor: string | null = null;
  let loading = false;
  let waiting = false;   // the idle load is scheduled: Reconnect waits for it, so one click is enough
  let account: DriveAccount | null = null;
  const clientId = () => effectiveClientId(deps.buildClientId, getSetting(SETTINGS_KEYS.googleClientId));
  const optedIn = () => getSetting(SETTINGS_KEYS.driveOptIn) === 'true';

  // Ready for a click once the script is here, set up again whenever the Client ID changed.
  const prepared = (): boolean => {
    const id = clientId();
    if (!gis || !id) return false;
    if (preparedFor !== id) tokens.prepare(gis, id);
    preparedFor = id;
    return true;
  };
  const load = () => {
    if (gis || loading) return;
    loading = true;
    changed();
    loadGis(deps.doc).then(oauth2 => { gis = oauth2; prepared(); }, () => deps.notify(MSG.openFailed)).finally(() => {
      loading = false;
      changed();
    });
  };
  const disconnect = () => {
    tokens.revoke();
    removeSetting(SETTINGS_KEYS.driveOptIn);
    account = null;
    changed();
  };

  tokens.onChange(state => {
    if (state === 'connected') {
      setSetting(SETTINGS_KEYS.driveOptIn, 'true');
      // drive.file may not allow the account details; then none are shown.
      void drive.about().then(a => { account = a; changed(); }, () => { account = null; changed(); });
    }
    changed();
  });
  tokens.onError(() => deps.notify(MSG.popupClosed));
  // A token belongs to the Client ID that asked for it: a new ID needs a new sign-in.
  watchSetting(SETTINGS_KEYS.googleClientId, () => {
    if (tokens.state === 'connected' || tokens.state === 'expired') disconnect();
    else changed();
  });

  return {
    tokens,
    drive,
    clientId,
    account: () => account,
    button() {
      if (tokens.state === 'connected') return null;
      const again = optedIn() || tokens.state === 'expired';
      if (!gis) return { label: again ? MSG.driveReconnect : MSG.driveConnect, disabled: loading || waiting };
      return { label: again ? MSG.driveReconnect : MSG.driveContinue, disabled: false };
    },
    click() {
      if (!clientId() || tokens.state === 'connected') return;
      if (!prepared()) return load();
      tokens.request(optedIn() || tokens.state === 'expired' ? '' : undefined);
    },
    disconnect,
    prepareWhenIdle() {
      if (!optedIn() || !clientId() || gis || waiting) return;
      waiting = true;
      changed();
      const start = () => {
        waiting = false;
        load();
      };
      // Safari has no requestIdleCallback: there, two seconds stand in for idle.
      const idle = (deps.win as { requestIdleCallback?: Window['requestIdleCallback'] }).requestIdleCallback;
      if (idle) idle.call(deps.win, start);
      else deps.win.setTimeout(start, 2000);
    },
    onChange(cb) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
  };
}
