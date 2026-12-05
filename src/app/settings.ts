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

export function getSetting(key: string): string | null {
  const store = safeStore();
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

// A lost setting only costs a preference, so a full or blocked store is ignored rather than reported.
export function setSetting(key: string, value: string): void {
  const store = safeStore();
  if (!store) return;
  try {
    store.setItem(key, value);
  } catch {
    return;
  }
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
