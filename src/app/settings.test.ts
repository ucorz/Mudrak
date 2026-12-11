import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJsonSetting, getSetting, removeSetting, safeStore, setJsonSetting, setSetting, watchSetting, type KeyValueStore } from './settings';

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: key => { data.delete(key); },
  };
}

function useStore(store: KeyValueStore): void {
  vi.stubGlobal('window', { localStorage: store });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('settings', () => {
  it('safeStore is null without window or when the write probe fails', () => {
    expect(safeStore()).toBeNull();
    useStore({ getItem: () => null, setItem: () => { throw new Error('denied'); } });
    expect(safeStore()).toBeNull();
  });

  it('getSetting still reads when the store refuses writes (full, or shared and filled by another app)', () => {
    const store = memoryStore();
    store.data.set('k', 'v');
    useStore({ getItem: key => store.getItem(key), setItem: () => { throw new Error('QuotaExceededError'); } });
    expect(getSetting('k')).toBe('v');
  });

  it('getJsonSetting returns the fallback for a missing key', () => {
    useStore(memoryStore());
    expect(getJsonSetting('k', { a: 1 })).toEqual({ a: 1 });
  });

  it('getJsonSetting returns the fallback for invalid JSON', () => {
    const store = memoryStore();
    store.data.set('k', '{bad');
    useStore(store);
    expect(getJsonSetting('k', { a: 1 })).toEqual({ a: 1 });
  });

  it('setJsonSetting then getJsonSetting round-trips', () => {
    useStore(memoryStore());
    setJsonSetting('k', { a: 2, b: [true, 'x'] });
    expect(getJsonSetting('k', { a: 1 })).toEqual({ a: 2, b: [true, 'x'] });
  });

  it('a store whose setItem throws does not make setSetting throw', () => {
    const quotaFull: KeyValueStore = {
      getItem: () => null,
      // The probe write succeeds, as it does in a real browser; the real write then runs out of quota.
      setItem: key => { if (key !== '__storage_probe__') throw new Error('QuotaExceededError'); },
      removeItem: () => {},
    };
    useStore(quotaFull);
    expect(() => setSetting('k', 'v')).not.toThrow();
    useStore({ getItem: () => null, setItem: () => { throw new Error('denied'); } });
    expect(() => setSetting('k', 'v')).not.toThrow();
  });

  it('getSetting never throws and is null without storage', () => {
    expect(getSetting('k')).toBeNull();
    const store = memoryStore();
    store.getItem = () => { throw new Error('denied'); };
    useStore(store);
    expect(getSetting('k')).toBeNull();
  });

  it('removeSetting takes the key away, and does nothing where storage is blocked', () => {
    const store = memoryStore();
    useStore(store);
    setSetting('mudrak:v1:x', 'true');
    removeSetting('mudrak:v1:x');
    expect(store.data.has('mudrak:v1:x')).toBe(false);
    useStore({ getItem: () => null, setItem: () => { throw new Error('denied'); } });
    expect(() => removeSetting('mudrak:v1:x')).not.toThrow();
  });

  it('watchSetting hears this page set and remove that key, until it stops', () => {
    useStore(memoryStore());
    const heard: string[] = [];
    const stop = watchSetting('mudrak:v1:x', () => heard.push(getSetting('mudrak:v1:x') ?? 'gone'));
    setSetting('mudrak:v1:x', 'a');
    setSetting('mudrak:v1:y', 'b');
    removeSetting('mudrak:v1:x');
    stop();
    setSetting('mudrak:v1:x', 'c');
    expect(heard).toEqual(['a', 'gone']);
  });
});
