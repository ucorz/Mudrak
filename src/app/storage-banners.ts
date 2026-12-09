import { MSG } from '../core/messages';
import { requestPersistence } from '../storage/usage';

// Storage notices (spec §8.4). When IndexedDB is blocked the page works from memory and says so,
// with a way to the Storage dialog; persistence is asked for once the user has work worth keeping.

export function showStorageBanner(root: HTMLElement, openStorage: () => void): void {
  const banner = document.createElement('div');
  banner.className = 'banner banner-with-action';
  banner.dataset.testid = 'banner-storage';
  banner.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = MSG.storageBlocked;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-secondary';
  button.textContent = 'Storage…';
  button.addEventListener('click', openStorage);
  banner.append(text, button);
  root.prepend(banner);
}

// Asks the browser to keep the projects (navigator.storage.persist()) at most once per page.
// Firefox shows a prompt, so it waits for the user's own work: a project they create or import,
// or their first saved edit.
export function persistenceAsker(enabled: boolean): () => void {
  let asked = !enabled;
  return () => {
    if (asked) return;
    asked = true;
    void requestPersistence().catch(() => false);
  };
}
