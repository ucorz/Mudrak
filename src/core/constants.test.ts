import { describe, expect, it } from 'vitest';
import { BRAND, CACHE_PREFIX, ENGINE, FONT_FILES, LIMITS, PREVIEW, SETTINGS_KEYS, TIMING } from './constants';

describe('constants', () => {
  it('LIMITS.maxFileBytes is 50 MiB', () => {
    expect(LIMITS.maxFileBytes).toBe(52428800);
  });

  it('TIMING.compileTimeoutMs is 20 s', () => {
    expect(TIMING.compileTimeoutMs).toBe(20000);
  });

  it('ENGINE pins typst.ts, Typst and the font assets tag', () => {
    expect(ENGINE).toEqual({ tsVersion: '0.8.0-rc4', typstVersion: '0.15.1', assetsTag: 'v0.15.1' });
  });

  it('FONT_FILES lists the 17 default fonts', () => {
    expect(FONT_FILES.length).toBe(17);
  });

  it('CACHE_PREFIX is mudrak-', () => {
    expect(CACHE_PREFIX).toBe('mudrak-');
  });

  it('BRAND.siteUrl uses the case-sensitive base path', () => {
    expect(BRAND.siteUrl).toBe('https://ucorz.github.io/Mudrak/');
  });

  it('every SETTINGS_KEYS value is namespaced and versioned', () => {
    for (const key of Object.values(SETTINGS_KEYS)) expect(key.startsWith('mudrak:v1:'), key).toBe(true);
  });

  it('PREVIEW.zoomSteps is sorted ascending and includes 1', () => {
    const steps = [...PREVIEW.zoomSteps];
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps).toContain(1);
  });
});
