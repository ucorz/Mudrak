// Images pasted or dropped into the editor (spec §7.2): saved under assets/ and inserted with
// #image("…") at the cursor.

const pad = (n: number) => String(n).padStart(2, '0');

// assets/pasted-YYYYMMDD-HHmmss.<ext>, in local time.
export function pastedImageName(d: Date, ext: string): string {
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `assets/pasted-${day}-${time}.${ext}`;
}

// The image formats Typst renders; anything else isn't taken as an image.
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp' };

export function imageExtension(mime: string): string | null {
  return TYPES[mime] ?? null;
}
