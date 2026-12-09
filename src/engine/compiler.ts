import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { MemoryAccessModel } from '@myriaddreamin/typst.ts/fs/memory';
import { disableDefaultFontAssets, type BeforeBuildFn, loadFonts, withAccessModel, withPackageRegistry } from '@myriaddreamin/typst.ts/options.init';
import type { TypstCompiler, TypstWorld } from '@myriaddreamin/typst.ts/compiler';
import type { RawDiagnostic } from '../core/diagnostics';
import { specFromKey, specString } from '../core/packages-scan';
import type { EngineFile, PackageBlob } from './protocol';
import { createCachedRegistry } from './registry';
import { shouldEvict } from './watchdog';

// The fonts a project brings (its own font files and the installed packs) and the key naming them.
export interface ProjectFonts { key: string; data: ArrayBuffer[] }

export interface EngineCompiler {
  openProject(files: EngineFile[], packages?: PackageBlob[], fonts?: ProjectFonts): void;   // without fonts, the current ones stay
  updateFile(file: EngineFile): void;
  removeFile(path: string): void;
  addPackage(pkg: PackageBlob): void;
  compile(mainFile: string, inputs?: Record<string, string>): Promise<{ result?: Uint8Array; diagnostics: RawDiagnostic[]; missingPackages: string[] }>;
  query(mainFile: string, selector: string, field?: string): Promise<unknown>;
  exportPdf(mainFile: string): Promise<Uint8Array>;
}

// Project files live at the VFS root (spec §6.2): `main.typ` is `/main.typ`, and documents compile
// with `root: '/'`, so both relative and absolute paths inside a project resolve.
const vfsPath = (path: string) => `/${path.replace(/^\/+/, '')}`;

// A project file as kept for a rebuild: binary content as a Blob, which the browser may keep out of
// the worker's heap, since the compiler holds its own copy.
type Kept = { path: string; text: string } | { path: string; blob: Blob };

// The WASM compiler inside typst.ts's driver has free(), which the driver doesn't expose (0.8.0-rc4,
// esm/compiler.mjs: TypstCompilerDriver.compiler). Freeing it gives its memory (fonts, caches) back at
// once instead of when the garbage collector gets to it, before a new compiler takes its own.
const release = (old: TypstCompiler) => {
  try {
    (old as unknown as { compiler?: { free?(): void } }).compiler?.free?.();
  } catch {
    // Already freed: nothing to give back.
  }
};

