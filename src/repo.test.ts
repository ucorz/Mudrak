import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ENGINE } from './core/constants';

const read = (p: string) => readFileSync(p, 'utf8');
const PLANS = 'docs/superpowers/plans';
const INDEX = `${PLANS}/2026-12-05-mudrak-00-index.md`;
const MILESTONES = [
  '2026-12-05-mudrak-01-m1-foundation.md',
  '2026-12-05-mudrak-02-m2-projects-import.md',
  '2026-12-05-mudrak-03-m3-offline-packages.md',
  '2026-12-05-mudrak-04-m4-editor-folders.md',
  '2026-12-05-mudrak-05-m5-google-drive.md',
  '2026-12-05-mudrak-06-m6-release.md',
].map(f => `${PLANS}/${f}`);

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

it('kit files exist', () => {
  const kit = [
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'DECISIONS.md', 'handoff.md', 'README.md', 'LICENSE',
    'docs/superpowers/specs/2026-12-05-mudrak-design.md', INDEX, ...MILESTONES, 'docs/notes/typst-ts-api.md',
  ];
  for (const f of kit) expect(existsSync(f), `missing ${f}`).toBe(true);
});

it('AGENTS.md names the skills and the plan', () => {
  const a = read('AGENTS.md');
  for (const t of ['superpowers', 'humanizer', 'brainstorming', 'writing-plans', 'executing-plans',
    'test-driven-development', 'systematic-debugging', 'verification-before-completion', 'requesting-code-review',
    'npx skills add blader/humanizer', '2026-12-05-mudrak-00-index.md']) expect(a).toContain(t);
});

it('CLAUDE.md imports AGENTS.md', () => {
  const c = read('CLAUDE.md');
  for (const t of ['@AGENTS.md', '/plugin install superpowers@claude-plugins-official']) expect(c).toContain(t);
});

it('GEMINI.md imports AGENTS.md', () => {
  const g = read('GEMINI.md');
  for (const t of ['@./AGENTS.md', 'gemini extensions install https://github.com/obra/superpowers']) expect(g).toContain(t);
});

it('gitignore keeps local files out', () => {
  const lines = read('.gitignore').split('\n').map(l => l.trim());
  for (const need of ['node_modules/', 'dist/', 'playwright-report/', 'test-results/', '.env.local', '.DS_Store',
    '.worktrees/', '.agent-lock', 'docs/superpowers/plans/scratch/']) expect(lines).toContain(need);
  for (const never of ['.env', 'docs/', 'public/', 'README.md']) expect(lines).not.toContain(never);
});

it('package.json is exact', () => {
  const pkg = JSON.parse(read('package.json')) as {
    name: string;
    engines: { node: string };
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  expect(pkg.name).toBe('mudrak');
  expect(pkg.engines.node).toBe('>=22');
  const versions = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const [name, version] of Object.entries(versions)) {
    expect(version, `${name}@${version}`).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/);
  }
});

it('npm settings', () => {
  const npmrc = read('.npmrc');
  expect(npmrc).toContain('save-exact=true');
  expect(npmrc).toContain('ignore-scripts=true');
  expect(read('.nvmrc').trim()).toMatch(/^\d+$/);
});

it('source files are short', () => {
  for (const f of walk('src').filter(p => p.endsWith('.ts'))) {
    const count = read(f).split('\n').length;
    expect(count, `${f} has ${count} lines (expected < 300)`).toBeLessThan(300);
  }
});

it('no TODO or FIXME', () => {
  const self = join('src', 'repo.test.ts');
  for (const f of walk('src').filter(p => p !== self)) {
    expect(/TODO|FIXME/.test(read(f)), `${f} contains TODO or FIXME`).toBe(false);
  }
});

it("README keeps the owner's lines", () => {
  expect(read('README.md').split('\n')[0]).toBe('# Mudrak');
});

it('engine packages match ENGINE', () => {
  const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string> };
  for (const name of ['@myriaddreamin/typst.ts', '@myriaddreamin/typst-ts-web-compiler', '@myriaddreamin/typst-ts-renderer']) {
    expect(pkg.dependencies?.[name], name).toBe(ENGINE.tsVersion);
  }
});

// M6-T02: the security policy, the privacy notice and the release checklist. The data rows come
// from spec §12.4 itself, so the documents can't drift from it.
it('security docs exist', () => {
  const spec = read('docs/superpowers/specs/2026-12-05-mudrak-design.md');
  const table = spec.slice(spec.indexOf('### 12.4'), spec.indexOf('## 13.'));
  const rows = table.split('\n').filter(line => line.startsWith('| ') && !line.startsWith('| Data |'));
  expect(rows).toHaveLength(6);
  const headings = (file: string) => read(file).split('\n').filter(line => line.startsWith('## ')).map(line => line.slice(3));
  expect(headings('SECURITY.md')).toEqual(expect.arrayContaining([
    'Reporting a vulnerability', 'Supported versions', 'How Mudrak treats your data', "What's in scope", 'Built-in defences', 'Known limits',
  ]));
  for (const file of ['SECURITY.md', 'PRIVACY.md']) for (const row of rows) expect(read(file), `${file}: ${row}`).toContain(row);
  expect(headings('RELEASE_CHECKLIST.md')).toEqual(expect.arrayContaining(['Automated', 'Manual', 'Google']));
});

// M6-T03: the README a reader can set Mudrak up from, keeping the owner's two lines (DECISIONS O-4).
it('README covers setup', () => {
  const readme = read('README.md');
  const [first, second] = readme.split('\n');
  expect([first, second]).toEqual(['# Mudrak', "An online Typst editor that's easy to use. No installation"]);
  for (const text of [
    'https://ucorz.github.io/Mudrak/', 'https://ucorz.github.io/Mudrak/about.html', 'https://ucorz.github.io/Mudrak/privacy.html',
    'https://ucorz.github.io/Mudrak/terms.html',
    'http://localhost:5173', 'http://localhost:4173', 'https://ucorz.github.io', 'drive.file', 'VITE_GOOGLE_CLIENT_ID',
    'npm run dev', 'not affiliated with Typst GmbH',
  ]) expect(readme, text).toContain(text);
  expect(readme).not.toContain('/mudrak/');
});
