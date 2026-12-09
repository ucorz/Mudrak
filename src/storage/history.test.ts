import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { HISTORY } from '../core/constants';
import { openMudrakDb } from './db';
import { listVersions, pruneHistory, saveVersion, shouldSaveInterval } from './history';

// Local history (spec §9.3): a version at most every 2 minutes while editing, 50 versions or 30 days
// per file.
const DAY = 86_400_000;
const version = (fileId: string, createdAt: number, text = `v${createdAt}`) =>
  ({ projectId: 'p', fileId, path: `${fileId}.typ`, reason: 'interval' as const, sha256: String(createdAt), text, createdAt });

describe('shouldSaveInterval', () => {
  it('saves the first version, then waits two minutes', () => {
    expect(shouldSaveInterval(undefined, 0)).toBe(true);
    expect(shouldSaveInterval(0, 119999)).toBe(false);
    expect(shouldSaveInterval(0, 120000)).toBe(true);
  });
});

describe('versions', () => {
  it('lists a file’s versions newest first', async () => {
    const db = await openMudrakDb(`mudrak-history-${Math.random()}`);
    await saveVersion(db, version('a', 10));
    await saveVersion(db, version('a', 30));
    await saveVersion(db, version('b', 20));
    await saveVersion(db, version('a', 20));
    const listed = await listVersions(db, 'a');
    expect(listed.map(v => v.createdAt)).toEqual([30, 20, 10]);
    expect(new Set(listed.map(v => v.id)).size).toBe(3);
  });

  it('pruning keeps the newest 50 for a file and drops entries older than 30 days', async () => {
    const db = await openMudrakDb(`mudrak-history-${Math.random()}`);
    const now = 100 * DAY;
    for (let i = 0; i < 55; i++) await saveVersion(db, version('a', now - i * 1000));
    await saveVersion(db, version('b', now - HISTORY.maxAgeDays * DAY - 1));
    await saveVersion(db, version('b', now - HISTORY.maxAgeDays * DAY + 1));
    expect(await pruneHistory(db, now)).toBe(6);
    const a = await listVersions(db, 'a');
    expect(a).toHaveLength(HISTORY.maxPerFile);
    expect(a[0].createdAt).toBe(now);
    expect(a[a.length - 1].createdAt).toBe(now - 49 * 1000);
    expect((await listVersions(db, 'b')).map(v => v.createdAt)).toEqual([now - HISTORY.maxAgeDays * DAY + 1]);
  });
});
