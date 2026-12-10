import { describe, expect, it } from 'vitest';
import { PREVIEW } from '../core/constants';
import { clampScale, exportPages, pageFileName, withoutSelectionLayer } from './export-images';

describe('pageFileName', () => {
  it('numbers pages from 1, padded to the digits of the total (at least 2)', () => {
    expect(pageFileName('academic-paper', 0, 12, 'png')).toBe('academic-paper-p01.png');
    expect(pageFileName('academic-paper', 9, 120, 'svg')).toBe('academic-paper-p010.svg');
    expect(pageFileName('notes', 2, 3, 'png')).toBe('notes-p03.png');
  });
});

describe('clampScale', () => {
  it('keeps a scale that fits', () => {
    expect(clampScale(595.28, 841.89, 2)).toBe(2);
  });

  it('clamps the scale for huge pages', () => {
    const s = clampScale(14400, 14400, 3);
    expect(s).toBeLessThan(3);
    expect(14400 * PREVIEW.pxPerPt * s).toBeLessThanOrEqual(16384);
    expect(Math.round(14400 * PREVIEW.pxPerPt * s)).toBeGreaterThan(16300);
  });

  it('keeps the area within 268,435,456 px', () => {
    const s = clampScale(12000, 12000, 1);
    const side = 12000 * PREVIEW.pxPerPt * s;
    expect(side * side).toBeLessThanOrEqual(268_435_456);
    expect(side).toBeLessThanOrEqual(16384);
  });
});

// A canvas that draws an SVG with HTML in it can't be read back (Chromium and WebKit say it is
// tainted), and the engine's SVG has its text-selection layer in foreignObject elements.
describe('withoutSelectionLayer', () => {
  it('removes the foreignObject text layers and keeps the drawing', () => {
    const svg = '<svg><g><path d="M0 0"/><foreignObject x="0" width="9"><h5:div class="tsel">Rich</h5:div></foreignObject></g>' +
      '<foreignObject\nx="1"><h5:div>Two\nlines</h5:div></foreignObject><use href="#a"/></svg>';
    expect(withoutSelectionLayer(svg)).toBe('<svg><g><path d="M0 0"/></g><use href="#a"/></svg>');
  });
});

describe('exportPages', () => {
  const sizes = [{ width: 100, height: 200 }, { width: 100, height: 200 }, { width: 100, height: 200 }];
  const engine = { renderPages: async (pages: number[]) => pages.map(index => ({ index, svg: `<svg data-page="${index}"></svg>` })) };

  it('gives one SVG file for one page', async () => {
    const out = await exportPages({ format: 'svg', scale: 1, pages: [1], slug: 'doc', sizes }, { engine, zip: { create: async () => new Uint8Array() } });
    expect(out.name).toBe('doc-p02.svg');
    expect(await out.blob.text()).toBe('<svg data-page="1"></svg>');
  });

  it('zips several pages, one file each', async () => {
    let zipped: { path: string; bytes: Uint8Array }[] = [];
    const zip = { create: async (files: { path: string; bytes: Uint8Array }[]) => { zipped = files; return new Uint8Array([80, 75]); } };
    const out = await exportPages({ format: 'svg', scale: 2, pages: [0, 1, 2], slug: 'doc', sizes }, { engine, zip });
    expect(out.name).toBe('doc-svg.zip');
    expect(zipped.map(f => [f.path, new TextDecoder().decode(f.bytes)])).toEqual([
      ['doc-p01.svg', '<svg data-page="0"></svg>'], ['doc-p02.svg', '<svg data-page="1"></svg>'], ['doc-p03.svg', '<svg data-page="2"></svg>'],
    ]);
    expect(new Uint8Array(await out.blob.arrayBuffer())).toEqual(new Uint8Array([80, 75]));
  });
});
