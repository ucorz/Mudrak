// Writes public/fonts/manifest.json for the engine worker. With each font's `info` from typst.ts's
// font builder, the worker can register the fonts as lazy fonts, so the first preview downloads only
// the faces a document uses (spec §6.3). If getFontInfo can't run here, the manifest says
// `lazy: false` and the worker preloads all 17 fonts instead.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { FONT_FILES } from '../src/core/constants.ts';

const DIR = 'public/fonts';
const OUT = `${DIR}/manifest.json`;
const TYPST = 'node_modules/@myriaddreamin/typst.ts/dist/esm/index.mjs';
const WASM = 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm';

async function readInfos() {
  const { createTypstFontBuilder } = await import(pathToFileURL(TYPST).href);
  const builder = createTypstFontBuilder();
  await builder.init({ getModule: () => readFileSync(WASM) });
  const fonts = [];
  for (const file of FONT_FILES) {
    const info = await builder.getFontInfo(new Uint8Array(readFileSync(`${DIR}/${file}`)));
    fonts.push({ file, info });
  }
  return fonts;
}

let manifest;
try {
  manifest = { version: 1, lazy: true, fonts: await readInfos() };
} catch (err) {
  console.warn(`font-manifest: getFontInfo failed in Node (${err instanceof Error ? err.message : String(err)}); writing an eager manifest`);
  manifest = { version: 1, lazy: false, fonts: FONT_FILES.map(file => ({ file })) };
}
writeFileSync(OUT, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${manifest.fonts.length} fonts, lazy ${manifest.lazy}`);
