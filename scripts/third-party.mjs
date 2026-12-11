// The bundled packages for THIRD_PARTY_NOTICES.md (spec §17 M6, M6-T02): the runtime dependencies and
// every package they pull in (review M6-R), each with its name, version, licence and source, read from
// its own package.json. `npm run notices` rewrites the part of the file between the two markers (the
// fonts and data around it are written by hand) and the licence texts the site ships.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const START = '<!-- notices:start -->';
const END = '<!-- notices:end -->';
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

// A repository field as a browsable https URL: the object or string form, git+ and git:// prefixes,
// a .git suffix, and the github: or owner/name shorthand.
function sourceOf(name, meta) {
  const repo = typeof meta.repository === 'string' ? meta.repository : meta.repository?.url;
  if (repo) {
    const shorthand = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(repo);
    if (shorthand) return `https://github.com/${shorthand[1]}`;
    return repo.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
  }
  return meta.homepage ?? `https://www.npmjs.com/package/${name}`;
}

// Where Node finds `name` for a package in `from`: the nearest node_modules on the way up to the root.
function resolve(root, from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dir === root || dirname(dir) === dir) throw new Error(`${name} (needed in ${from}) is not installed`);
  }
}

// The production tree, each name@version once (devDependencies aren't bundled), sorted by name.
function walkPackages(root) {
  const { dependencies = {} } = readJson(join(root, 'package.json'));
  const found = new Map();
  const seenDirs = new Set();
  const queue = Object.keys(dependencies).map(name => [root, name]);
  while (queue.length > 0) {
    const [from, name] = queue.shift();
    const dir = resolve(root, from, name);
    if (seenDirs.has(dir)) continue;
    seenDirs.add(dir);
    const meta = readJson(join(dir, 'package.json'));
    if (!found.has(`${name}@${meta.version}`)) found.set(`${name}@${meta.version}`, { name, dir, meta });
    for (const dep of Object.keys(meta.dependencies ?? {})) queue.push([dir, dep]);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.meta.version.localeCompare(b.meta.version));
}

const licenseOf = meta => (typeof meta.license === 'string' ? meta.license : meta.license?.type ?? 'see the package');

export function collectNotices(root) {
  return walkPackages(root).map(({ name, meta }) => ({ name, version: meta.version, license: licenseOf(meta), source: sourceOf(name, meta) }));
}

// Every bundled package's own licence text, for public/LICENSES/third-party.txt. Packages with the
// same text share one copy; a package without a licence file uses its project's (same source, same
// licence), as typst.ts's two WebAssembly packages do.
export function renderLicenseTexts(root) {
  const packages = walkPackages(root).map(({ name, dir, meta }) => {
    const file = readdirSync(dir).filter(f => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f)).sort()[0];
    return { label: `${name} ${meta.version} (${licenseOf(meta)})`, source: sourceOf(name, meta), license: licenseOf(meta), text: file ? readFileSync(join(dir, file), 'utf8').trim() : null };
  });
  const groups = new Map();
  for (const p of packages) {
    const text = p.text ?? packages.find(o => o.text && o.source === p.source && o.license === p.license)?.text;
    if (!text) throw new Error(`${p.label} has no licence text`);
    const labels = groups.get(text) ?? [];
    labels.push(p.text ? p.label : `${p.label}, with its project's licence file`);
    groups.set(text, labels);
  }
  const rule = '='.repeat(72);
  const head = [
    'Third-party licences in Mudrak',
    '',
    "The licence texts of the packages bundled into Mudrak, as each package ships them. `npm run notices`",
    'writes this file; THIRD_PARTY_NOTICES.md in the repository lists the packages with their versions',
    "and sources. The fonts' licences are in ../fonts/LICENSES/ and ../font-packs/LICENSES/, and",
    "codex's in codex-Apache-2.0.txt.",
  ];
  const parts = [...groups.entries()].map(([text, labels]) => [rule, ...labels, rule, '', text].join('\n'));
  return `${[head.join('\n'), ...parts].join('\n\n')}\n`;
}

export function renderNotices(notices) {
  const rows = notices.map(n => `| \`${n.name}\` | ${n.version} | ${n.license} | <${n.source}> |`);
  return [START, '| Package | Version | Licence | Source |', '|---|---|---|---|', ...rows, END].join('\n');
}

// `node scripts/third-party.mjs` (npm run notices): rewrite the generated part in place.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = 'THIRD_PARTY_NOTICES.md';
  const text = readFileSync(file, 'utf8');
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < start) {
    console.error(`${file} has no ${START} … ${END} block`);
    process.exit(1);
  }
  writeFileSync(file, text.slice(0, start) + renderNotices(collectNotices('.')) + text.slice(end + END.length));
  writeFileSync('public/LICENSES/third-party.txt', renderLicenseTexts('.'));
  console.log(`Wrote the bundled packages into ${file} and their licence texts into public/LICENSES/third-party.txt`);
}
