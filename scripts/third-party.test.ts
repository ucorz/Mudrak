import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectNotices, renderLicenseTexts, renderNotices } from './third-party.mjs';

// THIRD_PARTY_NOTICES.md (spec §17 M6, M6-T02): every runtime dependency, every bundled font and the
// data the app ships, each with its licence.
const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
const lines = notices.split('\n');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };

describe('THIRD_PARTY_NOTICES.md', () => {
  it('notices list every runtime dependency', () => {
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      expect(lines.some(line => line.includes(`\`${name}\``) && line.includes(version)), `${name} ${version}`).toBe(true);
    }
    for (const [name, licence] of [
      ['Libertinus Serif', 'SIL OFL 1.1'], ['New Computer Modern', 'GUST Font License'], ['DejaVu', 'Bitstream Vera licence'],
      ['Noto Sans SC', 'SIL OFL 1.1'], ['Noto Serif SC', 'SIL OFL 1.1'], ['Noto Color Emoji', 'SIL OFL 1.1'],
      ['Lato', 'SIL OFL 1.1'], ['typst.ts', 'Apache-2.0'], ['codex', 'Apache-2.0'],
    ]) expect(lines.some(line => line.includes(name) && line.includes(licence)), `${name} (${licence})`).toBe(true);
    expect(lines.some(line => line.includes('Lato') && line.includes('@fontsource/lato'))).toBe(true);
  });

  // Review M6-R: every package bundled into the site, the ones pulled in by others too, as npm sees
  // the production tree (spec §17 M6, "every bundled library").
  it('lists every package in the production tree with its version', () => {
    const dirs = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { encoding: 'utf8' }).split('\n').filter(line => line.includes('node_modules'));
    expect(dirs.length).toBeGreaterThan(Object.keys(pkg.dependencies).length);
    for (const dir of dirs) {
      const meta = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as { name: string; version: string };
      expect(lines.some(line => line.includes(`\`${meta.name}\``) && line.includes(meta.version)), `${meta.name} ${meta.version}`).toBe(true);
    }
  });

  it('the licence texts ship with the site, as npm run notices writes them now', () => {
    const texts = readFileSync('public/LICENSES/third-party.txt', 'utf8');
    expect(texts).toBe(renderLicenseTexts('.'));
    for (const name of ['@codemirror/view', 'style-mod', '@lezer/lr', '@myriaddreamin/typst-ts-web-compiler', 'fflate']) expect(texts).toContain(name);
    expect(texts).toContain('SIL OPEN FONT LICENSE');
    expect(notices).toContain('public/LICENSES/third-party.txt');
  });

  it('the generated list is what npm run notices writes now', () => {
    const start = notices.indexOf('<!-- notices:start -->');
    const end = notices.indexOf('<!-- notices:end -->');
    expect(start).toBeGreaterThan(-1);
    expect(notices.slice(start, end + '<!-- notices:end -->'.length)).toBe(renderNotices(collectNotices('.')));
  });
});

describe('collectNotices', () => {
  it("reads each runtime dependency's version, licence and source from its own package.json", () => {
    const root = mkdtempSync(join(tmpdir(), 'notices-'));
    const write = (path: string, data: unknown) => {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), JSON.stringify(data));
    };
    write('package.json', { dependencies: { b: '2.0.0', '@s/a': '1.0.0' }, devDependencies: { dev: '1.0.0' } });
    write('node_modules/@s/a/package.json', { name: '@s/a', version: '1.0.0', license: { type: 'MIT' }, repository: { url: 'git+https://github.com/s/a.git' } });
    write('node_modules/b/package.json', { name: 'b', version: '2.0.0', license: 'ISC', repository: 'git://github.com/x/b.git' });
    expect(collectNotices(root)).toEqual([
      { name: '@s/a', version: '1.0.0', license: 'MIT', source: 'https://github.com/s/a' },
      { name: 'b', version: '2.0.0', license: 'ISC', source: 'https://github.com/x/b' },
    ]);
  });

  it('walks the packages that dependencies pull in, nested ones included, once each', () => {
    const root = mkdtempSync(join(tmpdir(), 'notices-'));
    const write = (path: string, data: unknown) => {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), JSON.stringify(data));
    };
    write('package.json', { dependencies: { a: '1.0.0', b: '1.0.0' }, devDependencies: { dev: '1.0.0' } });
    write('node_modules/a/package.json', { version: '1.0.0', license: 'MIT', dependencies: { c: '^1.0.0', d: '^2.0.0' } });
    write('node_modules/b/package.json', { version: '1.0.0', license: 'MIT', dependencies: { c: '^1.0.0' } });
    write('node_modules/c/package.json', { version: '1.0.0', license: 'ISC' });
    write('node_modules/d/package.json', { version: '1.0.0', license: 'ISC' });
    write('node_modules/a/node_modules/d/package.json', { version: '2.0.0', license: 'ISC' });
    write('node_modules/dev/package.json', { version: '1.0.0', license: 'MIT' });
    expect(collectNotices(root).map(n => `${n.name}@${n.version}`)).toEqual(['a@1.0.0', 'b@1.0.0', 'c@1.0.0', 'd@2.0.0']);
  });

  it('reads GitHub shorthand, then falls back to the home page, then to the npm page, for the source', () => {
    const root = mkdtempSync(join(tmpdir(), 'notices-'));
    const deps = { c: { homepage: 'https://c.example/' }, d: { repository: 'github:o/d' }, e: {} };
    writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: Object.fromEntries(Object.keys(deps).map(name => [name, '1.0.0'])) }));
    for (const [name, extra] of Object.entries(deps)) {
      mkdirSync(join(root, 'node_modules', name), { recursive: true });
      writeFileSync(join(root, 'node_modules', name, 'package.json'), JSON.stringify({ version: '1.0.0', license: 'MIT', ...extra }));
    }
    expect(collectNotices(root).map(n => n.source)).toEqual(['https://c.example/', 'https://github.com/o/d', 'https://www.npmjs.com/package/e']);
  });
});
