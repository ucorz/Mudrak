import type { DriveFile } from './drive-client';

// Drive id → path inside the project, from a listing of the project's files and folders (spec §11.2).
// Names come from Drive, ids from appProperties; a file whose parents never reach the project folder
// (moved out of it in Drive, or a loop) is left out.
export function remotePaths(files: DriveFile[], projectFolderId: string): Map<string, string> {
  const byId = new Map(files.map(f => [f.id, f]));
  const paths = new Map<string, string>();
  const pathOf = (file: DriveFile, seen: Set<string>): string | null => {
    const known = paths.get(file.id);
    if (known !== undefined) return known;
    const parentId = file.parents?.[0];
    if (!parentId || seen.has(file.id)) return null;
    seen.add(file.id);
    if (parentId === projectFolderId) return file.name;
    const parent = byId.get(parentId);
    const parentPath = parent ? pathOf(parent, seen) : null;
    return parentPath === null ? null : `${parentPath}/${file.name}`;
  };
  for (const file of files) {
    if (file.id === projectFolderId) continue;
    const path = pathOf(file, new Set());
    if (path !== null) paths.set(file.id, path);
  }
  return paths;
}
