import { FONT_PACKS, type FontPack, installedPacks } from '../../core/font-packs';
import { isStorageFull } from '../../storage/errors';
import type { FontStore } from '../../storage/fonts';
import type { BusyTracker } from '../busy';
import { formatSize } from '../editor/viewers';

// The Fonts dialog (spec §6.3): the open project's font files, and each optional font pack with its
// size and Download or Remove. A pack is fetched only from here, when the user asks, from the site's
// font-packs/ folder (never in the service worker's lists), and kept in IndexedDB for every project.
// Loaded on first use, with the download code.

export interface FontsDialogDeps {
  packs: FontStore;
  base: string;                                              // the site's base URL (import.meta.env.BASE_URL)
  projectFonts(): Promise<{ path: string; size: number }[]>; // the open project's font files
  reopen(): Promise<void>;                                   // opens the project in the engine again
  notify(text: string): void;
  busy?: Pick<BusyTracker, 'begin'>;                         // a reload waits for a download (spec §8.2)
}

const total = (pack: FontPack) => pack.files.reduce((sum, f) => sum + f.bytes, 0);

// Fetches a pack file by file, checks each against its size and stores it. A failure removes whatever
// of the pack was stored, so a pack is either whole or absent.
export async function downloadPack(pack: FontPack, deps: {
  fetch: typeof fetch; packs: FontStore; base: string; onProgress(loaded: number, total: number): void;
}): Promise<void> {
  let loaded = 0;
  try {
    for (const { file, bytes } of pack.files) {
      // Unbound: browsers throw "Illegal invocation" when fetch is called as a method of another object.
      const get = deps.fetch;
      const res = await get(`${deps.base}font-packs/${file}`);
      if (!res.ok || !res.body) throw new Error(`${file} could not be downloaded (HTTP ${res.status}).`);
      const chunks: Uint8Array[] = [];
      const reader = res.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        chunks.push(part.value);
        loaded += part.value.byteLength;
        deps.onProgress(loaded, total(pack));
      }
      const blob = new Blob(chunks as BlobPart[]);
      if (blob.size !== bytes) throw new Error(`${file} arrived with ${blob.size} bytes instead of ${bytes}.`);
      await deps.packs.putPackFile(pack.id, file, blob);
    }
  } catch (err) {
    await deps.packs.removePack(pack.id).catch(() => undefined);
    throw err;
  }
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

export function mountFontsDialog(deps: FontsDialogDeps): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-fonts';
  dialog.setAttribute('aria-labelledby', 'fonts-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="fonts-title">Fonts</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body"><h3 class="fonts-heading">This project</h3><ul class="fonts-list" data-own></ul>' +
    '<h3 class="fonts-heading">Font packs</h3><p class="settings-hint">A pack is downloaded only when you choose Download, ' +
    'then kept in this browser for every project.</p><ul class="fonts-list" data-packs></ul>' +
    '<p class="fonts-status" role="status"></p><progress class="fonts-progress" max="1" value="0" aria-label="Download progress" hidden></progress>' +
    '<p class="fonts-bytes settings-hint"></p></div>' +
    '<div class="dialog-footer"><button type="button" class="btn-primary" data-close>Close</button></div>';
  document.body.append(dialog);
  const own = dialog.querySelector<HTMLElement>('[data-own]');
  const list = dialog.querySelector<HTMLElement>('[data-packs]');
  const status = dialog.querySelector<HTMLElement>('.fonts-status');
  const progress = dialog.querySelector<HTMLProgressElement>('.fonts-progress');
  // The byte count changes with every chunk, so it isn't in the live status line, which speaks only
  // when a download starts and ends.
  const bytes = dialog.querySelector<HTMLElement>('.fonts-bytes');
  let busy = false;
  const say = (text: string) => { if (status) status.textContent = text; };
  const reason = (err: unknown) => (isStorageFull(err) ? 'The browser storage is full.' : err instanceof Error ? err.message : String(err));
  const failed = (what: string) => (err: unknown) => {
    say('');
    deps.notify(`${what} ${reason(err)}`);
  };

  async function render(): Promise<void> {
    const [fonts, stored] = await Promise.all([deps.projectFonts(), deps.packs.listPacks()]);
    own?.replaceChildren(...(fonts.length > 0
      ? fonts.map(f => {
        const row = element('li', 'fonts-row');
        row.append(element('span', 'fonts-name', f.path), element('span', 'fonts-size', formatSize(f.size)));
        return row;
      })
      : [element('li', 'fonts-row settings-hint', 'No font files. Add .ttf, .otf or .ttc files to the project to use them.')]));
    const installed = new Set(installedPacks(stored).map(p => p.id));
    list?.replaceChildren(...FONT_PACKS.map(pack => {
      const row = element('li', 'fonts-row');
      row.dataset.testid = `font-pack-${pack.id}`;
      const has = installed.has(pack.id);
      const button = element('button', 'btn-secondary', has ? 'Remove' : 'Download');
      button.type = 'button';
      button.setAttribute('aria-label', `${has ? 'Remove' : 'Download'} ${pack.name}`);
      button.disabled = busy;
      button.addEventListener('click', () => void (has ? remove(pack) : download(pack)));
      row.append(element('span', 'fonts-name', pack.name), element('span', 'fonts-size', formatSize(total(pack))),
        element('span', 'fonts-state', has ? 'Downloaded' : 'Not downloaded'), button);
      return row;
    }));
  }
  // One change at a time; the project opens again in the engine afterwards, so the fonts take effect.
  async function change(work: () => Promise<void>, failure: string): Promise<void> {
    if (busy) return;
    busy = true;
    const end = deps.busy?.begin('import');
    await render().catch(() => undefined);
    try {
      await work();
      await deps.reopen().catch(failed('The fonts changed, but the project could not be opened again: reload the page.'));
    } catch (err) {
      failed(failure)(err);
    } finally {
      end?.();
      busy = false;
      if (progress) progress.hidden = true;
      if (bytes) bytes.textContent = '';
      await render().catch(failed('The fonts could not be listed.'));
    }
  }
  const download = (pack: FontPack) => change(async () => {
    if (progress) {
      progress.value = 0;
      progress.hidden = false;
    }
    say(`Downloading ${pack.name} (${formatSize(total(pack))})…`);
    await downloadPack(pack, {
      fetch, packs: deps.packs, base: deps.base,
      onProgress(loaded, size) {
        if (progress) progress.value = loaded / size;
        if (bytes) bytes.textContent = `${formatSize(loaded)} of ${formatSize(size)}`;
      },
    });
    say(`${pack.name}: downloaded.`);
  }, 'Font pack download failed.');
  const remove = (pack: FontPack) => change(async () => {
    await deps.packs.removePack(pack.id);
    say(`${pack.name}: removed.`);
  }, 'The font pack could not be removed.');

  for (const close of dialog.querySelectorAll('[data-close]')) close.addEventListener('click', () => dialog.close());
  return {
    open() {
      if (!busy) say('');
      void render().catch(failed('The fonts could not be listed.'));
      if (!dialog.open) dialog.showModal();
    },
  };
}
