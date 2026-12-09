import type { IDBPDatabase } from 'idb';
import { MSG } from '../core/messages';
import type { ProjectId } from '../core/types';
import type { MudrakSchema } from '../storage/db';
import { listVersions, pruneHistory } from '../storage/history';
import type { ProjectStore } from '../storage/project-store';
import { purgeTrashedFile } from '../storage/trash';
import type { TabsApi } from './editor/tabs';
import { lazyOpen } from './lazy';
import { createHistoryKeeper } from './project-loader';
import type { Session } from './session';

// Safety nets (spec §9.3, M2-T13): local history with its dialog, and the Trash dialog. Only the tab
// that edits the project gets them (M2-T12). Trash older than 30 days and history beyond its limits
// are cleared once at startup. The dialogs load and are built when first opened.

export interface HistoryUi {
  keeper: ReturnType<typeof createHistoryKeeper>;
  openHistory(): void;
  openTrash(): void;
}

export function mountHistoryUi(deps: {
  db: IDBPDatabase<MudrakSchema>; store: ProjectStore; projectId: ProjectId; session: Session;
  tabs(): TabsApi | null; flush(): Promise<void>; notify(text: string): void;
}): HistoryUi {
  const { db, store, projectId, session } = deps;
  const keeper = createHistoryKeeper(db, store, projectId);
  const now = Date.now();
  void store.purgeExpired(now).catch(() => 0);
  void pruneHistory(db, now).catch(() => 0);

  const failed = () => deps.notify(MSG.openFailed);
  return {
    keeper,
    openHistory: lazyOpen(() => import('./dialogs/history').then(m => m.mountHistoryDialog({
      current() {
        const path = deps.tabs()?.active() ?? session.openPath();
        const text = path === session.openPath() ? session.text(path) : undefined;
        return text === undefined ? null : { path, text };
      },
      versions: async path => {
        const file = await store.readFile(projectId, path);
        return file ? listVersions(db, file.id) : [];
      },
      // The current text is kept as a version first, so a restore can be undone the same way.
      async restore(path, text) {
        await deps.flush();
        await keeper.record(path, 'before-restore');
        await store.writeText(projectId, path, text);
        await session.resync();
        deps.tabs()?.showText(path);
      },
      notify: deps.notify,
    })), failed),
    openTrash: lazyOpen(() => import('./dialogs/trash').then(m => m.mountTrashDialog({
      files: () => store.listTrashedFiles(projectId),
      projects: () => store.listTrashedProjects(),
      async restoreFile(file) {
        await store.restorePath(projectId, file.id);
        await session.resync();
      },
      async purgeFile(file) {
        await purgeTrashedFile(db, file.id);
      },
      restoreProject: project => store.restoreProject(project.id),
      purgeProject: project => store.purgeProject(project.id),
      notify: deps.notify,
    })), failed),
  };
}
