// A reader for the tar archives of Typst packages (spec §6.4). Pure: it only finds the regular files
// and judges their paths. Nothing is written anywhere from here.

export interface TarEntry { path: string; bytes: Uint8Array }
export interface PackageScan { imports: string[]; unpackedBytes: number; unsafe: string[] }

const BLOCK = 512;
const decoder = new TextDecoder();

// False if empty, absolute, has a '..' or an empty segment, or has a backslash or NUL. The entries'
// paths become file names in the engine, so nothing may climb out of the package folder.
export function isSafeTarPath(path: string): boolean {
  if (path === '' || path.startsWith('/') || path.includes('\\') || path.includes('\0')) return false;
  return path.split('/').every(segment => segment !== '' && segment !== '..' && segment !== '.');
}

// Strips leading './'; null for '', '.', or an unsafe path.
export function normalizeTarPath(raw: string): string | null {
  let path = raw;
  while (path.startsWith('./')) path = path.slice(2);
  return isSafeTarPath(path) ? path : null;
}

// The names tar writes for the archive itself; they are skipped. "/" is not one of them.
function isRootName(raw: string): boolean {
  return /^(\.\/)*\.?$/.test(raw) && raw !== '';
}

function text(block: Uint8Array, from: number, to: number): string {
  const field = block.subarray(from, to);
  const end = field.indexOf(0);
  return decoder.decode(end < 0 ? field : field.subarray(0, end));
}

// Sizes are plain octal. A sign, a base-256 value or anything else would let a crafted archive move
// the reader backwards or hide a file's data as headers, so the archive is refused.
function size(block: Uint8Array): number {
  const digits = text(block, 124, 136).trim();
  if (!/^[0-7]+$/.test(digits)) throw new Error('The package is not a valid tar archive.');
  return Number.parseInt(digits, 8);
}

// A pax record is "<length> <key>=<value>\n". Only `path` matters here; records are split by line,
// which is enough for paths. Every path is returned, so none can hide behind a later one.
function paxPaths(body: Uint8Array): string[] {
  const paths: string[] = [];
  for (const line of decoder.decode(body).split('\n')) {
    const match = /^\d+ path=(.*)$/s.exec(line);
    if (match) paths.push(match[1]);
  }
  return paths;
}

// Every path an entry is known by is judged: its header name and each long-name or pax record before
// it. A member with more than one path record is refused, as is any path that fails isSafeTarPath.
export function readTar(tar: Uint8Array): { entries: TarEntry[]; unsafe: string[] } {
  const entries: TarEntry[] = [];
  const unsafe: string[] = [];
  let records: string[] = [];
  let at = 0;
  while (at + BLOCK <= tar.length) {
    const header = tar.subarray(at, at + BLOCK);
    if (header.every(byte => byte === 0)) break;
    const length = size(header);
    const type = header[156];
    const start = at + BLOCK;
    const end = start + length;
    if (end > tar.length) break;   // a truncated archive: what was read is all there is
    at = start + Math.ceil(length / BLOCK) * BLOCK;   // always moves forward: BLOCK > 0 and length >= 0
    const body = tar.subarray(start, end);

    // 'L': GNU long name. Not cut at a NUL: a NUL inside the path makes it unsafe.
    if (type === 0x4c) { records.push(decoder.decode(body).replace(/\0+$/, '')); continue; }
    if (type === 0x78) { records.push(...paxPaths(body)); continue; }   // 'x': pax, for the next entry
    if (type === 0x67) continue;                                         // 'g': global pax, ignored

    let raw = text(header, 0, 100);
    if (text(header, 257, 262) === 'ustar') {
      const prefix = text(header, 345, 500);
      if (prefix) raw = `${prefix}/${raw}`;
    }
    const named = records;
    records = [];
    const isDir = type === 0x35;
    const strip = (path: string) => (isDir ? path.replace(/(.)\/$/s, '$1') : path);
    // The engine's untar reads the header name and ignores long-name and pax records, so the header
    // name is always judged. Writers keep the first 100 bytes of a long path there, so when it is the
    // start of the record's path, a cut at a '/' (leaving '/' or '/.' at the end) is forgiven.
    const cut = named.length > 0 && named[named.length - 1].startsWith(raw);
    const judged = [cut ? raw.replace(/\/\.?$/, '') : raw, ...named].map(strip);
    const bad = named.length > 1 ? judged : judged.filter(path => !isRootName(path) && normalizeTarPath(path) === null);
    if (bad.length > 0) { unsafe.push(...bad); continue; }

    const regular = type === 0x30 || type === 0;   // '0' or NUL; directories, links and the rest are not files
    const path = normalizeTarPath(named.length > 0 ? named[0] : raw);
    if (regular && path !== null) entries.push({ path, bytes: body.slice() });
  }
  return { entries, unsafe };
}
