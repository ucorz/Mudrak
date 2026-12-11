// WCAG contrast (spec §10 Accessibility, M6-T04), ported from gati-chitra's tests/support/contrast.ts.
// Mudrak's dark tokens are translucent (text is white at 60–92 %), so a colour is first blended over
// what lies under it: `layers` lists the element's own background and its ancestors', nearest first.
import type { Locator } from '@playwright/test';

type Rgba = [number, number, number, number];

// rgb()/rgba() in either syntax, color(srgb …) as Chromium reports color-mix(), and #rgb[a]/#rrggbb[aa].
export function parseColor(color: string): Rgba {
  const clean = color.trim();
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(clean);
  const alpha = (a: string | undefined) => (a === undefined ? 1 : a.endsWith('%') ? Number(a.slice(0, -1)) / 100 : Number(a));
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha(rgb[4])];
  const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(clean);
  if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255, alpha(srgb[4])];
  let hex = clean.replace(/^#/, '');
  if (hex.length <= 4) hex = hex.split('').map(c => c + c).join('');
  const num = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return [num(0), num(2), num(4), hex.length === 8 ? num(6) / 255 : 1];
}

const over = (top: Rgba, under: Rgba): Rgba => {
  const a = top[3];
  return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat(1) as Rgba;
};

// The opaque colour of a stack of backgrounds, nearest first, over white (the page's own canvas).
export function flatten(layers: string[]): Rgba {
  return layers.map(parseColor).reverse().reduce<Rgba>((under, top) => over(top, under), [255, 255, 255, 1]);
}

function luminance([r, g, b]: Rgba): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(foreground: string, layers: string[]): number {
  const bg = flatten(layers);
  const fg = over(parseColor(foreground), bg);
  const [light, dark] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// An element's colours as the browser computed them: its text, its border, its own background, and
// the backgrounds it sits on, nearest first (the element's own included).
export async function colorsOf(target: Locator): Promise<{ color: string; border: string; background: string; layers: string[]; under: string[] }> {
  return target.evaluate(el => {
    const layers: string[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) layers.push(getComputedStyle(node).backgroundColor);
    const style = getComputedStyle(el);
    return { color: style.color, border: style.borderTopColor, background: style.backgroundColor, layers, under: layers.slice(1) };
  });
}
