import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS } from '../core/constants';
import { MSG } from '../core/messages';
import { isSafariUA, needsBackupReminder, shouldShowSafariNotice } from '../core/notices';
import type { ProjectId } from '../core/types';
import type { MudrakSchema } from '../storage/db';
import { getSafeCopy, markSafeCopy } from '../storage/kv';
import type { ProjectStore } from '../storage/project-store';
import { getSetting, setSetting } from './settings';
import { exposeTestHook } from './test-hook';

// Two gentle notices (spec §8.4). Safari deletes a site's data after 7 days without a visit unless
// storage is persistent, so it says so once a week. A project that changed this week with no copy
// outside this browser gets a reminder in the dock, with a button to the Export dialog.

function showSafariNotice(root: HTMLElement, dismissed: () => void): void {
  const banner = document.createElement('div');
  banner.className = 'banner banner-with-action';
  banner.dataset.testid = 'banner-safari';
  banner.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = MSG.safariEviction;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-secondary';
  button.textContent = 'Got it';
  button.addEventListener('click', () => {
    banner.remove();
    dismissed();
  });
  banner.append(text, button);
  root.prepend(banner);
}

export interface Notices {
  copied(): void;   // the project now has a copy outside this browser: its zip was exported
}

export function startNotices(d: {
  root: HTMLElement | null; db: IDBPDatabase<MudrakSchema> | null; store: ProjectStore | null; projectId: ProjectId | null;
  editing: boolean; notify(text: string, action?: { label: string; run(): void }): void;
}): Notices {
  const { db, projectId } = d;
  const reminder = () => document.querySelector('[data-testid="dock-message"]');
  const copied = () => {
    if (db && projectId) void markSafeCopy(db, projectId, Date.now()).catch(() => undefined);
    // Only the reminder is cleared; any other message in the dock stays.
    if (reminder()?.textContent?.startsWith(MSG.backupReminder)) d.notify('');
  };
  // The e2e tests age the copy time without waiting a week.
  if (db && projectId) exposeTestHook({ setSafeCopy: (at: number) => markSafeCopy(db, projectId, at) });

  const settled = (async () => {
    const now = Date.now();
    const persisted = await globalThis.navigator?.storage?.persisted?.().catch(() => false) ?? false;
    const last = Number(getSetting(SETTINGS_KEYS.safariNoticeAt));
    if (d.root && shouldShowSafariNotice({ isSafari: isSafariUA(navigator.userAgent), persisted, ...(last > 0 ? { lastShownAt: last } : {}), now })) {
      showSafariNotice(d.root, () => setSetting(SETTINGS_KEYS.safariNoticeAt, String(Date.now())));
    }
    if (!db || !d.store || !projectId || !d.editing) return;
    const [project, lastSafeCopyAt] = await Promise.all([d.store.getProject(projectId), getSafeCopy(db, projectId)]);
    if (!project || !needsBackupReminder({ createdAt: project.createdAt, updatedAt: project.updatedAt, ...(lastSafeCopyAt !== undefined ? { lastSafeCopyAt } : {}), now })) return;
    // A gentle reminder never replaces a message that is already in the dock (an engine or storage problem).
    if (reminder()?.textContent) return;
    d.notify(MSG.backupReminder, { label: 'Export', run: () => document.querySelector<HTMLButtonElement>('[data-testid="btn-export"]')?.click() });
  })().catch(() => undefined);
  // Resolves once both notices are decided, shown or not, so an e2e test can assert that nothing appeared.
  exposeTestHook({ noticesSettled: settled });
  return { copied };
}
