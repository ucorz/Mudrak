// Records the raw and gzip (level 9) sizes of the engine's two WASM files. check-dist (M1-T12)
// fails a build whose WASM grows past 110 % of these numbers, so an engine upgrade is a visible step.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const FILES = {
  compiler: 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm',
  renderer: 'node_modules/@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm',
};
const OUT = 'scripts/engine-sizes.json';

const sizes = {};
for (const [name, path] of Object.entries(FILES)) {
  const bytes = readFileSync(path);
  sizes[name] = { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
}
writeFileSync(OUT, `${JSON.stringify(sizes, null, 2)}\n`);
for (const [name, s] of Object.entries(sizes)) {
  console.log(`${name}: ${s.raw} bytes raw, ${s.gzip} bytes gzip (${(s.gzip / 1e6).toFixed(2)} MB)`);
}
