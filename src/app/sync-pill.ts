import { MSG } from '../core/messages';
import type { SyncStatus } from '../core/types';

// The sync status pill in the dock (spec §11.4): `MSG.sync[status]`, with the last sync time as its
// tooltip, and in a tab that only follows another one's passes, `MSG.syncOtherTab` as well.
export interface SyncPill { show(status: SyncStatus, lastSyncAt: number | undefined, otherTab: boolean): void; remove(): void }

export function mountSyncPill(host: HTMLElement): SyncPill {
  const pill = document.createElement('span');
  pill.className = 'sync-pill';
  pill.dataset.testid = 'sync-pill';
  // Screen readers hear each new status as it comes (spec §10 Accessibility).
  pill.setAttribute('aria-live', 'polite');
  host.append(pill);
  return {
    show(status, lastSyncAt, otherTab) {
      if (!pill.isConnected) host.append(pill);
      pill.dataset.status = status;
      pill.textContent = MSG.sync[status];
      const last = lastSyncAt ? `Last synced ${new Date(lastSyncAt).toLocaleString()}` : 'Not synced yet';
      pill.title = otherTab ? `${MSG.syncOtherTab} ${last}` : last;
    },
    remove: () => pill.remove(),
  };
}
