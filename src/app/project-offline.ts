import { LIMITS } from '../core/constants';
import { MSG } from '../core/messages';
import { resolveClosure } from '../core/package-closure';
import { parseSpec, scanPackageSpecs, specKey } from '../core/packages-scan';
import type { Project, ProjectId } from '../core/types';
import type { PackageCache } from '../storage/packages';
import type { ProjectStore } from '../storage/project-store';
import type { PackagesLoop } from './packages-loop';

// Offline use of one project's packages (spec §6.4, §7.2 steps 9-10, §8.3): which packages its texts
// need and which of those are not stored, "Make available offline", the download after an import,
// and the badge the project switcher shows.

export interface PackageStatus { specs: string[]; missing: string[] }

// The packages the texts import with the ones those need (from their stored imports), and which are
// not stored. A package that isn't stored has no known imports, so its own are found once it is.
export async function packageStatus(texts: string[], cache: Pick<PackageCache, 'get'>): Promise<PackageStatus> {
  const missing: string[] = [];
  const walk = await resolveClosure([...new Set(texts.flatMap(scanPackageSpecs))], {
    async load(spec) {
      const parsed = parseSpec(spec);
      const entry = parsed ? await cache.get(specKey(parsed)) : undefined;
      if (!entry) missing.push(spec);
      return { imports: entry?.imports ?? [], bytes: 0 };
    },
    maxPackages: LIMITS.packagesPerProject,
    maxBytes: LIMITS.packageBytesPerProject,
  });
  return { specs: walk.specs, missing };
}

export async function missingPackagesFor(texts: string[], cache: Pick<PackageCache, 'get'>): Promise<string[]> {
  return (await packageStatus(texts, cache)).missing;
}

// A project's text files; the packages are looked for in all of them, as the engine's compile does.
async function textsOf(store: Pick<ProjectStore, 'listFiles'>, projectId: ProjectId): Promise<string[]> {
  return (await store.listFiles(projectId)).flatMap(f => (f.text === undefined ? [] : [f.text]));
}

export async function makeAvailableOffline(
  projectId: ProjectId,
  deps: { store: Pick<ProjectStore, 'listFiles'>; loop: Pick<PackagesLoop, 'prefetch'>; warm(): void },
): Promise<{ fetched: number; missing: string[] }> {
  const result = await deps.loop.prefetch(await textsOf(deps.store, projectId), { force: true });
  // The page compiles again so a project open now picks up what arrived.
  if (result.fetched > 0) deps.warm();
  return result;
}

export interface ProjectOffline {
  afterImport(projectId: ProjectId): Promise<PackageStatus>;   // downloads when online and allowed, then reports
  make(): Promise<void>;                                       // "Make available offline" for the open project
  refresh(): Promise<void>;                                    // tells the status bar what the open project lacks
  badge(project: Project): Promise<string | null>;             // for the switcher, worked out once per updatedAt
}

export function createProjectOffline(deps: {
  store: Pick<ProjectStore, 'listFiles'>; cache: Pick<PackageCache, 'get'>; loop: PackagesLoop; projectId: ProjectId;
  warm(): void; online(): boolean; autoDownload(): boolean; onMissing(specs: string[]): void;
}): ProjectOffline {
  const badges = new Map<ProjectId, { updatedAt: number; text: string | null }>();
  const statusOf = async (id: ProjectId) => packageStatus(await textsOf(deps.store, id), deps.cache);
  const refresh = async () => {
    deps.onMissing((await statusOf(deps.projectId)).missing);
  };
  return {
    refresh,
    async afterImport(id) {
      if (deps.online() && deps.autoDownload()) {
        await makeAvailableOffline(id, { store: deps.store, loop: deps.loop, warm: deps.warm }).catch(() => undefined);
        badges.delete(id);
      }
      if (id === deps.projectId) void refresh().catch(() => undefined);
      return statusOf(id);
    },
    async make() {
      await makeAvailableOffline(deps.projectId, { store: deps.store, loop: deps.loop, warm: deps.warm });
      badges.clear();
      await refresh();
    },
    async badge(project) {
      const kept = badges.get(project.id);
      if (kept && kept.updatedAt === project.updatedAt) return kept.text;
      const { specs, missing } = await statusOf(project.id);
      const text = specs.length === 0 ? null : missing.length > 0 ? MSG.offlineNeedsPackages(missing.length) : MSG.offlineReady;
      badges.set(project.id, { updatedAt: project.updatedAt, text });
      return text;
    },
  };
}
