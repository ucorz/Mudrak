// Downloads (spec §6.8, §12.2 item 3): always an <a download> with an object URL that is revoked
// afterwards. The app never navigates to a blob: or data: URL, which would run as the app.

// Letters and digits of any script, joined by single hyphens; accents are dropped where they
// decompose ("Ä" becomes "a").
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'document';
}

// The URL outlives the click briefly, because some browsers start reading it after the event.
const REVOKE_AFTER_MS = 1000;

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
