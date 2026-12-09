import { buildManifest } from '../core/manifest';
import { basename } from '../core/paths';
import type { ProjectId } from '../core/types';
import { createZipClient, type ZipClient } from '../import/zip-client';
import type { ProjectStore } from '../storage/project-store';
import { slugify } from './download';

// Project exports (spec §6.8): the whole project as `<project-slug>.zip` with `.typst-manifest.json`
// (§11.2), and the file open in the editor. The last keystrokes are saved first. The zip is built in
// the zip worker, started on first use.

export interface ProjectExporter { zip(): Promise<void>; currentFile(): Promise<void> }

const MANIFEST = '.typst-manifest.json';

export function createProjectExporter(deps: {
  store: ProjectStore; projectId: ProjectId; flush(): Promise<void>; openPath(): string;
  download(blob: Blob, filename: string): void; notify(text: string): void;
  copied?(): void;   // the project zip was handed to the browser: a copy now exists outside it (M3-T09)
}): ProjectExporter {
  const { store, projectId } = deps;
  let zip: ZipClient | null = null;
  const reported = (work: () => Promise<void>) => work().catch((err: unknown) => deps.notify(err instanceof Error ? err.message : String(err)));

  return {
    zip: () => reported(async () => {
      await deps.flush();
      const [project, files] = await Promise.all([store.getProject(projectId), store.listFiles(projectId)]);
      if (!project) return;
      const encoder = new TextEncoder();
      const entries = await Promise.all(files.map(async f => ({
        path: f.path,
        bytes: f.text !== undefined ? encoder.encode(f.text) : new Uint8Array(await (f.blob ?? new Blob([])).arrayBuffer()),
      })));
      const manifest = buildManifest(project, files, __APP_VERSION__);
      entries.push({ path: MANIFEST, bytes: encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`) });
      zip ??= createZipClient();
      const bytes = await zip.create(entries);
      deps.download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${slugify(project.name)}.zip`);
      deps.copied?.();
    }),

    // A user file downloads as application/octet-stream (spec §12.2 item 3).
    currentFile: () => reported(async () => {
      await deps.flush();
      const path = deps.openPath();
      const file = path ? await store.readFile(projectId, path) : undefined;
      if (!file) return;
      const content = file.text !== undefined ? new Blob([file.text]) : (file.blob ?? new Blob([]));
      deps.download(new Blob([content], { type: 'application/octet-stream' }), basename(path));
    }),
  };
}
