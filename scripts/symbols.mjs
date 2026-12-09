// Generates src/app/editor/symbols.json, the symbol data for `sym.` completion and the symbol picker
// (spec §9.2, M4-T02): [name, value] pairs from the `codex` crate's src/modules/sym.txt, at the codex
// version that the engine's Typst release pins in its Cargo.lock (codex 0.3.0 for Typst 0.15.1).
// Run by hand when the engine moves to a new Typst (`npm run symbols`); CI never runs it, it reads
// the committed JSON. codex is Apache-2.0: public/LICENSES/codex-Apache-2.0.txt.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ENGINE } from '../src/core/constants.ts';

const OUT = 'src/app/editor/symbols.json';

const decode = value => value
  .replace(/\\u\{([0-9A-Fa-f]+)\}/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/\\vs\{([^}]*)\}/g, (_, kind) => {
    if (kind === 'text') return '︎';
    if (kind === 'emoji') return '️';
    return String.fromCodePoint(0xFE00 + Number(kind) - 1);
  });

// The format of codex 0.3.0: `name value` starts a base symbol, `.variant value` adds to it, `name {`
// and `}` open and close a submodule whose name prefixes everything inside, and `@deprecated: …`
// marks the next symbol line (a base symbol's mark covers its variants too). `//` starts a comment.
// Only names with a value are kept, in source order.
export function parseSymTxt(text) {
  const out = [];
  const modules = [];
  let base = null;
  let baseDeprecated = false;
  let deprecateNext = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+\/\/.*$/, '').trim();
    if (line === '' || line.startsWith('//')) continue;
    if (line.startsWith('@deprecated:')) {
      deprecateNext = true;
      continue;
    }
    if (line.endsWith('{') || line === '}') {
      if (line === '}') modules.pop();
      else modules.push(line.slice(0, -1).trim());
      base = null;
      continue;
    }
    const space = line.search(/\s/);
    const name = space < 0 ? line : line.slice(0, space);
    const value = space < 0 ? '' : line.slice(space).trim();
    const deprecated = deprecateNext;
    deprecateNext = false;
    let full;
    if (name.startsWith('.')) {
      if (base === null || baseDeprecated || deprecated) continue;
      full = base + name;
    } else {
      full = [...modules, name].join('.');
      base = full;
      baseDeprecated = deprecated;
      if (deprecated) continue;
    }
    if (value !== '') out.push([full, decode(value)]);
  }
  return out;
}

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const lock = await download(`https://raw.githubusercontent.com/typst/typst/v${ENGINE.typstVersion}/Cargo.lock`);
  const codex = /\[\[package\]\]\nname = "codex"\nversion = "([^"]+)"/.exec(lock)?.[1];
  if (!codex) throw new Error(`No codex package in Typst ${ENGINE.typstVersion}'s Cargo.lock`);
  const symbols = parseSymTxt(await download(`https://raw.githubusercontent.com/typst/codex/v${codex}/src/modules/sym.txt`));
  writeFileSync(OUT, `${JSON.stringify(symbols)}\n`);
  console.log(`Typst ${ENGINE.typstVersion} uses codex ${codex}: ${symbols.length} symbols written to ${OUT}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
