import { afterEach, describe, expect, it, vi } from 'vitest';
import { e2eNumber } from './test-hook';

const at = (search: string) => vi.stubGlobal('window', { location: { search } });

// Index §5: URL parameters such as compileTimeoutMs are read only in e2e mode (?e2e=1).
describe('e2eNumber', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reads the parameter in e2e mode', () => {
    at('?e2e=1&compileTimeoutMs=2000');
    expect(e2eNumber('compileTimeoutMs', 20000)).toBe(2000);
  });

  it('ignores the parameter outside e2e mode', () => {
    at('?compileTimeoutMs=2000');
    expect(e2eNumber('compileTimeoutMs', 20000)).toBe(20000);
    at('?e2e=0&compileTimeoutMs=2000');
    expect(e2eNumber('compileTimeoutMs', 20000)).toBe(20000);
  });

  it('keeps the fallback for a missing, empty, zero or unreadable value', () => {
    for (const search of ['?e2e=1', '?e2e=1&compileTimeoutMs=', '?e2e=1&compileTimeoutMs=0', '?e2e=1&compileTimeoutMs=-5', '?e2e=1&compileTimeoutMs=soon']) {
      at(search);
      expect(e2eNumber('compileTimeoutMs', 20000), search).toBe(20000);
    }
  });

  it('keeps the fallback without a window', () => {
    expect(e2eNumber('compileTimeoutMs', 20000)).toBe(20000);
  });
});
