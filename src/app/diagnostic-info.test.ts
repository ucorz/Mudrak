import { describe, expect, it } from 'vitest';
import { diagnosticInfo } from './diagnostic-info';

const base = { appVersion: '0.4.0', typstVersion: '0.15.1', tsVersion: '0.8.0-rc4', userAgent: 'Mozilla/5.0 (Test)' };

describe('diagnosticInfo', () => {
  it('gives one line per field', () => {
    expect(diagnosticInfo(base).split('\n')).toEqual(['Mudrak 0.4.0', 'Typst 0.15.1', 'typst.ts 0.8.0-rc4', 'Browser: Mozilla/5.0 (Test)', 'Last error: none']);
  });

  it('gives the last error on one line', () => {
    expect(diagnosticInfo({ ...base, lastError: 'The engine failed.\nat line 2' })).toContain('Last error: The engine failed. at line 2');
  });

  it('never contains the word token', () => {
    const out = diagnosticInfo({ ...base, userAgent: 'Agent token/1', lastError: 'GET /x?access_token=abc123 failed: TOKEN expired' });
    expect(out.toLowerCase()).not.toContain('token');
    expect(out).not.toContain('abc123');
  });
});
