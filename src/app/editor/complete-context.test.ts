import { describe, expect, it } from 'vitest';
import { completionContextAt, PATH_EXT, pathCandidates } from './complete-context';

describe('completionContextAt', () => {
  it('finds a path inside image()', () => {
    expect(completionContextAt('#image("im', 10, 0)).toEqual({ kind: 'path', from: 8, prefix: 'im', fn: 'image' });
  });

  it('finds a path after include, counting from the line start', () => {
    expect(completionContextAt('#include "ch', 12, 50)).toEqual({ kind: 'path', from: 60, prefix: 'ch', fn: 'include' });
  });

  it('finds a package spec after import', () => {
    expect(completionContextAt('#import "@preview/ce', 20, 100)).toEqual({ kind: 'package', from: 109, prefix: '@preview/ce' });
  });

  it('finds a symbol name after sym.', () => {
    expect(completionContextAt('$ sym.arr', 9, 0)).toEqual({ kind: 'sym', from: 6, prefix: 'arr' });
  });

  it('finds nothing in plain text', () => {
    expect(completionContextAt('hello', 5, 0)).toEqual({ kind: 'none' });
  });

  it('reads only the text before the cursor', () => {
    expect(completionContextAt('#read("da") more', 9, 0)).toEqual({ kind: 'path', from: 7, prefix: 'da', fn: 'read' });
    expect(completionContextAt('#image("a.png") x', 17, 0)).toEqual({ kind: 'none' });
  });

  it('finds a bibliography path, and an import path that is not a package', () => {
    expect(completionContextAt('#bibliography( "re', 18, 0)).toEqual({ kind: 'path', from: 16, prefix: 're', fn: 'bibliography' });
    expect(completionContextAt('import "lib/', 12, 0)).toEqual({ kind: 'path', from: 8, prefix: 'lib/', fn: 'import' });
  });
});

describe('pathCandidates', () => {
  const files = ['main.typ', 'chapters/a.typ', 'chapters/b.typ', 'images/x.png', 'refs.bib'];

  it('offers images for image()', () => {
    expect(pathCandidates('', files, 'main.typ', 'image')).toEqual(['images/x.png']);
  });

  it('offers Typst files that start with the prefix for include', () => {
    expect(pathCandidates('ch', files, 'main.typ', 'include')).toEqual(['chapters/a.typ', 'chapters/b.typ']);
  });

  it("is relative to the file's folder, never the file itself", () => {
    expect(pathCandidates('', files, 'chapters/a.typ', 'include')).toEqual(['b.typ']);
  });

  it('offers paths from the project root after a leading slash', () => {
    expect(pathCandidates('/', files, 'chapters/a.typ', 'image')).toEqual(['/images/x.png']);
  });

  it('offers bibliography files', () => {
    expect(pathCandidates('', files, 'main.typ', 'bibliography')).toEqual(['refs.bib']);
  });

  it('offers any file for read, sorted A-Z', () => {
    expect(pathCandidates('', files, 'main.typ', 'read')).toEqual(['chapters/a.typ', 'chapters/b.typ', 'images/x.png', 'refs.bib']);
  });

  it('matches extensions in any letter case', () => {
    expect(pathCandidates('', ['main.typ', 'Photo.PNG'], 'main.typ', 'image')).toEqual(['Photo.PNG']);
  });

  it('lists the extensions each function takes', () => {
    expect(PATH_EXT).toEqual({
      image: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'pdf'],
      include: ['typ'], import: ['typ'], bibliography: ['bib', 'yml', 'yaml'], read: null,
    });
  });
});
