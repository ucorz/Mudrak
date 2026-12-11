import './sync-view.css';
import { MSG } from '../../core/messages';
import type { IDBPDatabase } from 'idb';
import type { ProjectId } from '../../core/types';
import type { MudrakSchema } from '../../storage/db';
import type { ProjectStore } from '../../storage/project-store';
import type { BusyTracker } from '../busy';
import { type DriveConnectionDeps, driveConnection } from '../drive-connect';
import { createSyncController, type SyncController } from '../sync-controller';
import { mountSyncPill } from '../sync-pill';
import { sha256Hex } from '../../core/hash';
import { createSyncRecordStore } from '../../storage/sync-records';
import { downloadProject, listRemoteProjects } from '../../sync/remote-projects';

// The Explorer's Sync tab (spec §10, §11.1; M5-T04): the Google Drive connection, with one button that
// reads Connect, Continue or Reconnect, the account, and Disconnect; then the project's sync switch and
// Sync now (M5-T06), whose controller also puts the status pill in the dock, Backups (M5-T08) and the
// projects in this Drive (M5-T09).
// Loaded on first view of the tab, or at start for someone who connected before or a synced project.

export type DriveOff = 'framed' | 'safe' | null;
export interface SyncProjectDeps { projectId: ProjectId; store: ProjectStore; db: IDBPDatabase<MudrakSchema>; editing: boolean; busy?: BusyTracker; flush(): Promise<void>; resync(): Promise<void>; switchTo(id: ProjectId): void }
export interface SyncViewDeps extends DriveConnectionDeps { off: DriveOff; openSettings(): void; sync: SyncProjectDeps | null }

// One controller a page, for the open project. Its pill shows in the dock while the project syncs.
let controller: Promise<SyncController> | null = null;
function syncController(deps: SyncViewDeps): Promise<SyncController> | null {
  if (deps.off || !deps.sync) return null;
  controller ??= createSyncController({ ...deps.sync, connection: driveConnection(deps), win: deps.win, notify: deps.notify }).then(c => {
    const host = deps.doc.querySelector<HTMLElement>('.dock-header');
    const pill = host ? mountSyncPill(host) : null;
    const show = () => {
      if (c.project()?.sync.enabled) pill?.show(c.status(), c.lastSyncAt(), c.follower());
      else pill?.remove();
    };
    c.onChange(show);
    show();
    return c;
  });
  return controller;
}

// At start, for a project that syncs: the controller begins at once, so edits are synced.
export function startSync(deps: SyncViewDeps): void {
  prepareDrive(deps);
  void syncController(deps);
}
export function syncNow(): void {
  void controller?.then(c => c.syncNow());
}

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
  // Backups (M5-T08): Download works without Drive, so the button shows whether connected or not.
  const project = deps.sync;
  if (project) {
    const openBackups = () => void import('../dialogs/backups').then(m => m.openBackupsDialog({ ...project, connection, notify: deps.notify }), () => deps.notify(MSG.openFailed));
    view.insertBefore(button('btn-backup', 'btn-secondary', 'Backups…', openBackups), note);
  }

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
  const sync = syncController(deps);
  if (sync) void sync.then(c => mountProjectSync(view, c, button, line));
  if (project) mountOnDrive(view, project, deps, button);
}

// "On Drive" (M5-T09): the projects in this Drive, A–Z, with Download for those not on this device
// yet. A download makes the same project here, synced, and opens it.
function mountOnDrive(view: HTMLElement, project: SyncProjectDeps, deps: SyncViewDeps, button: Button): void {
  const connection = driveConnection(deps);
  const part = document.createElement('div');
  part.className = 'sync-project';
  part.dataset.testid = 'remote-projects';
  const title = document.createElement('h3');
  title.className = 'sync-title';
  title.textContent = 'On Drive';
  const list = document.createElement('ul');
  list.className = 'remote-projects';
  part.append(title, list);
  view.insertBefore(part, view.querySelector('[data-testid="drive-note"]'));
  let shown = false;
  const refresh = async () => {
    part.hidden = connection.tokens.state !== 'connected';
    if (part.hidden || shown) return;
    shown = true;
    const local = new Set((await project.store.listProjects()).map(p => p.id));
    const remote = await listRemoteProjects(connection.drive, local).catch(() => []);
    list.replaceChildren(...remote.map(p => {
      const li = document.createElement('li');
      li.dataset.testid = 'remote-project';
      li.textContent = p.name;
      if (p.onThisDevice) li.append(' · on this device');
      else li.append(' ', button(`btn-download-${p.projectId}`, 'btn-secondary', 'Download', () => void downloadProject(p, {
        drive: connection.drive, store: project.store, records: createSyncRecordStore(project.db), hash: sha256Hex,
      }).then(id => project.switchTo(id), () => deps.notify(MSG.sync.error))));
      return li;
    }));
  };
  connection.onChange(() => void refresh());
  void refresh();
}

// "Sync this project to Drive" (off by default), Sync now and the last sync time. A shared project
// (opened from a link) can't sync, and only the tab that edits the project can switch it.
type Button = (testid: string, className: string, label: string, run: () => void) => HTMLButtonElement;
function mountProjectSync(view: HTMLElement, c: SyncController, button: Button, line: (testid: string, className: string) => HTMLParagraphElement): void {
  const part = document.createElement('div');
  part.className = 'sync-project';
  const label = document.createElement('label');
  label.className = 'settings-switch';
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.setAttribute('role', 'switch');
  toggle.dataset.testid = 'sync-project-switch';
  toggle.addEventListener('change', () => void c.setEnabled(toggle.checked));
  const text = document.createElement('span');
  text.textContent = 'Sync this project to Drive';
  label.append(toggle, text);
  const shared = line('sync-shared', 'sync-note');
  shared.textContent = "A project opened from a link can't sync. Duplicate it to sync a copy.";
  const now = button('btn-sync-now', 'btn-secondary', 'Sync now', () => c.syncNow());
  const last = line('sync-last', 'sync-note');
  part.append(label, shared, now, last);
  view.insertBefore(part, view.querySelector('[data-testid="drive-note"]'));
  const render = () => {
    const project = c.project();
    const on = project?.sync.enabled === true;
    toggle.checked = on;
    toggle.disabled = !c.canEnable();
    shared.hidden = project?.origin !== 'link';
    now.hidden = !on;
    const at = c.lastSyncAt();
    last.textContent = at ? `Last synced ${new Date(at).toLocaleString()}` : '';
    last.hidden = !on || !at;
  };
  c.onChange(render);
  render();
}
