import type { IDBPDatabase } from 'idb';
import { buildManifest } from '../../core/manifest';
import { createZipClient } from '../../import/zip-client';
import type { MudrakSchema } from '../../storage/db';
import type { ProjectStore } from '../../storage/project-store';
import { markSafeCopy } from '../../storage/kv';
import { estimateUsage, mudrakShare } from '../../storage/usage';
import { downloadBlob, slugify } from '../download';
import { formatSize } from '../editor/viewers';

// The Storage dialog (spec §8.4, §12.4): the origin's usage (every ucorz app shares it), Mudrak's
// own share, whether storage is persistent, and two actions: Empty trash, and Export all projects
// as one zip with a folder per project.

export function mountStorageDialog(opts: {
  db: IDBPDatabase<MudrakSchema>; store: ProjectStore; inMemory: boolean; notify(text: string): void;
  canEmptyTrash?(): boolean;   // false in a read-only tab: emptying Trash there would break the editing tab's Undo
}): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-storage';
  dialog.setAttribute('aria-labelledby', 'storage-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="storage-title">Storage</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body"><p class="storage-origin"></p><p class="storage-share"></p><p class="storage-persistent"></p></div>' +
    '<div class="dialog-footer"><button type="button" class="btn-secondary" data-empty>Empty trash</button>' +
    '<button type="button" class="btn-primary" data-export>Export all projects</button></div>';
  document.body.append(dialog);
  const line = (selector: string, text: string) => {
    const el = dialog.querySelector(selector);
    if (el) el.textContent = text;
  };
  const failed = (err: unknown) => opts.notify(err instanceof Error ? err.message : String(err));

  async function refresh(): Promise<void> {
    const [usage, share, persisted] = await Promise.all([
      estimateUsage(), mudrakShare(opts.db), globalThis.navigator?.storage?.persisted?.() ?? Promise.resolve(false),
    ]);
    line('.storage-origin', usage ? `This site: ${formatSize(usage.usage)} of ${formatSize(usage.quota)}, shared by every ucorz app.` : 'This site: the browser gives no estimate.');
    line('.storage-share', `Mudrak: ${formatSize(share)}${opts.inMemory ? ' (in memory only)' : ''}.`);
    line('.storage-persistent', `Persistent: ${persisted ? 'yes' : 'no'}${persisted ? '' : ' (the browser may clear it when space runs low)'}.`);
  }

  // One folder per project, named after its slug (a repeated slug gets -2, -3…), each with its
  // own .typst-manifest.json.
  async function exportAll(): Promise<void> {
    const encoder = new TextEncoder();
    const entries: { path: string; bytes: Uint8Array }[] = [];
    const used = new Set<string>();
    for (const project of await opts.store.listProjects()) {
      let folder = slugify(project.name);
      for (let n = 2; used.has(folder); n++) folder = `${slugify(project.name)}-${n}`;
      used.add(folder);
      const files = await opts.store.listFiles(project.id);
      for (const f of files) {
        const bytes = f.text !== undefined ? encoder.encode(f.text) : new Uint8Array(await (f.blob ?? new Blob([])).arrayBuffer());
        entries.push({ path: `${folder}/${f.path}`, bytes });
      }
      const manifest = buildManifest(project, files, __APP_VERSION__);
      entries.push({ path: `${folder}/.typst-manifest.json`, bytes: encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`) });
    }
    const zip = createZipClient();
    try {
      const bytes = await zip.create(entries);
      downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'mudrak-projects.zip');
      const now = Date.now();
      await Promise.all((await opts.store.listProjects()).map(p => markSafeCopy(opts.db, p.id, now)));
    } finally {
      zip.dispose();
    }
  }

  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-export]')?.addEventListener('click', () => void exportAll().catch(failed));
  // Everything in Trash, whatever its age.
  dialog.querySelector('[data-empty]')?.addEventListener('click', () => void opts.store.purgeExpired(Number.POSITIVE_INFINITY)
    .then(count => {
      opts.notify(count === 1 ? '1 item deleted from Trash.' : `${count} items deleted from Trash.`);
      return refresh();
    })
    .catch(failed));
  return {
    open() {
      const empty = dialog.querySelector<HTMLElement>('[data-empty]');
      if (empty) empty.hidden = !(opts.canEmptyTrash?.() ?? true);
      void refresh().catch(failed);
      if (!dialog.open) dialog.showModal();
    },
  };
}
