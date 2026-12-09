import { extname, joinPath, numberedPath } from '../core/paths';
import type { NewFile, ProjectId } from '../core/types';
import { NotFoundError } from '../storage/errors';
import type { ProjectStore } from '../storage/project-store';
import { classifyFile } from './classify';
import { detectMainFile } from './main-file';
import type { ImportPlan } from './plan';

// Steps 6–10 of an import (spec §7.2): read the accepted entries (and only those), classify them,
// and write them in one store call, so a failure such as a full disk leaves nothing half-imported.
// The store hashes each file as it writes it.

export type NameConflictChoice = 'replace' | 'keep-both' | 'skip';
export interface ImportReport { projectId: ProjectId; imported: number; bytes: number; skipped: ImportPlan['skipped']; mainFile: string | null; fonts: string[] }
type Target =
  | { kind: 'new'; name: string }
  | { kind: 'existing'; projectId: ProjectId; folder: string; onConflict: (path: string) => Promise<{ choice: NameConflictChoice; applyToAll: boolean }> };

// Font files the project brings, for the report (registered as project fonts in M3-T07).
const FONT_EXT = ['ttf', 'otf', 'ttc'];

const toNewFile = (path: string, bytes: Uint8Array): NewFile => classifyFile(path, bytes) === 'text'
  ? { path, text: new TextDecoder().decode(bytes) }
  : { path, blob: new Blob([bytes as Uint8Array<ArrayBuffer>]) };

export async function runImport(plan: ImportPlan, target: Target, deps: { store: ProjectStore }): Promise<ImportReport> {
  const read = await Promise.all(plan.accepted.map(async entry => ({ path: entry.path, bytes: await entry.read() })));
  const report = (projectId: ProjectId, kept: { path: string; bytes: Uint8Array }[], mainFile: string | null): ImportReport => ({
    projectId,
    imported: kept.length,
    bytes: kept.reduce((sum, file) => sum + file.bytes.byteLength, 0),
    skipped: plan.skipped,
    mainFile,
    fonts: kept.map(file => file.path).filter(path => FONT_EXT.includes(extname(path))),
  });

  if (target.kind === 'new') {
    const files = read.map(file => toNewFile(file.path, file.bytes));
    const toml = files.find(file => file.path === 'typst.toml')?.text;
    const mainFile = detectMainFile(files.map(file => file.path), toml);
    const project = await deps.store.createProject({ name: target.name, origin: 'import', mainFile: mainFile ?? '', files });
    return report(project.id, read, mainFile);
  }

  const project = await deps.store.getProject(target.projectId);
  if (!project) throw new NotFoundError(`No project ${target.projectId}.`);
  const existing = new Set((await deps.store.listFiles(target.projectId)).map(file => file.path));
  const wanted = read.map(file => ({ ...file, path: joinPath(target.folder, file.path) }));
  // A "keep both" name must be free in the project and among the files coming in.
  const taken = new Set([...existing, ...wanted.map(file => file.path)]);
  const kept: { path: string; bytes: Uint8Array }[] = [];
  let always: NameConflictChoice | null = null;
  for (const file of wanted) {
    let path = file.path;
    if (existing.has(path)) {
      let choice = always;
      if (!choice) {
        const answer = await target.onConflict(path);
        choice = answer.choice;
        if (answer.applyToAll) always = answer.choice;
      }
      if (choice === 'skip') continue;
      if (choice === 'keep-both') {
        for (let n = 2; taken.has(path); n++) path = numberedPath(file.path, n);
        taken.add(path);
      }
    }
    kept.push({ path, bytes: file.bytes });
  }
  await deps.store.writeMany(target.projectId, kept.map(file => toNewFile(file.path, file.bytes)));
  return report(project.id, kept, project.mainFile || null);
}