export async function createEngineCompiler(module: WebAssembly.Module | string, fonts: BeforeBuildFn): Promise<EngineCompiler> {
  // One access model and one registry for the worker (spec §6.1 item 5): packages are extracted into
  // the access model once, and every compiler built here reads them from it.
  const accessModel = new MemoryAccessModel();
  const registry = createCachedRegistry(accessModel);
  // The project's fonts, kept as Blobs for the next compiler, and the key naming them (spec §5).
  let fontKey = '';
  let projectFonts: Blob[] = [];
  // The default fonts first, then the project's, read from their Blobs only for the build.
  const build = async () => {
    const added = await Promise.all(projectFonts.map(async blob => new Uint8Array(await blob.arrayBuffer())));
    const built = createTypstCompiler();
    await built.init({ getModule: () => module, beforeBuild: [disableDefaultFontAssets(), fonts, loadFonts(added), withAccessModel(accessModel), withPackageRegistry(registry)] });
    return built;
  };
  // null: the next request starts a new compiler (a missed package arrived, or the fonts changed).
  let compiler: TypstCompiler | null = await build();

  // The compiler remembers a package miss (seen with 0.8.0-rc4): it doesn't ask the registry again
  // after a recompile, reset() or evictCache(0) alone. Only a real source change followed by
  // evictCache(0) clears it, an undocumented interplay (engine notes). So the misses are kept here, and
  // a package that arrives for one of them makes the next request start a new compiler, which has no
  // memory (same WASM instance, about 15 ms), with the project files put back. Fonts can only be added
  // when a compiler initialises, so a new font key does the same (M3-T07).
  const missed = new Set<string>();
  const kept = new Map<string, Kept>();
  const put = (file: EngineFile) => {
    if (file.text !== undefined) {
      compiler?.addSource(vfsPath(file.path), file.text);
      kept.set(file.path, { path: file.path, text: file.text });
      return;
    }
    const bytes = file.bytes ?? new ArrayBuffer(0);
    compiler?.mapShadow(vfsPath(file.path), new Uint8Array(bytes));
    kept.set(file.path, { path: file.path, blob: new Blob([bytes]) });
  };
  // The old compiler is freed first, so two never hold the fonts at once. Until a new one is complete
  // there is none: a failed build or file read is tried again on the next request.
  const restart = () => {
    if (compiler) release(compiler);
    compiler = null;
  };
  const current = async (): Promise<TypstCompiler> => {
    if (compiler) return compiler;
    const next = await build();
    try {
      for (const file of kept.values()) {
        if ('text' in file) next.addSource(vfsPath(file.path), file.text);
        else next.mapShadow(vfsPath(file.path), new Uint8Array(await file.blob.arrayBuffer()));
      }
    } catch (error) {
      release(next);
      throw error;
    }
    // A new compiler has missed nothing yet.
    missed.clear();
    compiler = next;
    return next;
  };
  const addPackage = (pkg: PackageBlob) => {
    registry.add(pkg);
    const spec = specFromKey(pkg.spec);
    if (spec && missed.has(specString(spec))) restart();
  };

  // Memoized results of every compiled version stay in WASM memory until evicted, so every 20th
  // successful compile evicts what 30 evictions haven't used (spec §6.5). 0.7.0 has no evictCache. A
  // compile after an eviction may ask the registry about a missed package again; it answers from its
  // cache and the miss is recorded again, so `missed` stays right (registry.test.ts, engine notes).
  let succeeded = 0;
  const evictNow = async () => {
    const c = compiler;
    if (!c || typeof c.evictCache !== 'function') return;
    try {
      await c.evictCache(30);
    } catch {
      // Eviction only gives memory back; if it fails, the cache stays as it was.
    }
  };

  // `inputs: undefined` would keep the previous sys.inputs (engine notes), so `{}` is always passed.
  const snapshot = (mainFile: string, inputs: Record<string, string> = {}) => ({ mainFilePath: vfsPath(mainFile), root: '/', inputs });
  // runWithWorld frees the world only when its callback returns (no try/finally in 0.8.0-rc4), so a
  // throwing callback would leak the world's WASM memory. The callback never throws: the error is
  // carried out and thrown once the world is freed. Every world use can miss a package.
  const withWorld = async <T>(mainFile: string, inputs: Record<string, string> | undefined, fn: (world: TypstWorld) => Promise<T>): Promise<T> => {
    const out = await (await current()).runWithWorld(snapshot(mainFile, inputs), async world => {
      try {
        return { value: await fn(world) };
      } catch (error) {
        return { error };
      } finally {
        for (const spec of registry.takeMisses()) missed.add(spec);
      }
    });
    if ('error' in out) throw out.error;
    return out.value;
  };

  return {
    openProject(files, packages = [], fonts) {
      if (fonts && fonts.key !== fontKey) {
        fontKey = fonts.key;
        projectFonts = fonts.data.map(data => new Blob([data]));
        restart();
      }
      compiler?.resetShadow();
      kept.clear();
      files.forEach(put);
      packages.forEach(addPackage);
    },
    updateFile: put,
    removeFile(path) {
      compiler?.unmapShadow(vfsPath(path));
      kept.delete(path);
    },
    addPackage,
    // world.compile() reports warnings even when the document builds, which compile() with an
    // artifact format drops (seen with 0.8.0-rc4), so the check and the export are two steps.
    async compile(mainFile, inputs) {
      const before = new Set(missed);
      const out = await withWorld(mainFile, inputs, async world => {
        const checked = await world.compile({ diagnostics: 'full' });
        const diagnostics: RawDiagnostic[] = [...(checked.diagnostics ?? [])];
        if (checked.hasError) return { diagnostics };
        const vector = await world.vector({ diagnostics: 'full' });
        return { result: vector.result, diagnostics: [...diagnostics, ...(vector.diagnostics ?? [])] };
      });
      if (out.result) {
        succeeded += 1;
        if (shouldEvict(succeeded)) await evictNow();
      }
      // A miss from an earlier compile is never asked again, so it counts while an error still names it.
      const named = (spec: string) => out.diagnostics.some(d => d.message.includes(spec));
      return { ...out, missingPackages: [...missed].filter(spec => !before.has(spec) || named(spec)) };
    },
    // compiler.query() queries a world that hasn't compiled yet ("document is not compiled" in
    // 0.8.0-rc4), so the world is compiled first and queried directly; world.query parses the JSON.
    // A document with errors gives no PDF; the message names the first error.
    exportPdf(mainFile) {
      return withWorld(mainFile, undefined, async world => {
        const checked = await world.compile({ diagnostics: 'full' });
        const first = (checked.diagnostics ?? []).find(d => d.severity === 'error');
        if (checked.hasError) throw new Error(first ? `Export failed: ${first.message}` : 'Export failed: the document has errors.');
        const out = await world.pdf({ diagnostics: 'full' });
        if (!out.result) throw new Error('Export failed: the engine gave no PDF.');
        return out.result;
      });
    },
    query(mainFile, selector, field) {
      return withWorld(mainFile, undefined, async world => {
        const checked = await world.compile({ diagnostics: 'full' });
        if (checked.hasError) {
          const first = (checked.diagnostics ?? []).find(d => d.severity === 'error');
          throw new Error(first ? `Query failed: ${first.message}` : 'Query failed: the document has errors.');
        }
        return world.query<unknown>({ selector, field });
      });
    },
  };
}
