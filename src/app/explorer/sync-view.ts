import './sync-view.css';
import { MSG } from '../../core/messages';
import { type DriveConnectionDeps, driveConnection } from '../drive-connect';

// The Explorer's Sync tab (spec §10, §11.1; M5-T04): the Google Drive connection, with one button that
// reads Connect, Continue or Reconnect, the account, and Disconnect. Later tasks add the project's
// sync switch, the status pill and backups. Loaded on first view of the tab, or once the page is idle
// for someone who connected before (prepareDrive).

export type DriveOff = 'framed' | 'safe' | null;
export interface SyncViewDeps extends DriveConnectionDeps { off: DriveOff; openSettings(): void }

// Framed pages and safe mode never load Google's script (spec §12.2 item 6, §8.5).
export function prepareDrive(deps: SyncViewDeps): void {
  if (!deps.off) driveConnection(deps).prepareWhenIdle();
}

export function mountSyncView(pane: HTMLElement, deps: SyncViewDeps): void {
  pane.replaceChildren();
  const view = document.createElement('div');
  view.className = 'sync-view';
  view.dataset.testid = 'sync-view';
  const title = document.createElement('h3');
  title.className = 'sync-title';
  title.textContent = 'Google Drive';
  view.append(title);
  pane.append(view);
  if (deps.off) {
    const off = document.createElement('p');
    off.className = 'sync-note';
    off.dataset.testid = 'drive-off';
    off.textContent = deps.off === 'framed' ? MSG.framed : MSG.safeMode;
    view.append(off);
    return;
  }

  const connection = driveConnection(deps);
  const line = (testid: string, className: string) => {
    const p = document.createElement('p');
    p.className = className;
    p.dataset.testid = testid;
    return p;
  };
  const button = (testid: string, className: string, label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.dataset.testid = testid;
    b.textContent = label;
    b.addEventListener('click', run);
    return b;
  };
  const state = line('drive-state', 'sync-state');
  const account = line('drive-account', 'sync-account');
  const missing = document.createElement('div');
  missing.className = 'sync-missing';
  missing.dataset.testid = 'drive-client-missing';
  const missingText = line('drive-client-missing-text', 'sync-note');
  missingText.textContent = MSG.clientIdMissing;
  missing.append(missingText, button('btn-drive-settings', 'btn-secondary', 'Open Settings', deps.openSettings));
  // The popup opens inside this click (connection.click), never after an await.
  const connect = button('btn-drive-connect', 'btn-primary', MSG.driveConnect, () => connection.click());
  const disconnect = button('btn-drive-disconnect', 'btn-secondary', 'Disconnect', () => connection.disconnect());
  const note = line('drive-note', 'sync-note');
  note.textContent = 'Projects you choose are copied to your own Google Drive. Mudrak sees only the files it made there.';
  view.append(state, account, missing, connect, disconnect, note);

  const render = () => {
    const tokenState = connection.tokens.state;
    const hasId = connection.clientId() !== null;
    const shown = connection.button();
    state.textContent = tokenState === 'connected' ? 'Connected' : tokenState === 'expired' ? MSG.sync['reconnect-needed'] : MSG.sync['not-connected'];
    const who = connection.account();
    account.textContent = who ? `${who.displayName} · ${who.emailAddress}` : '';
    account.hidden = !who || (tokenState !== 'connected' && tokenState !== 'expired');
    missing.hidden = hasId;
    connect.hidden = !hasId || shown === null;
    if (shown) {
      connect.textContent = shown.label;
      connect.disabled = shown.disabled;
    }
    disconnect.hidden = tokenState !== 'connected' && tokenState !== 'expired';
  };
  connection.onChange(render);
  render();
}
