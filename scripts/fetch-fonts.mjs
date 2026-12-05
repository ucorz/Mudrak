// Downloads Typst's default text fonts from typst-assets, at the tag that matches the engine, into
// public/fonts/. scripts/fonts.lock.json pins each file's SHA-256: a plain run fails if any download
// differs from the lock, and `--update` rewrites the lock (only when the engine tag changes).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ENGINE, FONT_FILES } from '../src/core/constants.ts';

const LOCK = 'scripts/fonts.lock.json';
const DIR = 'public/fonts';
const BASE = `https://raw.githubusercontent.com/typst/typst-assets/${ENGINE.assetsTag}/files/fonts/`;
const update = process.argv.includes('--update');

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function readLock() {
  if (!existsSync(LOCK)) throw new Error(`${LOCK} is missing; run with --update to create it`);
  const lock = JSON.parse(readFileSync(LOCK, 'utf8'));
  if (lock.tag !== ENGINE.assetsTag) {
    throw new Error(`${LOCK} is for ${lock.tag}, but the engine uses ${ENGINE.assetsTag}; run with --update`);
  }
  return lock;
}

const lock = update ? null : readLock();
mkdirSync(DIR, { recursive: true });
const files = {};
const mismatches = [];
for (const file of FONT_FILES) {
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status} from ${BASE}${file}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const hash = sha256(bytes);
  if (lock && lock.files[file] !== hash) {
    mismatches.push(`${file}: got ${hash}, lock has ${lock.files[file]}`);
    continue;
  }
  writeFileSync(`${DIR}/${file}`, bytes);
  files[file] = hash;
  console.log(`${file}  ${bytes.length} bytes  ${hash.slice(0, 12)}`);
}
if (mismatches.length > 0) {
  console.error(`fetch-fonts: ${mismatches.length} file(s) differ from ${LOCK}:\n${mismatches.join('\n')}`);
  process.exit(1);
}
if (update) {
  writeFileSync(LOCK, `${JSON.stringify({ tag: ENGINE.assetsTag, files }, null, 2)}\n`);
  console.log(`wrote ${LOCK}`);
}
