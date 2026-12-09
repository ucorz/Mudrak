import type { FileEntry, FileId, NewFile, Project, ProjectId } from '../core/types';

// The storage contract the app uses for projects (index §4). M1-T10 creates it; M2-T01 adds the rest.
// Errors: PathExistsError, NotFoundError and StorageFullError (./errors).
export interface ProjectStore {
  listProjects(): Promise<Project[]>;                     // newest updatedAt first, trashed excluded
  getProject(id: ProjectId): Promise<Project | undefined>;
  createProject(input: { name: string; origin: Project['origin']; mainFile: string; files: NewFile[]; folders?: string[]; id?: ProjectId }): Promise<Project>; // atomic; a given id is kept (M5-T09)
  updateProject(id: ProjectId, patch: Partial<Pick<Project, 'name' | 'mainFile' | 'sync' | 'typstVersion'>>): Promise<Project>;
  listFiles(projectId: ProjectId): Promise<FileEntry[]>;  // trashed excluded
  readFile(projectId: ProjectId, path: string): Promise<FileEntry | undefined>;
  writeText(projectId: ProjectId, path: string, text: string): Promise<FileEntry>;   // create or update; sets size, sha256, updatedAt; kind 'text'
  writeBinary(projectId: ProjectId, path: string, blob: Blob): Promise<FileEntry>;
  writeMany(projectId: ProjectId, files: NewFile[]): Promise<FileEntry[]>;       // atomic: all or nothing; a NewFile id is kept
  duplicateProject(id: ProjectId, name: string): Promise<Project>;               // new project id and new file ids
  trashProject(id: ProjectId): Promise<void>;
  restoreProject(id: ProjectId): Promise<void>;
  purgeProject(id: ProjectId): Promise<void>;
  listTrashedProjects(): Promise<Project[]>;
  createFolder(projectId: ProjectId, path: string): Promise<void>;
  listFolders(projectId: ProjectId): Promise<string[]>;
  renamePath(projectId: ProjectId, from: string, to: string): Promise<void>;     // file or folder; children move; keeps file ids
  trashPath(projectId: ProjectId, path: string): Promise<void>;                  // file or folder (and children)
  restorePath(projectId: ProjectId, fileId: FileId): Promise<string>;           // returns the path used: 'name (2).ext' if the old path is taken
  listTrashedFiles(projectId: ProjectId): Promise<FileEntry[]>;
  purgeExpired(now: number): Promise<number>;                                     // older than TRASH.maxAgeDays
}
