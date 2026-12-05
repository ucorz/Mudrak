export type ProjectId = string;   // crypto.randomUUID()
export type FileId = string;      // stable across renames and moves
export type SyncStatus = 'not-connected' | 'synced' | 'syncing' | 'changes-not-synced'
  | 'offline' | 'conflict' | 'reconnect-needed' | 'error';

export interface Project {
  id: ProjectId; name: string; mainFile: string;           // POSIX path, no leading slash
  storage: 'idb' | 'folder'; folderHandleKey?: string;
  createdAt: number; updatedAt: number; trashedAt?: number;
  origin: 'template' | 'import' | 'folder' | 'link' | 'drive' | 'new';
  sync: { enabled: boolean; driveFolderId?: string; lastSyncAt?: number };
  typstVersion: string;
}
export interface FileEntry {
  id: FileId; projectId: ProjectId; path: string;
  kind: 'text' | 'binary'; size: number; sha256: string;   // localHash
  text?: string; blob?: Blob;                               // exactly one set ('idb' storage)
  updatedAt: number; trashedAt?: number;
}
export interface FolderEntry { projectId: ProjectId; path: string }
export interface SyncRecord {
  fileId: FileId; projectId: ProjectId; driveFileId?: string;
  lastSyncedHash?: string; remoteRevision?: string; remoteModifiedTime?: string;
  remotePath?: string; tombstone?: { deletedAt: number };
}
export interface HistoryEntry {
  id: string; projectId: ProjectId; fileId: FileId; path: string; createdAt: number;
  reason: 'interval' | 'save' | 'before-restore' | 'before-sync-overwrite' | 'before-conflict';
  sha256: string; text?: string; blob?: Blob;
}
export interface PackageEntry { spec: string; tarGz: Blob; size: number; imports: string[]; fetchedAt: number; lastUsedAt: number }  // spec: 'preview/cetz/0.4.2'
export interface FontEntry { id: string; projectId: ProjectId | null; fileName: string; blob: Blob; size: number }
export interface Diagnostic {
  path: string; package?: string; severity: 'error' | 'warning'; message: string;
  line: number; col: number; endLine: number; endCol: number;    // 1-based
}
export interface PageSize { width: number; height: number }              // points
export interface NewFile { path: string; text?: string; blob?: Blob; id?: FileId }   // a given id is kept
