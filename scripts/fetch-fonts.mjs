// Downloads Typst's default text fonts from typst-assets, at the tag that matches the engine, into
// public/fonts/. scripts/fonts.lock.json pins each file's SHA-256: a plain run fails if any download
// differs from the lock, and `--update` rewrites the lock (only when the engine tag changes).
//
// With `--packs` it downloads the optional font packs (spec §6.3) and their licences into
// public/font-packs/ instead. Each font must have exactly the size FONT_PACKS gives; the lock's
// `packs` section pins their SHA-256 the same way. Each mode keeps the other's part of the lock.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ENGINE, FONT_FILES } from '../src/core/constants.ts';
import { FONT_PACKS } from '../src/core/font-packs.ts';

const LOCK = 'scripts/fonts.lock.json';
const update = process.argv.includes('--update');
const packs = process.argv.includes('--packs');

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// The tagged sources of the packs and their licences (all SIL OFL 1.1).
const NOTO_SANS = 'https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/';
const NOTO_SERIF = 'https://raw.githubusercontent.com/notofonts/noto-cjk/Serif2.003/';
const NOTO_EMOJI = 'https://raw.githubusercontent.com/googlefonts/noto-emoji/v2.051/';
const PACK_SOURCES = {
  'NotoSansSC-Regular.otf': `${NOTO_SANS}Sans/SubsetOTF/SC/NotoSansSC-Regular.otf`,
  'NotoSerifSC-Regular.otf': `${NOTO_SERIF}Serif/SubsetOTF/SC/NotoSerifSC-Regular.otf`,
  'NotoColorEmoji.ttf': `${NOTO_EMOJI}fonts/NotoColorEmoji.ttf`,
  'LICENSES/OFL-NotoSansCJK.txt': `${NOTO_SANS}LICENSE`,
  'LICENSES/OFL-NotoSerifCJK.txt': `${NOTO_SERIF}Serif/LICENSE`,
  'LICENSES/OFL-NotoColorEmoji.txt': `${NOTO_EMOJI}fonts/LICENSE`,
};
const PACK_BYTES = new Map(FONT_PACKS.flatMap(p => p.files.map(f => [f.file, f.bytes])));

function readLock() {
  if (!existsSync(LOCK)) throw new Error(`${LOCK} is missing; run with --update to create it`);
  const lock = JSON.parse(readFileSync(LOCK, 'utf8'));
  if (lock.tag !== ENGINE.assetsTag) {
    throw new Error(`${LOCK} is for ${lock.tag}, but the engine uses ${ENGINE.assetsTag}; run with --update`);
  }
  return lock;
}

const old = existsSync(LOCK) ? JSON.parse(readFileSync(LOCK, 'utf8')) : {};
const lock = update ? null : readLock();
const dir = packs ? 'public/font-packs' : 'public/fonts';
const sources = packs
  ? Object.entries(PACK_SOURCES)
  : FONT_FILES.map(file => [file, `https://raw.githubusercontent.com/typst/typst-assets/${ENGINE.assetsTag}/files/fonts/${file}`]);
const pinned = lock ? (packs ? lock.packs ?? {} : lock.files) : null;
mkdirSync(packs ? `${dir}/LICENSES` : dir, { recursive: true });
const files = {};
const mismatches = [];
for (const [file, url] of sources) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status} from ${url}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const hash = sha256(bytes);
  const expected = PACK_BYTES.get(file);
  if (packs && expected !== undefined && bytes.length !== expected) {
    mismatches.push(`${file}: got ${bytes.length} bytes from ${url}, FONT_PACKS has ${expected}`);
    continue;
  }
  if (pinned && pinned[file] !== hash) {
    mismatches.push(`${file}: got ${hash}, lock has ${pinned[file]}`);
    continue;
  }
  writeFileSync(`${dir}/${file}`, bytes);
  files[file] = hash;
  console.log(`${file}  ${bytes.length} bytes  ${hash.slice(0, 12)}`);
}
if (mismatches.length > 0) {
  console.error(`fetch-fonts: ${mismatches.length} file(s) differ:\n${mismatches.join('\n')}`);
  process.exit(1);
}
if (update) {
  const next = packs
    ? { tag: old.tag ?? ENGINE.assetsTag, files: old.files ?? {}, packs: files }
    : { tag: ENGINE.assetsTag, files, ...(old.packs ? { packs: old.packs } : {}) };
  writeFileSync(LOCK, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`wrote ${LOCK}`);
}
