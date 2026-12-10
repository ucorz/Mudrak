import { SETTINGS_KEYS } from '../core/constants';
import { MSG } from '../core/messages';
import type { ProjectId } from '../core/types';
import { acquireProjectLock, type ProjectLock } from '../storage/locks';
import type { ProjectStore } from '../storage/project-store';
import { setSetting } from './settings';

// One editing tab per project (spec §8.5). A tab that can't get the project's lock opens it
// read-only, with a banner and "Edit here instead". That button reloads this tab with a note in its
// own sessionStorage, and the reloaded page steals the lock before it reads the project; the tab
// that loses it saves its last keystrokes, says so on the channel, and reloads read-only. The new
// tab waits for that word (or 2 s) so it reads the latest files. Taking over at boot means two
// reloading tabs never race for the lock.

const STEAL_KEY = 'mudrak:steal';
const SAVE_WAIT_MS = 2000;

// The tab's own sessionStorage, or null where the browser refuses it. Also keeps the launch record (M4 review).
export function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export type EarlyLock = { projectId: ProjectId; lock: ProjectLock } | null;

// Before the project is read. `saved` resolves when the old holder has saved.
export async function stealIfAsked(saved: Promise<void>): Promise<EarlyLock> {
  const store = tabStorage();
  const projectId = store?.getItem(STEAL_KEY);
  store?.removeItem(STEAL_KEY);
  if (!projectId) return null;
  const lock = await acquireProjectLock(projectId, { steal: true });
  await Promise.race([saved, new Promise(resolve => setTimeout(resolve, SAVE_WAIT_MS))]);
  return { projectId, lock };
}

export async function takeProjectLock(projectId: ProjectId | null, early: EarlyLock): Promise<ProjectLock | null> {
  if (early && early.projectId === projectId) return early.lock;
  early?.lock.release();
  return projectId === null ? null : acquireProjectLock(projectId);
}

export function showOtherTabBanner(root: HTMLElement, projectId: ProjectId): void {
  const banner = document.createElement('div');
  banner.className = 'banner banner-with-action';
  banner.dataset.testid = 'banner-other-tab';
  banner.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = MSG.otherTab;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-secondary';
  button.textContent = 'Edit here instead';
  button.addEventListener('click', () => {
    // The reloaded page opens the project named in the shared setting, so it must name this one.
    setSetting(SETTINGS_KEYS.currentProject, projectId);
    tabStorage()?.setItem(STEAL_KEY, projectId);
    location.reload();
  });
  banner.append(text, button);
  root.prepend(banner);
}

// The store, telling other tabs (through the BroadcastChannel) whenever a project is created,
// renamed, duplicated, trashed, restored or purged, so their project lists stay fresh.
export function withProjectEvents(store: ProjectStore, changed: () => void): ProjectStore {
  const after = <T>(work: Promise<T>): Promise<T> => work.then(result => {
    changed();
    return result;
  });
  return {
    ...store,
    createProject: input => after(store.createProject(input)),
    updateProject: (id, patch) => after(store.updateProject(id, patch)),
    duplicateProject: (id, name) => after(store.duplicateProject(id, name)),
    trashProject: id => after(store.trashProject(id)),
    restoreProject: id => after(store.restoreProject(id)),
    purgeProject: id => after(store.purgeProject(id)),
  };
}
