import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { disableDefaultFontAssets, type BeforeBuildFn } from '@myriaddreamin/typst.ts/options.init';
import type { TypstWorld } from '@myriaddreamin/typst.ts/compiler';
import type { RawDiagnostic } from '../core/diagnostics';
import type { EngineFile } from './protocol';

export interface EngineCompiler {
  openProject(files: EngineFile[]): void;
  updateFile(file: EngineFile): void;
  removeFile(path: string): void;
  compile(mainFile: string, inputs?: Record<string, string>): Promise<{ result?: Uint8Array; diagnostics: RawDiagnostic[] }>;
  query(mainFile: string, selector: string, field?: string): Promise<unknown>;
  exportPdf(mainFile: string): Promise<Uint8Array>;
}

// Project files live at the VFS root (spec §6.2): `main.typ` is `/main.typ`, and documents compile
// with `root: '/'`, so both relative and absolute paths inside a project resolve.
const vfsPath = (path: string) => `/${path.replace(/^\/+/, '')}`;

export async function createEngineCompiler(module: WebAssembly.Module | string, fonts: BeforeBuildFn): Promise<EngineCompiler> {
  const compiler = createTypstCompiler();
  await compiler.init({ getModule: () => module, beforeBuild: [disableDefaultFontAssets(), fonts] });

  const put = (file: EngineFile) => {
    if (file.text !== undefined) compiler.addSource(vfsPath(file.path), file.text);
    else compiler.mapShadow(vfsPath(file.path), new Uint8Array(file.bytes ?? new ArrayBuffer(0)));
  };
  // `inputs: undefined` would keep the previous sys.inputs (engine notes), so `{}` is always passed.
  const snapshot = (mainFile: string, inputs: Record<string, string> = {}) => ({ mainFilePath: vfsPath(mainFile), root: '/', inputs });
  // runWithWorld frees the world only when its callback returns (no try/finally in 0.8.0-rc4), so a
  // throwing callback would leak the world's WASM memory. The callback never throws: the error is
  // carried out and thrown once the world is freed.
  const withWorld = async <T>(mainFile: string, inputs: Record<string, string> | undefined, fn: (world: TypstWorld) => Promise<T>): Promise<T> => {
    const out = await compiler.runWithWorld(snapshot(mainFile, inputs), async world => {
      try {
        return { value: await fn(world) };
      } catch (error) {
        return { error };
      }
    });
    if ('error' in out) throw out.error;
    return out.value;
  };

  return {
    openProject(files) {
      compiler.resetShadow();
      files.forEach(put);
    },
    updateFile: put,
    removeFile(path) {
      compiler.unmapShadow(vfsPath(path));
    },
    // world.compile() reports warnings even when the document builds, which compile() with an
    // artifact format drops (seen with 0.8.0-rc4), so the check and the export are two steps.
    compile(mainFile, inputs) {
      return withWorld(mainFile, inputs, async world => {
        const checked = await world.compile({ diagnostics: 'full' });
        const diagnostics: RawDiagnostic[] = [...(checked.diagnostics ?? [])];
        if (checked.hasError) return { diagnostics };
        const out = await world.vector({ diagnostics: 'full' });
        return { result: out.result, diagnostics: [...diagnostics, ...(out.diagnostics ?? [])] };
      });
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
