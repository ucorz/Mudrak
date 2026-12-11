export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

// localStorage can exist and still refuse writes (Safari private mode, blocked site data), so probe it.
export function safeStore(): KeyValueStore | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const probe = '__storage_probe__';
    window.localStorage.setItem(probe, probe);
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

// Reads skip the write probe: a store that refuses writes (full, perhaps filled by another app on the
// same origin) still returns what it holds, such as the project opened last.
function readableStore(): KeyValueStore | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

export function getSetting(key: string): string | null {
  const store = readableStore();
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

// Parts of this page that show a setting hear when this page changes it (the Sync tab and the
// Google Client ID in Settings, M5-T04). Other tabs' changes aren't heard.
const watchers = new Map<string, Set<() => void>>();
export function watchSetting(key: string, cb: () => void): () => void {
  const set = watchers.get(key) ?? new Set();
  watchers.set(key, set);
  set.add(cb);
  return () => { set.delete(cb); };
}
const changed = (key: string) => { for (const cb of watchers.get(key) ?? []) cb(); };

// A lost setting only costs a preference, so a full or blocked store is ignored rather than reported.
export function setSetting(key: string, value: string): void {
  const store = safeStore();
  if (!store) return;
  try {
    store.setItem(key, value);
  } catch {
    return;
  }
  changed(key);
}

export function removeSetting(key: string): void {
  const store = readableStore();
  try {
    store?.removeItem?.(key);
  } catch {
    return;
  }
  changed(key);
}

export function getJsonSetting<T>(key: string, fallback: T): T {
  const raw = getSetting(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setJsonSetting(key: string, value: unknown): void {
  setSetting(key, JSON.stringify(value));
}
