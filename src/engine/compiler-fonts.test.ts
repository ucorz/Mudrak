import { readFileSync } from 'node:fs';
import { loadFonts } from '@myriaddreamin/typst.ts/options.init';
import { describe, expect, it } from 'vitest';
import { createEngineCompiler } from './compiler';

// The real compiler WASM, in Node (M3-T07): fonts sent with a project are registered when the font key
// changes, and stay through the rebuild a newly arrived package causes (M3-T05).
const wasm = 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm';
const make = () => createEngineCompiler(
  new WebAssembly.Module(readFileSync(wasm)),
  loadFonts([new Uint8Array(readFileSync('public/fonts/LibertinusSerif-Regular.otf'))]),
);
const bytesOf = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const sansSc = () => bytesOf('public/font-packs/NotoSansSC-Regular.otf');
const doc = { path: 'main.typ', text: '#text(font: "Noto Sans SC")[中文]\n' };
const unknownFont = (out: { diagnostics: { message: string }[] }) => out.diagnostics.filter(d => d.message.includes('unknown font family'));

describe('project fonts in the real compiler', () => {
  it('a font sent with the project is used, and dropped again with an empty key', async () => {
    const compiler = await make();
    compiler.openProject([doc]);
    expect(unknownFont(await compiler.compile('main.typ')).map(d => d.message)).toEqual(['unknown font family: noto sans sc']);

    const font = sansSc();
    compiler.openProject([doc, { path: 'fonts/NotoSansSC-Regular.otf', bytes: font }], [], { key: 'fonts/NotoSansSC-Regular.otf:x', data: [font] });
    const out = await compiler.compile('main.typ');
    expect(unknownFont(out)).toEqual([]);
    expect(out.result?.byteLength).toBeGreaterThan(0);

    compiler.openProject([doc], [], { key: '', data: [] });
    expect(unknownFont(await compiler.compile('main.typ'))).toHaveLength(1);
  }, 60_000);

  it('the fonts stay when a missed package arrives and the compiler starts again', async () => {
    const compiler = await make();
    const text = `#import "@preview/hello:0.1.0": hello\n#hello("Typst")\n${doc.text}`;
    compiler.openProject([{ path: 'main.typ', text }], [], { key: 'k', data: [sansSc()] });
    expect((await compiler.compile('main.typ')).missingPackages).toEqual(['@preview/hello:0.1.0']);
    compiler.addPackage({ spec: 'preview/hello/0.1.0', tarGz: bytesOf('tests/fixtures/packages/preview-hello-0.1.0.tar.gz') });
    const out = await compiler.compile('main.typ');
    expect(out.missingPackages).toEqual([]);
    expect(out.diagnostics).toEqual([]);
  }, 60_000);

  it('a file that is not a font does not stop the project compiling', async () => {
    const compiler = await make();
    compiler.openProject([{ path: 'main.typ', text: '= Fine\n' }], [], { key: 'bad.ttf:0', data: [new Uint8Array([1, 2, 3, 4]).buffer] });
    const out = await compiler.compile('main.typ');
    expect(out.diagnostics).toEqual([]);
    expect(out.result?.byteLength).toBeGreaterThan(0);
  }, 60_000);
});
