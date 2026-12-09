import { basename, extname } from '../../core/paths';

// Files the editor doesn't edit (spec §7.1, §12.2 item 3). An image is shown only through <img> with
// a blob: URL, never as inline markup, so an SVG's scripts can't run; the URL is revoked when the
// viewer goes. Any other binary shows its size and type, with Download. Names go in as textContent.

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
};

export const isImagePath = (path: string): boolean => Object.hasOwn(IMAGE_TYPES, extname(path));

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function button(label: string, run: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn-secondary';
  b.textContent = label;
  b.addEventListener('click', run);
  return b;
}

// Returns the function that takes the image down and revokes its URL. An SVG is also text, so it
// offers to edit its source.
export function showImage(host: HTMLElement, path: string, content: Blob, opts: { editSource?(): void }): () => void {
  const url = URL.createObjectURL(new Blob([content], { type: IMAGE_TYPES[extname(path)] }));
  const box = document.createElement('div');
  box.className = 'viewer image-viewer';
  box.dataset.testid = 'image-viewer';
  const img = document.createElement('img');
  img.alt = basename(path);
  img.src = url;
  box.append(img);
  if (opts.editSource) box.append(button('Edit source', opts.editSource));
  host.replaceChildren(box);
  return () => {
    box.remove();
    URL.revokeObjectURL(url);
  };
}

export function showBinaryInfo(host: HTMLElement, path: string, content: Blob, onDownload: () => void): void {
  const box = document.createElement('div');
  box.className = 'viewer binary-info';
  box.dataset.testid = 'binary-info';
  const name = document.createElement('p');
  name.className = 'binary-name';
  name.textContent = path;
  const facts = document.createElement('p');
  const ext = extname(path);
  facts.textContent = `${formatSize(content.size)} · ${content.type || (ext ? `.${ext} file` : 'unknown type')}`;
  box.append(name, facts, button('Download', onDownload));
  host.replaceChildren(box);
}
