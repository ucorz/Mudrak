import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { backupFileName, backupsToTrash, restoredName, verifyBackup } from './backup-format';

const utf8 = (s: string) => new TextEncoder().encode(s);
const hash = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function backup(files: Record<string, string>) {
  const entries = Object.entries(files).map(([path, text]) => ({ path, bytes: utf8(text) }));
  const json = { app: 'Mudrak', appVersion: '0.5.0', typstVersion: '0.14.2', createdAt: '2026-12-05T14:30:00.000Z', files: await Promise.all(entries.map(async e => ({ path: e.path, sha256: await hash(e.bytes), size: e.bytes.length }))) };
  return [...entries, { path: 'backup.json', bytes: utf8(JSON.stringify(json)) }];
}

describe('backup names', () => {
  it('backupFileName uses UTC time without colons', () => {
    expect(backupFileName('academic-paper', new Date(Date.UTC(2026, 11, 5, 14, 30, 0)))).toBe('backup-academic-paper-2026-12-05T14-30-00Z.zip');
    expect(backupFileName('all', new Date(Date.UTC(2027, 0, 2, 3, 4, 5)))).toBe('backup-all-2027-01-02T03-04-05Z.zip');
  });

  it('restoredName uses the local date', () => {
    expect(restoredName('Thesis', new Date(2026, 11, 5))).toBe('Thesis (restored 2026-12-05)');
  });
});

describe('backupsToTrash', () => {
  it('gives the ids beyond the newest `keep`', () => {
    const list = Array.from({ length: 22 }, (_, i) => ({ id: `b${i}`, createdTime: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }));
    expect(backupsToTrash([...list].reverse(), 20).sort()).toEqual(['b0', 'b1']);
    expect(backupsToTrash(list.slice(0, 5), 20)).toEqual([]);
  });
});

describe('verifyBackup', () => {
  it('a good set is ok', async () => {
    const result = await verifyBackup(await backup({ 'main.typ': '= Hi', 'a/b.typ': 'B' }), hash);
    expect(result.ok && result.json.files.map(f => f.path)).toEqual(['main.typ', 'a/b.typ']);
  });

  it('a changed byte gives hash-mismatch with its path', async () => {
    const files = await backup({ 'main.typ': '= Hi', 'a/b.typ': 'B' });
    files[1] = { path: 'a/b.typ', bytes: utf8('C') };
    expect(await verifyBackup(files, hash)).toEqual({ ok: false, reason: 'hash-mismatch', path: 'a/b.typ' });
  });

  it('a missing file gives missing-file', async () => {
    const files = (await backup({ 'main.typ': '= Hi', 'a/b.typ': 'B' })).filter(f => f.path !== 'main.typ');
    expect(await verifyBackup(files, hash)).toEqual({ ok: false, reason: 'missing-file', path: 'main.typ' });
  });

  it('no backup.json, or one that is not a Mudrak backup, gives no-manifest', async () => {
    const files = await backup({ 'main.typ': '= Hi' });
    expect(await verifyBackup(files.filter(f => f.path !== 'backup.json'), hash)).toEqual({ ok: false, reason: 'no-manifest' });
    expect(await verifyBackup([...files.slice(0, 1), { path: 'backup.json', bytes: utf8('{"app":"Other"}') }], hash)).toEqual({ ok: false, reason: 'no-manifest' });
    expect(await verifyBackup([...files.slice(0, 1), { path: 'backup.json', bytes: utf8('not json') }], hash)).toEqual({ ok: false, reason: 'no-manifest' });
  });
});
