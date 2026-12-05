import { PREVIEW } from '../../core/constants';

// Preview zoom (spec §6.7): fit width (the default), fit page, and 25–400 % in PREVIEW.zoomSteps.
// A zoom of 1 shows a page at its CSS size: 1 pt is PREVIEW.pxPerPt CSS pixels.
const STEPS = PREVIEW.zoomSteps;
const MIN = STEPS[0];
const MAX = STEPS[STEPS.length - 1];
// Zoom levels come from divisions, so a level within this of a step counts as that step.
const EPSILON = 1e-6;

const clamp = (zoom: number) => Math.min(MAX, Math.max(MIN, zoom));

export function fitWidthZoom(containerPx: number, pageWidthPt: number): number {
  return clamp(containerPx / (pageWidthPt * PREVIEW.pxPerPt));
}

export function fitPageZoom(containerW: number, containerH: number, pageWpt: number, pageHpt: number): number {
  return clamp(Math.min(containerW / (pageWpt * PREVIEW.pxPerPt), containerH / (pageHpt * PREVIEW.pxPerPt)));
}

export function nextZoom(current: number, dir: 1 | -1): number {
  if (dir === 1) return STEPS.find(step => step > current + EPSILON) ?? MAX;
  return [...STEPS].reverse().find(step => step < current - EPSILON) ?? MIN;
}
