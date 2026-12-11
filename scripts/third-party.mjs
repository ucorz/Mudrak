// The runtime dependencies for THIRD_PARTY_NOTICES.md (spec §17 M6, M6-T02): each package's name,
// version, licence and source, read from its own package.json. `npm run notices` rewrites the part of
// the file between the two markers; the fonts and data around it are written by hand.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

export function collectNotices(root) {
  const { dependencies = {} } = readJson(join(root, 'package.json'));
  return Object.keys(dependencies).sort().map(name => {
    const meta = readJson(join(root, 'node_modules', name, 'package.json'));
    const license = typeof meta.license === 'string' ? meta.license : meta.license?.type ?? 'see the package';
    return { name, version: meta.version, license, source: sourceOf(name, meta) };
  });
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
  console.log(`Wrote the runtime dependencies into ${file}`);
}
