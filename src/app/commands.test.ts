import { describe, expect, it } from 'vitest';
import { listCommands, registerCommand } from './commands';

describe('commands', () => {
  it('lists commands in the order they were registered; a repeated id replaces the earlier one', () => {
    registerCommand({ id: 't-one', title: 'One', run: () => undefined });
    registerCommand({ id: 't-two', title: 'Two', run: () => undefined });
    registerCommand({ id: 't-one', title: 'One again', run: () => undefined });
    expect(listCommands().filter(c => c.id.startsWith('t-')).map(c => c.title)).toEqual(['One again', 'Two']);
  });
});
