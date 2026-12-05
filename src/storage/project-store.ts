import type { FileEntry, NewFile, Project, ProjectId } from '../core/types';

// The storage contract the app uses for projects (index §4). M1-T10 creates it; M2-T01 adds the rest.
export interface ProjectStore {
  listProjects(): Promise<Project[]>;                     // newest updatedAt first, trashed excluded
  getProject(id: ProjectId): Promise<Project | undefined>;
  createProject(input: { name: string; origin: Project['origin']; mainFile: string; files: NewFile[]; folders?: string[]; id?: ProjectId }): Promise<Project>; // atomic; a given id is kept (M5-T09)
  updateProject(id: ProjectId, patch: Partial<Pick<Project, 'name' | 'mainFile' | 'sync' | 'typstVersion'>>): Promise<Project>;
  listFiles(projectId: ProjectId): Promise<FileEntry[]>;  // trashed excluded
  readFile(projectId: ProjectId, path: string): Promise<FileEntry | undefined>;
  writeText(projectId: ProjectId, path: string, text: string): Promise<FileEntry>;   // create or update; sets size, sha256, updatedAt; kind 'text'
  writeBinary(projectId: ProjectId, path: string, blob: Blob): Promise<FileEntry>;
}
