import { loadFonts, type BeforeBuildFn } from '@myriaddreamin/typst.ts/options.init';

// The default fonts come from public/fonts/ (M1-T06), never from typst.ts's jsDelivr defaults.
// Each `info` is what the font builder's getFontInfo returned: `{ info: FontInfo[], conditions }`.
interface FontInfoResult { info: unknown[]; conditions?: unknown[] }
interface FontManifest { version: number; lazy: boolean; fonts: { file: string; info?: FontInfoResult }[] }

// Builds the compiler's font loader from fonts/manifest.json. With `lazy`, each face is fetched
// only when a document first uses it (spec §6.3). typst.ts reads lazy fonts with synchronous XHR and
// turns a failed request into empty bytes without an error, so the first URL is checked up front:
// a wrong base path then fails init loudly instead of producing documents without text. The check is
// a GET, because the service worker answers only GETs (spec §8.1) and a HEAD would fail offline;
// only an HTTP error fails, since a network error says nothing about the path.
export async function fontLoader(
  manifestUrl: string,
  onProgress: (loaded: number, total: number) => void,
): Promise<BeforeBuildFn> {
  const res = await fetch(manifestUrl);
  if (!res.ok) throw new Error(`Font list not found (HTTP ${res.status}).`);
  const manifest = (await res.json()) as FontManifest;
  const urlOf = (file: string) => new URL(file, manifestUrl).href;

  if (manifest.lazy && manifest.fonts.every(f => f.info !== undefined)) {
    const first = manifest.fonts[0];
    if (first) {
      const probe = await fetch(urlOf(first.file)).catch(() => null);
      await probe?.body?.cancel();
      if (probe && !probe.ok) throw new Error(`Fonts not found at ${urlOf(first.file)} (HTTP ${probe.status}).`);
    }
    // A lazy font is the getFontInfo result spread out, plus the URL; nesting it under `info`
    // makes the compiler throw "invalid type … expected a sequence".
    return loadFonts(manifest.fonts.map(f => ({ ...(f.info as FontInfoResult), url: urlOf(f.file) })));
  }

  const buffers: Uint8Array[] = [];
  for (const [i, f] of manifest.fonts.entries()) {
    const font = await fetch(urlOf(f.file));
    if (!font.ok) throw new Error(`Font ${f.file} not found (HTTP ${font.status}).`);
    buffers.push(new Uint8Array(await font.arrayBuffer()));
    onProgress(i + 1, manifest.fonts.length);
  }
  return loadFonts(buffers);
}
