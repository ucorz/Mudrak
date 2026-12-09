import type { FileEntry, Project } from './types';

// `.typst-manifest.json` (spec §11.2): the project's metadata and one line per file, without content.
// A project zip carries it (§6.8), and sync writes it last in each pass (M5).
export interface TypstManifest {
  schema: 1; projectId: string; name: string; mainFile: string; typstVersion: string; appVersion: string; updatedAt: number;
  files: { fileId: string; path: string; sha256: string; size: number; modifiedAt: number }[];
}

// Sorted by code unit, so the same project always gives the same bytes.
const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

export function buildManifest(project: Project, files: FileEntry[], appVersion: string): TypstManifest {
  return {
    schema: 1, projectId: project.id, name: project.name, mainFile: project.mainFile, typstVersion: project.typstVersion, appVersion, updatedAt: project.updatedAt,
    files: [...files].sort(byPath).map(f => ({ fileId: f.id, path: f.path, sha256: f.sha256, size: f.size, modifiedAt: f.updatedAt })),
  };
}
