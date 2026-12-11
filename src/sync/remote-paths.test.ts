import { describe, expect, it } from 'vitest';
import type { DriveFile } from './drive-client';
import { FOLDER_MIME } from './drive-http';
import { remotePaths } from './remote-paths';

const folder = (id: string, name: string, parent: string): DriveFile => ({ id, name, mimeType: FOLDER_MIME, parents: [parent] });
const file = (id: string, name: string, parent: string): DriveFile => ({ id, name, mimeType: 'text/plain', parents: [parent] });

describe('remotePaths', () => {
  it('maps nested files to project-relative paths and skips files outside the project folder', () => {
    const files = [
      file('x', 'x.typ', 'b'),
      folder('a', 'a', 'project'),
      folder('b', 'b', 'a'),
      file('main', 'main.typ', 'project'),
      file('stray', 'stray.typ', 'elsewhere'),
      folder('other', 'other', 'projects-folder'),
      file('lost', 'lost.typ', 'other'),
      { id: 'orphan', name: 'orphan.typ', mimeType: 'text/plain' },
    ];
    expect(remotePaths(files, 'project')).toEqual(new Map([['x', 'a/b/x.typ'], ['a', 'a'], ['b', 'a/b'], ['main', 'main.typ']]));
  });

  it('survives a loop of parents', () => {
    const files = [folder('a', 'a', 'b'), folder('b', 'b', 'a'), file('x', 'x.typ', 'a')];
    expect(remotePaths(files, 'project')).toEqual(new Map());
  });
});
