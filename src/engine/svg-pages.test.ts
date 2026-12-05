import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PageSize } from '../core/types';
import { splitSvgPages } from './svg-pages';

// Real renderer output (tests/fixtures/svg-samples.json, captured in M1-T08 with js: false).
interface Sample { sizes: PageSize[]; svg: string; svgRecompiled?: string }
const samples = JSON.parse(readFileSync('tests/fixtures/svg-samples.json', 'utf8')) as { links: Sample; rich: Sample; tiling: Sample };

const allPages = (sample: Sample, svg = sample.svg) => {
  const doc = splitSvgPages(svg, sample.sizes);
  return Array.from({ length: doc.pageCount }, (_, i) => doc.page(i));
};
const definedIds = (page: string) =>
  [...page.matchAll(/<defs\b[^>]*>([\s\S]*?)<\/defs>/g)].flatMap(m => [...m[1].matchAll(/\sid="([^"]+)"/g)].map(id => id[1]));
const referencedIds = (page: string) => [...page.matchAll(/(?:href="#|url\(#)([^")]+)/g)].map(m => m[1]);

describe('splitSvgPages', () => {
  it('gives one SVG per page, framed on that page', () => {
    const doc = splitSvgPages(samples.links.svg, samples.links.sizes);
    expect(doc.pageCount).toBe(2);
    const second = doc.page(1);
    const { width, height } = samples.links.sizes[1];
    expect(second.startsWith('<svg ')).toBe(true);
    expect(second.endsWith('</svg>')).toBe(true);
    expect(second.match(/class="typst-page"/g)).toHaveLength(1);
    expect(second).toContain(`viewBox="0 842 ${width} ${height}"`);
    expect(second).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
    expect(second).toContain('.pseudo-link');
  });

  it('turns location links into #loc- hrefs, so no inline handler reaches the page', () => {
    const first = splitSvgPages(samples.links.svg, samples.links.sizes).page(0);
    expect(samples.links.svg).toContain('onclick="handleTypstLocation(this, 2, 70.86614, 70.86614); return false"');
    expect(first).toContain('xlink:href="#loc-2x70.86614x70.86614"');
    expect(first).not.toMatch(/\son[a-z]+=/i);
    expect(first).toContain('xlink:href="javascript:alert(1)"');   // left for the link guard
  });

  // The renderer itself references some glyphs it never defines (glyphs without an outline, such
  // as spaces), so "every one it uses" means every one the document defines.
  it('rewrites location links inside definitions too, such as a link in a tiling', () => {
    const { tiling } = samples;
    expect(tiling.svg).toContain('onclick="handleTypstLocation(this, 2, 0, 0); return false"');
    const [first] = allPages(tiling);
    expect(first).toContain('xlink:href="#loc-2x0x0"');
    expect(first).not.toMatch(/\son[a-z]+=/i);
  });

  it('keeps only the definitions a page uses, and every one it uses', () => {
    for (const sample of [samples.links, samples.rich]) {
      const inDocument = new Set(definedIds(sample.svg));
      for (const page of allPages(sample)) {
        const defined = new Set(definedIds(page));
        const referenced = referencedIds(page).filter(id => inDocument.has(id));
        expect(referenced.filter(id => !defined.has(id))).toEqual([]);
        expect([...defined].filter(id => !referenced.includes(id))).toEqual([]);
      }
    }
    const [one, two] = allPages(samples.rich);
    expect(definedIds(two).length).toBeLessThan(definedIds(one).length);
  });

  it('gives the same page markup after a recompile that reorders the definitions', () => {
    const { rich } = samples;
    expect(rich.svgRecompiled).not.toBe(rich.svg);
    expect(allPages(rich, rich.svgRecompiled)).toEqual(allPages(rich));
  });

  it('never contains a script or an event handler', () => {
    for (const page of [...allPages(samples.links), ...allPages(samples.rich), ...allPages(samples.tiling)]) {
      expect(page).not.toMatch(/<script|\son[a-z]+=/i);
    }
  });

  it('refuses markup it does not recognise', () => {
    expect(() => splitSvgPages('<div></div>', [])).toThrow('Unexpected SVG');
    expect(() => splitSvgPages(samples.links.svg, samples.links.sizes.slice(0, 1))).toThrow('2 pages');
  });
});
