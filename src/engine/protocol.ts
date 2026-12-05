import type { Diagnostic, PageSize } from '../core/types';

// Messages between the page and src/engine/engine.worker.ts (spec §5). Binary payloads are transferred.
export type ToEngine =
  | { t: 'init'; module: WebAssembly.Module | string; rendererUrl: string; fontManifestUrl: string }
  | { t: 'openProject'; mainFile: string; files: EngineFile[]; packages: PackageBlob[]; fonts: ArrayBuffer[]; fontKey: string }
  | { t: 'updateFile'; file: EngineFile }          // add or change
  | { t: 'removeFile'; path: string }
  | { t: 'addPackage'; pkg: PackageBlob }
  | { t: 'compile'; reqId: number; mainFile: string; inputs?: Record<string, string> }
  | { t: 'renderPages'; reqId: number; pages: number[] }
  | { t: 'exportPdf'; reqId: number; mainFile: string }
  | { t: 'query'; reqId: number; mainFile: string; selector: string; field?: string };
export type FromEngine =
  | { t: 'ready'; typstVersion: string }
  | { t: 'progress'; phase: 'engine' | 'fonts'; loaded: number; total: number }
  | { t: 'compiled'; reqId: number; ok: boolean; ms: number; pages: PageSize[];
      diagnostics: Diagnostic[]; missingPackages: string[] }
  | { t: 'pages'; reqId: number; pages: RenderedPage[] }
  | { t: 'pdf'; reqId: number; bytes: ArrayBuffer }           // transferred
  | { t: 'queryResult'; reqId: number; value: unknown }
  | { t: 'error'; reqId?: number; message: string };
export interface EngineFile { path: string; text?: string; bytes?: ArrayBuffer }  // exactly one set
export interface PackageBlob { spec: string; tarGz: ArrayBuffer }                  // 'preview/cetz/0.4.2'
export interface RenderedPage { index: number; svg: string }
export interface EngineProgress { phase: 'engine' | 'fonts'; loaded: number; total: number }
