import type { IDBPDatabase } from 'idb';
import { ENGINE, SETTINGS_KEYS } from '../../core/constants';
import { sha256Hex } from '../../core/hash';
import { MSG } from '../../core/messages';
import type { ProjectId } from '../../core/types';
import { createZipClient } from '../../import/zip-client';
import type { MudrakSchema } from '../../storage/db';
import { markSafeCopy } from '../../storage/kv';
import type { ProjectStore } from '../../storage/project-store';
import { BackupCorruptError, createBackups } from '../../sync/backups';
import { DriveAuthError, type DriveFile } from '../../sync/drive-client';
import type { DriveConnection } from '../drive-connect';
import { downloadBlob } from '../download';
import { formatSize } from '../editor/viewers';
import { getSetting } from '../settings';

// Snapshot backups (spec §11.5, M5-T08): create one in Drive, download one (no Drive needed), and
// for each backup in Drive its date and size with Restore, Download and Delete. A restore always
// makes a new project and opens it; a damaged backup restores nothing.

export interface BackupsDialogDeps {
  projectId: ProjectId; store: ProjectStore; db: IDBPDatabase<MudrakSchema>; connection: DriveConnection;
  notify(text: string): void; switchTo(id: ProjectId): void;
}

const button = (label: string, testid?: string) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn-secondary';
  b.textContent = label;
  if (testid) b.dataset.testid = testid;
  return b;
};

export function openBackupsDialog(deps: BackupsDialogDeps): void {
  const zip = createZipClient();
  const backups = createBackups({
    drive: deps.connection.drive, store: deps.store, zip, hash: sha256Hex, now: () => Date.now(), appVersion: __APP_VERSION__, typstVersion: ENGINE.typstVersion,
    retentionConfirmed: () => getSetting(SETTINGS_KEYS.backupRetentionConfirmed) === 'true', markSafeCopy: id => markSafeCopy(deps.db, id, Date.now()),
  });
  const connected = () => deps.connection.tokens.getToken() !== null;
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-backups';
  dialog.setAttribute('aria-labelledby', 'backups-title');
  dialog.innerHTML = '<div class="dialog-header"><h2 id="backups-title">Backups</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div><div class="dialog-body"></div>';
  const body = dialog.querySelector<HTMLElement>('.dialog-body')!;
  const scopeLabel = document.createElement('label');
  scopeLabel.className = 'settings-field';
  const scope = document.createElement('select');
  scope.dataset.testid = 'backup-scope';
  scope.add(new Option('This project', deps.projectId));
  scope.add(new Option('All projects', 'all'));
  scopeLabel.append('Back up ', scope);
  const create = button('Create backup', 'btn-backup-create');
  const download = button('Download backup', 'btn-backup-download');
  const hint = document.createElement('p');
  hint.className = 'settings-hint';
  const list = document.createElement('ul');
  list.className = 'backup-list';
  body.append(scopeLabel, create, download, hint, list);
  const target = () => (scope.value === 'all' ? 'all' : deps.projectId) as ProjectId | 'all';
  const failed = (err: unknown) => deps.notify(err instanceof DriveAuthError ? MSG.sync['reconnect-needed'] : MSG.sync.error);
  const safeCopies = async () => {
    for (const p of target() === 'all' ? await deps.store.listProjects() : [{ id: deps.projectId }]) await markSafeCopy(deps.db, p.id, Date.now());
  };

  const row = (file: DriveFile) => {
    const li = document.createElement('li');
    li.className = 'backup-row';
    li.dataset.testid = 'backup-row';
    const text = document.createElement('span');
    text.textContent = `${new Date(file.modifiedTime ?? 0).toLocaleString()} · ${formatSize(Number(file.size ?? 0))}`;
    const restore = button('Restore');
    const save = button('Download');
    const remove = button('Delete');
    restore.addEventListener('click', () => void (async () => {
      try {
        const [first] = await backups.restoreBytes(await deps.connection.drive.download(file.id));
        dialog.close();
        if (first) deps.switchTo(first);
      } catch (err) {
        if (err instanceof BackupCorruptError) deps.notify(MSG.backupCorrupt(err.path || file.name));
        else failed(err);
      }
    })());
    save.addEventListener('click', () => void deps.connection.drive.download(file.id).then(bytes => downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), file.name), failed));
    remove.addEventListener('click', () => void backups.remove(file.id).then(refresh, failed));
    li.append(text, restore, save, remove);
    return li;
  };
  const refresh = async () => {
    create.disabled = !connected();
    hint.textContent = connected() ? '' : 'Connect Google Drive above to keep backups there. Download works without it.';
    list.replaceChildren();
    if (connected()) list.append(...(await backups.list(target()).catch(() => [])).map(row));
  };

  create.addEventListener('click', () => void (async () => {
    create.disabled = true;
    try {
      const built = await backups.build(target());
      await backups.upload(target(), built);
      await backups.applyRetention(target());
      deps.notify(MSG.backupCreated);
    } catch (err) {
      failed(err);
    }
    await refresh();
  })());
  download.addEventListener('click', () => void backups.build(target()).then(async built => {
    downloadBlob(new Blob([built.bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), built.name);
    await safeCopies();
  }, () => deps.notify(MSG.openFailed)));
  scope.addEventListener('change', () => void refresh());
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    dialog.remove();
    zip.dispose();
  });
  document.body.append(dialog);
  dialog.showModal();
  void refresh();
}
