import { PREVIEW } from '../core/constants';
import { MSG } from '../core/messages';
import type { PageSize } from '../core/types';
import type { EngineClient } from '../engine/client';
import type { ZipClient } from '../import/zip-client';

// Pages as PNG or SVG (spec §6.8, M4-T06). The SVG comes from the worker (`js: false`); a PNG is that
// SVG drawn on a canvas here on the page, so typst.ts stays in the worker. One page gives one file,
// several give a zip from the zip worker. Loaded on first use.

const MAX_SIDE = 16384;
const MAX_AREA = 268_435_456;

export function pageFileName(slug: string, index: number, total: number, ext: 'png' | 'svg'): string {
  const digits = Math.max(2, String(total).length);
  return `${slug}-p${String(index + 1).padStart(digits, '0')}.${ext}`;
}

// The scale, lowered only when the canvas would pass a browser's limits: a side of 16,384 px or an
// area of 268,435,456 px. A lowered scale is rounded down, so rounding the pixels can't cross them.
export function clampScale(widthPt: number, heightPt: number, scale: number): number {
  const w = widthPt * PREVIEW.pxPerPt;
  const h = heightPt * PREVIEW.pxPerPt;
  const limit = Math.min(MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)));
  return scale <= limit ? scale : Math.floor(limit * 10_000) / 10_000;
}

// The engine's SVG carries its invisible text-selection layer as HTML in foreignObject elements. A
// canvas that draws an image with HTML in it can't be read back (Chromium and WebKit call it
// tainted), and the layer draws nothing, so the PNG is made without it. The SVG export keeps it.
const FOREIGN_OBJECT = /<foreignObject\b[\s\S]*?<\/foreignObject>/g;
export function withoutSelectionLayer(svg: string): string {
  return svg.replace(FOREIGN_OBJECT, '');
}

// The page is drawn on white, as Typst's own PNG export does for a page without a fill of its own.
// A browser that can't draw or encode it gets Mudrak's message, not its own (M4 review).
export async function rasterizeSvg(svg: string, widthPt: number, heightPt: number, scale: number): Promise<Blob> {
  const s = clampScale(widthPt, heightPt, scale);
  const width = Math.round(widthPt * PREVIEW.pxPerPt * s);
  const height = Math.round(heightPt * PREVIEW.pxPerPt * s);
  const url = URL.createObjectURL(new Blob([withoutSelectionLayer(svg)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error(MSG.imageExportFailed); });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(MSG.imageExportFailed);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(MSG.imageExportFailed))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// One page at a time, so a long document never holds more than one canvas.
export async function exportPages(
  opts: { format: 'png' | 'svg'; scale: 1 | 2 | 3; pages: number[]; slug: string; sizes: PageSize[] },
  deps: { engine: Pick<EngineClient, 'renderPages'>; zip: Pick<ZipClient, 'create'> },
): Promise<{ name: string; blob: Blob }> {
  const rendered = await deps.engine.renderPages(opts.pages);
  const files: { name: string; blob: Blob }[] = [];
  for (const page of rendered) {
    const name = pageFileName(opts.slug, page.index, opts.sizes.length, opts.format);
    const size = opts.sizes[page.index];
    if (opts.format === 'svg') files.push({ name, blob: new Blob([page.svg], { type: 'image/svg+xml' }) });
    else if (size) files.push({ name, blob: await rasterizeSvg(page.svg, size.width, size.height, opts.scale) });
  }
  if (files.length === 1) return files[0];
  const entries = await Promise.all(files.map(async f => ({ path: f.name, bytes: new Uint8Array(await f.blob.arrayBuffer()) })));
  return { name: `${opts.slug}-${opts.format}.zip`, blob: new Blob([(await deps.zip.create(entries)) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }) };
}
