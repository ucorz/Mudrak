import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openMudrakDb } from './db';
import { getKv, getSafeCopy, markSafeCopy, setKv } from './kv';

describe('kv', () => {
  it('round-trips a value, and returns undefined for a missing key', async () => {
    const db = await openMudrakDb(`kv-${crypto.randomUUID()}`);
    expect(await getKv(db, 'a')).toBeUndefined();
    await setKv(db, 'a', { n: 1 });
    expect(await getKv<{ n: number }>(db, 'a')).toEqual({ n: 1 });
  });

  it('keeps the time of the last safe copy per project', async () => {
    const db = await openMudrakDb(`kv-${crypto.randomUUID()}`);
    expect(await getSafeCopy(db, 'p1')).toBeUndefined();
    await markSafeCopy(db, 'p1', 1234);
    expect(await getSafeCopy(db, 'p1')).toBe(1234);
    expect(await getSafeCopy(db, 'p2')).toBeUndefined();
    expect(await getKv(db, 'safeCopy:p1')).toBe(1234);
  });
});
