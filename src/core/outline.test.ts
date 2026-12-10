import { describe, expect, it } from 'vitest';
import { buildOutline, extractHeadings, includeTargets, resolveRelative } from './outline';

describe('extractHeadings', () => {
  it('finds = headings and #heading calls, but not in raw blocks or comments', () => {
    expect(extractHeadings('= Intro\nText\n== Method <m>\n```\n= not a heading\n```\n// = comment\n#heading(level: 3)[Deep]', 'main.typ')).toEqual([
      { level: 1, text: 'Intro', path: 'main.typ', line: 1 },
      { level: 2, text: 'Method', path: 'main.typ', line: 3 },
      { level: 3, text: 'Deep', path: 'main.typ', line: 8 },
    ]);
  });

  it('skips lines inside /* … */', () => {
    expect(extractHeadings('/*\n= Hidden\n*/\n= Shown /* note */\ntext /* = not here */\n== After', 'a.typ')).toEqual([
      { level: 1, text: 'Shown', path: 'a.typ', line: 4 },
      { level: 2, text: 'After', path: 'a.typ', line: 6 },
    ]);
  });

  it('gives #heading level 1 by default, and reads #heading[...] too', () => {
    expect(extractHeadings('#heading(outlined: false)[One]\n#heading[Two]', 'b.typ')).toEqual([
      { level: 1, text: 'One', path: 'b.typ', line: 1 },
      { level: 1, text: 'Two', path: 'b.typ', line: 2 },
    ]);
  });

  it('needs a space after the = signs', () => {
    expect(extractHeadings('==not\n=\n= Yes', 'c.typ')).toEqual([{ level: 1, text: 'Yes', path: 'c.typ', line: 3 }]);
  });
});

describe('resolveRelative', () => {
  it('resolves against the folder of the including file', () => {
    expect(resolveRelative('x/main.typ', 'chapters/a.typ')).toBe('x/chapters/a.typ');
  });

  it('resolves a leading / from the project root', () => {
    expect(resolveRelative('x/main.typ', '/b.typ')).toBe('b.typ');
  });

  it('follows ..', () => {
    expect(resolveRelative('x/main.typ', '../y.typ')).toBe('y.typ');
    expect(resolveRelative('x/main.typ', './z/../w.typ')).toBe('x/w.typ');
  });

  it('gives null for a path that leaves the project root, or no path', () => {
    expect(resolveRelative('main.typ', '../y.typ')).toBeNull();
    expect(resolveRelative('main.typ', '/')).toBeNull();
  });
});

describe('includeTargets', () => {
  it('lists the included files, resolved', () => {
    expect(includeTargets('#include "chapters/a.typ"\n#include "/b.typ"', 'x/main.typ')).toEqual(['x/chapters/a.typ', 'b.typ']);
  });

  it('ignores includes in comments and raw blocks, and paths outside the project', () => {
    expect(includeTargets('// #include "a.typ"\n/* #include "b.typ" */\n```\n#include "c.typ"\n```\n#include "../d.typ"', 'main.typ')).toEqual([]);
  });
});

describe('buildOutline', () => {
  it('goes depth-first through the includes, each file once', () => {
    const files: Record<string, string> = {
      'main.typ': '= Main\n#include "a.typ"\n#include "b.typ"',
      'a.typ': '= A\n#include "main.typ"\n== A.1',
      'b.typ': '= B',
    };
    expect(buildOutline('main.typ', path => files[path]).map(h => `${h.path}:${h.line}:${h.text}`)).toEqual([
      'main.typ:1:Main', 'a.typ:1:A', 'a.typ:3:A.1', 'b.typ:1:B',
    ]);
  });

  it('keeps the document order when headings follow an include', () => {
    const files: Record<string, string> = { 'main.typ': '= Start\n#include "ch/one.typ"\n= End', 'ch/one.typ': '= One' };
    expect(buildOutline('main.typ', path => files[path]).map(h => h.text)).toEqual(['Start', 'One', 'End']);
  });

  it('skips an included file it cannot read', () => {
    expect(buildOutline('main.typ', path => (path === 'main.typ' ? '#include "gone.typ"\n= Here' : undefined)).map(h => h.text)).toEqual(['Here']);
  });
});
