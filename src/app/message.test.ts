import { describe, expect, it } from 'vitest';
import { MSG } from '../core/messages';
import { lastErrorText, noteError, showMessage } from './message';

// "Copy diagnostic info" (M4-T04) reports the last error: the engine failing to start, a stopped
// compile, or an error nothing caught. Other dock messages don't count.
describe('lastErrorText', () => {
  it('keeps the last error the dock showed, and the last uncaught one', () => {
    showMessage('Saved in this browser.');
    expect(lastErrorText()).toBeUndefined();
    showMessage(MSG.compileTimeout);
    expect(lastErrorText()).toBe(MSG.compileTimeout);
    showMessage('Something else.');
    expect(lastErrorText()).toBe(MSG.compileTimeout);
    showMessage(MSG.engineFailed);
    expect(lastErrorText()).toBe(MSG.engineFailed);
    noteError('boom');
    expect(lastErrorText()).toBe('boom');
  });
});
