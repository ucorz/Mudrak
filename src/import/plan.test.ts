import { describe, expect, it } from 'vitest';
import { LIMITS } from '../core/constants';
import { caseDuplicates, entry, hugeEntry, manyFiles, traversalEntries } from '../../tests/support/hostile';
import { planImport } from './plan';

// Spec §7.2 steps 2–5: what an import keeps and what it skips, decided from paths and sizes alone.
const paths = (plan: ReturnType<typeof planImport>) => plan.accepted.map(e => e.path);

describe('planImport', () => {
  it('strips the folder name and uses it as the project name', () => {
    const plan = planImport([entry('Thesis/main.typ'), entry('Thesis/ch/a.typ')]);
    expect(plan.projectName).toBe('Thesis');
    expect(paths(plan)).toEqual(['ch/a.typ', 'main.typ']);
    expect(planImport([entry('main.typ')]).projectName).toBeNull();
  });

  // A zip made on a Mac carries __MACOSX/ beside the folder; it is skipped, so it mustn't stop the
  // folder being stripped.
  it('finds the common folder among the files that are kept', () => {
    const plan = planImport([entry('__MACOSX/Thesis/._main.typ'), entry('Thesis/main.typ'), entry('Thesis/.DS_Store')]);
    expect(plan.projectName).toBe('Thesis');
    expect(paths(plan)).toEqual(['main.typ']);
    expect(plan.skipped.map(s => [s.path, s.reason])).toEqual([['.DS_Store', 'hidden'], ['__MACOSX/Thesis/._main.typ', 'hidden']]);
  });

  it('skips hidden files with reason hidden', () => {
    const plan = planImport([entry('main.typ'), entry('.git/config'), entry('x/node_modules/y.js'), entry('._main.typ'), entry('a/.DS_Store')]);
    expect(paths(plan)).toEqual(['main.typ']);
    expect(plan.skipped.map(s => [s.path, s.reason])).toEqual([
      ['._main.typ', 'hidden'], ['.git/config', 'hidden'], ['a/.DS_Store', 'hidden'], ['x/node_modules/y.js', 'hidden'],
    ]);
  });

  it('skips each traversal entry with unsafe-path', () => {
    const plan = planImport([entry('main.typ'), ...traversalEntries()]);
    expect(paths(plan)).toEqual(['main.typ']);
    expect(plan.skipped).toHaveLength(5);
    expect(plan.skipped.every(s => s.reason === 'unsafe-path' && typeof s.detail === 'string')).toBe(true);
  });

  it('skips the huge entry as too-large without reading it', () => {
    const plan = planImport([entry('main.typ'), hugeEntry()]);
    expect(plan.skipped).toEqual([expect.objectContaining({ path: 'huge.bin', reason: 'too-large' })]);
    expect(plan.totalBytes).toBe(0);
  });

  it('keeps the first of a case duplicate and skips the second', () => {
    const plan = planImport(caseDuplicates());
    expect(paths(plan)).toEqual(['Fig.png']);
    expect(plan.skipped).toEqual([expect.objectContaining({ path: 'fig.png', reason: 'case-duplicate' })]);
    const into = planImport([entry('FIG.png')], { existingPaths: ['fig.png'] });
    expect(into.skipped).toEqual([expect.objectContaining({ path: 'FIG.png', reason: 'case-duplicate' })]);
    expect(paths(planImport([entry('fig.png')], { existingPaths: ['fig.png'] }))).toEqual(['fig.png']);
  });

  it('stops at maxFilesPerProject with project-limit', () => {
    const plan = planImport(manyFiles(LIMITS.maxFilesPerProject + 2));
    expect(plan.accepted).toHaveLength(LIMITS.maxFilesPerProject);
    expect(plan.skipped.map(s => s.reason)).toEqual(['project-limit', 'project-limit']);
    const into = planImport(manyFiles(3), { existingPaths: manyFiles(LIMITS.maxFilesPerProject - 1).map(e => `old/${e.path}`) });
    expect(into.accepted).toHaveLength(1);
  });

  // Review focus 1: 10,000 tiny files are cut at the project limit, and no entry past it is read.
  it('takes 10,000 tiny files up to the file limit and reads none of the rest', () => {
    let reads = 0;
    const many = manyFiles(10_000).map(e => ({ ...e, read: () => { reads++; return e.read(); } }));
    const plan = planImport(many);
    expect(plan.accepted).toHaveLength(LIMITS.maxFilesPerProject);
    expect(plan.skipped).toHaveLength(10_000 - LIMITS.maxFilesPerProject);
    expect(plan.skipped.every(s => s.reason === 'project-limit')).toBe(true);
    expect(reads).toBe(0);
  });

  // Review M2-R: an empty, parent or drive "root" was stripped, so absolute and `..` paths got in.
  it('does not strip an absolute, parent or drive root', () => {
    for (const root of ['', '..', 'C:']) {
      const plan = planImport([entry(`${root}/p/a.typ`), entry(`${root}/p/b.typ`)]);
      expect(plan.projectName).toBeNull();
      expect(plan.accepted).toEqual([]);
      expect(plan.skipped.map(s => s.reason)).toEqual(['unsafe-path', 'unsafe-path']);
    }
  });

  it('stops at maxProjectBytes with project-limit', () => {
    const big = (path: string) => ({ ...entry(path), size: 40 * 1024 * 1024 });
    const plan = planImport([big('a.bin'), big('b.bin')], { existingBytes: LIMITS.maxProjectBytes - 50 * 1024 * 1024 });
    expect(paths(plan)).toEqual(['a.bin']);
    expect(plan.skipped).toEqual([expect.objectContaining({ path: 'b.bin', reason: 'project-limit' })]);
    expect(plan.totalBytes).toBe(40 * 1024 * 1024);
  });

  it('paths are processed in sorted order', () => {
    const shuffled = [entry('b.typ'), entry('B.typ'), entry('a/z.typ'), entry('a.typ')];
    const plan = planImport(shuffled);
    expect(paths(plan)).toEqual(['B.typ', 'a.typ', 'a/z.typ']);
    expect(plan.skipped).toEqual([expect.objectContaining({ path: 'b.typ', reason: 'case-duplicate' })]);
    const shape = (p: ReturnType<typeof planImport>) => ({ ...p, accepted: p.accepted.map(e => [e.path, e.size]) });
    expect(shape(planImport([...shuffled].reverse()))).toEqual(shape(plan));
  });

  it('normalises paths before checking them', () => {
    expect(paths(planImport([entry('.\\ch\\e\u0301.typ'), entry('main.typ')]))).toEqual(['ch/\u00e9.typ', 'main.typ']);
  });
});
