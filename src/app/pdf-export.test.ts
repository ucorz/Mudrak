import { describe, expect, it } from 'vitest';
import { MSG } from '../core/messages';
import { EngineRestartedError } from '../engine/client';
import { exportFailureText } from './pdf-export';

// What the dock says when a PDF export fails (spec §6.8).
describe('exportFailureText', () => {
  // Review M3 (Minor 2): an export caught by the watchdog's restart showed the client's own
  // "The engine was restarted.", which isn't one of the app's messages.
  it('says the compile was stopped when a restart caught the export', () => {
    expect(exportFailureText(new EngineRestartedError(), MSG.engineFailed)).toBe(MSG.compileTimeout);
  });

  it('names the first error of a document that has errors, and falls back for anything else', () => {
    expect(exportFailureText(new Error('error: unknown variable: x'), MSG.engineFailed)).toBe('error: unknown variable: x');
    expect(exportFailureText('crashed', MSG.engineFailed)).toBe(MSG.engineFailed);
  });
});
