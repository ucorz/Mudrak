import { PACKAGES } from './constants';

export interface PackageSpec { namespace: string; name: string; version: string }

// Only `preview` packages come from the registry; `@local` imports are ignored.
// A fresh RegExp per call keeps the `g` flag's lastIndex from leaking between calls.
const SCAN_PATTERN = '@preview\\/([a-z0-9][a-z0-9-]*):(\\d+\\.\\d+\\.\\d+)';
const SPEC_RE = new RegExp(`^${SCAN_PATTERN}$`);
const KEY_RE = /^preview\/([a-z0-9][a-z0-9-]*)\/(\d+\.\d+\.\d+)$/;

// Unique '@preview/<name>:<version>' strings, in order of first appearance.
export function scanPackageSpecs(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(new RegExp(SCAN_PATTERN, 'g'))) {
    found.add(`@preview/${match[1]}:${match[2]}`);
  }
  return [...found];
}

export function parseSpec(spec: string): PackageSpec | null {
  const match = SPEC_RE.exec(spec);
  return match ? { namespace: 'preview', name: match[1], version: match[2] } : null;
}

// The PackageBlob.spec format (spec §15).
export function specKey(spec: PackageSpec): string {
  return `${spec.namespace}/${spec.name}/${spec.version}`;
}

export function specFromKey(key: string): PackageSpec | null {
  const match = KEY_RE.exec(key);
  return match ? { namespace: 'preview', name: match[1], version: match[2] } : null;
}

export function specString(spec: PackageSpec): string {
  return `@${spec.namespace}/${spec.name}:${spec.version}`;
}

export function packageUrl(spec: PackageSpec): string {
  return `${PACKAGES.registry}${spec.name}-${spec.version}.tar.gz`;
}
