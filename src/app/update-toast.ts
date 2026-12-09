import { MSG } from '../core/messages';
import type { BusyTracker } from './busy';

// Reload waits for compiles, imports and sync to finish (spec §8.2).
export async function reloadWhenIdle(busy: BusyTracker, onReload: () => void): Promise<void> {
  await busy.whenIdle();
  onReload();
}

// The "new version" toast: a fixed bar above the page, so the preview can't take its clicks.
export function showUpdateToast(doc: Document, busy: BusyTracker, onReload: () => void): void {
  doc.querySelector('[data-testid="toast-update"]')?.remove();
  const toast = doc.createElement('div');
  toast.className = 'toast';
  toast.dataset.testid = 'toast-update';
  toast.setAttribute('role', 'status');
  toast.append(doc.createTextNode(`${MSG.updateReady} `));
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Reload';
  button.addEventListener('click', () => {
    button.disabled = true;
    void reloadWhenIdle(busy, onReload);
  });
  toast.append(button);
  doc.body.append(toast);
}
