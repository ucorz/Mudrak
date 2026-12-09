import { describe, expect, it } from 'vitest';
import type { FileEntry, Project } from './types';
import { buildManifest } from './manifest';

// The project's `.typst-manifest.json` (spec §11.2), written into a project zip (§6.8) and by sync.
const project: Project = {
  id: 'p1', name: 'Thesis', mainFile: 'main.typ', storage: 'idb', createdAt: 1, updatedAt: 99,
  origin: 'import', sync: { enabled: false }, typstVersion: '0.15.1',
};
const file = (id: string, path: string, sha256: string, size: number, updatedAt: number): FileEntry => ({
  id, projectId: 'p1', path, kind: 'text', size, sha256, text: 'x', updatedAt,
});

describe('buildManifest', () => {
  it('copies every field and sorts the files by path', () => {
    const files = [file('f2', 'main.typ', 'bb', 20, 7), file('f1', 'chapters/a.typ', 'aa', 10, 5), file('f3', 'Z.typ', 'cc', 30, 9)];
    expect(buildManifest(project, files, '0.2.0')).toEqual({
      schema: 1, projectId: 'p1', name: 'Thesis', mainFile: 'main.typ', typstVersion: '0.15.1', appVersion: '0.2.0', updatedAt: 99,
      files: [
        { fileId: 'f3', path: 'Z.typ', sha256: 'cc', size: 30, modifiedAt: 9 },
        { fileId: 'f1', path: 'chapters/a.typ', sha256: 'aa', size: 10, modifiedAt: 5 },
        { fileId: 'f2', path: 'main.typ', sha256: 'bb', size: 20, modifiedAt: 7 },
      ],
    });
  });

  it('leaves out content', () => {
    const manifest = buildManifest(project, [file('f1', 'main.typ', 'aa', 1, 1)], '0.2.0');
    expect(JSON.stringify(manifest)).not.toContain('"text"');
  });
});
