import { describe, expect, it } from 'vitest';
import { searchProject } from './search';

const files = [{ path: 'a.typ', text: 'Lorem ipsum\nlorem' }];

describe('searchProject', () => {
  it('finds every match, ignoring case by default', () => {
    expect(searchProject(files, 'lorem').map(h => `${h.path}:${h.line}:${h.col}`)).toEqual(['a.typ:1:1', 'a.typ:2:1']);
  });

  it('matches case when asked', () => {
    expect(searchProject(files, 'lorem', { caseSensitive: true }).map(h => `${h.line}:${h.col}`)).toEqual(['2:1']);
  });

  it('stops at maxHits', () => {
    expect(searchProject(files, 'lorem', { maxHits: 1 })).toHaveLength(1);
  });

  it('previews the trimmed line, at most 120 characters, with the match in view', () => {
    expect(searchProject([{ path: 'b.typ', text: '   indented lorem   ' }], 'lorem')[0].preview).toBe('indented lorem');
    const long = `${'x'.repeat(300)} needle ${'y'.repeat(300)}`;
    const hit = searchProject([{ path: 'c.typ', text: long }], 'needle')[0];
    expect(hit.preview.length).toBeLessThanOrEqual(120);
    expect(hit.preview).toContain('needle');
    expect(hit.col).toBe(302);
  });

  it('counts columns in code points, as the editor does', () => {
    expect(searchProject([{ path: 'd.typ', text: '😀 lorem' }], 'lorem')[0].col).toBe(3);
  });

  it('finds nothing for an empty query, and keeps file order', () => {
    expect(searchProject(files, '')).toEqual([]);
    expect(searchProject([{ path: 'z.typ', text: 'hit' }, { path: 'a.typ', text: 'hit' }], 'hit').map(h => h.path)).toEqual(['z.typ', 'a.typ']);
  });
});
