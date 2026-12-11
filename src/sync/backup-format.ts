// Snapshot backups (spec §11.5), the parts that need no Drive and no storage: names, retention, and
// the check that every file a backup lists is there with its hash.

export interface BackupJson { app: 'Mudrak'; appVersion: string; typstVersion: string; createdAt: string; files: { path: string; sha256: string; size: number }[] }

const two = (n: number) => String(n).padStart(2, '0');

// UTC, with hyphens for the colons file systems refuse: 'backup-<slug>-2026-12-05T14-30-00Z.zip'.
export function backupFileName(slug: string, d: Date): string {
  return `backup-${slug}-${d.toISOString().slice(0, 19).replace(/:/g, '-')}Z.zip`;
}

// The local date, as the user would write it: '<name> (restored 2026-12-05)'.
export function restoredName(name: string, d: Date): string {
  return `${name} (restored ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())})`;
}

export function backupsToTrash(list: { id: string; createdTime: string }[], keep: number): string[] {
  return [...list].sort((a, b) => b.createdTime.localeCompare(a.createdTime)).slice(keep).map(b => b.id);
}

function parse(bytes: Uint8Array | undefined): BackupJson | null {
  if (!bytes) return null;
  try {
    const json = JSON.parse(new TextDecoder().decode(bytes)) as Partial<BackupJson> | null;
    return json?.app === 'Mudrak' && Array.isArray(json.files) ? (json as BackupJson) : null;
  } catch {
    return null;
  }
}

// Every file backup.json lists must be there with the same SHA-256; files it doesn't list are left
// out of a restore, so they need no check.
export async function verifyBackup(files: { path: string; bytes: Uint8Array }[], hash: (b: Uint8Array) => Promise<string>):
  Promise<{ ok: true; json: BackupJson } | { ok: false; reason: 'no-manifest' | 'missing-file' | 'hash-mismatch'; path?: string }> {
  const byPath = new Map(files.map(f => [f.path, f.bytes]));
  const json = parse(byPath.get('backup.json'));
  if (!json) return { ok: false, reason: 'no-manifest' };
  for (const listed of json.files) {
    const bytes = byPath.get(listed.path);
    if (!bytes) return { ok: false, reason: 'missing-file', path: listed.path };
    if ((await hash(bytes)).toLowerCase() !== listed.sha256.toLowerCase()) return { ok: false, reason: 'hash-mismatch', path: listed.path };
  }
  return { ok: true, json };
}
