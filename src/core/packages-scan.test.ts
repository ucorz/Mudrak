import { describe, expect, it } from 'vitest';
import { packageUrl, parseSpec, scanPackageSpecs, specFromKey, specKey, specString } from './packages-scan';

describe('scanPackageSpecs', () => {
  it('returns unique preview specs in order of first appearance', () => {
    const text = '#import "@preview/cetz:0.4.2": canvas\n#import "@preview/cetz:0.4.2"\n#import "@preview/fletcher:0.5.8" as f';
    expect(scanPackageSpecs(text)).toEqual(['@preview/cetz:0.4.2', '@preview/fletcher:0.5.8']);
  });

  it('ignores local packages, bad names and versions without a patch number', () => {
    expect(scanPackageSpecs('#import "@local/x:1.0.0"\n#import "@preview/Bad:1.0.0"\n#import "@preview/cetz:0.4"')).toEqual([]);
  });
});

describe('parseSpec', () => {
  it('parses a preview spec', () => {
    expect(parseSpec('@preview/cetz:0.4.2')).toEqual({ namespace: 'preview', name: 'cetz', version: '0.4.2' });
  });

  it('returns null for text that is not a spec', () => {
    expect(parseSpec('cetz')).toBeNull();
  });
});

describe('spec keys and strings', () => {
  const spec = { namespace: 'preview', name: 'cetz', version: '0.4.2' };

  it('gives the PackageBlob key format', () => {
    expect(specKey(spec)).toBe('preview/cetz/0.4.2');
  });

  it('round-trips a key', () => {
    expect(specFromKey('preview/cetz/0.4.2')).toEqual(spec);
    expect(specFromKey(specKey(spec))).toEqual(spec);
  });

  it('gives the import string', () => {
    expect(specString(spec)).toBe('@preview/cetz:0.4.2');
  });
});

describe('packageUrl', () => {
  it('points at the tarball on the registry', () => {
    expect(packageUrl({ namespace: 'preview', name: 'cetz', version: '0.4.2' })).toBe('https://packages.typst.org/preview/cetz-0.4.2.tar.gz');
  });
});
