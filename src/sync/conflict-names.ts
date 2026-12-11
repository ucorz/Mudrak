import { basename, dirname, extname } from '../core/paths';

// Keep Both's name for Drive's version (spec §11.4): `<name> (Drive copy YYYY-MM-DD HHmm).<ext>`, in
// this device's local time. Only the last extension stays at the end (`c.tar (…).gz`).
export function driveCopyName(path: string, d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`;
  const name = basename(path);
  // extname gives the extension in lowercase; the name keeps it as written.
  const ext = extname(path) ? name.slice(name.lastIndexOf('.') + 1) : '';
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  const dir = dirname(path);
  return `${dir ? `${dir}/` : ''}${stem} (Drive copy ${stamp})${ext ? `.${ext}` : ''}`;
}
