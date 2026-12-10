import { describe, expect, it } from 'vitest';
import { decide, type LocalSide, type RemoteSide, type SyncBase } from './decide';

const base: SyncBase = { lastSyncedHash: 'h0', remoteRevision: 'r0' };

const localUnchanged: LocalSide = { state: 'present', hash: 'h0' };
const localChanged: LocalSide = { state: 'present', hash: 'h1' };
const localDeleted: LocalSide = { state: 'deleted' };
const localAbsent: LocalSide = { state: 'absent' };
const localNew: LocalSide = { state: 'present', hash: 'aa11' };

const remoteUnchanged: RemoteSide = { state: 'present', revision: 'r0' };
const remoteChanged = (sha256?: string): RemoteSide => ({ state: 'present', revision: 'r1', sha256 });
const remoteGone: RemoteSide[] = [{ state: 'trashed', revision: 'r0' }, { state: 'absent' }];
const remoteNew = (sha256?: string): RemoteSide => ({ state: 'present', revision: 'r9', sha256 });

describe('decide with a sync record', () => {
  it('present unchanged, present unchanged: none', () => {
    expect(decide(base, localUnchanged, remoteUnchanged)).toBe('none');
  });

  it('present changed, present unchanged: push', () => {
    expect(decide(base, localChanged, remoteUnchanged)).toBe('push');
  });

  it('present unchanged, present changed: pull', () => {
    expect(decide(base, localUnchanged, remoteChanged('h0'))).toBe('pull');
  });

  it('present changed, present changed with the same sha256: adopt', () => {
    expect(decide(base, localChanged, remoteChanged('h1'))).toBe('adopt');
  });

  it('present changed, present changed with no sha256: compare-content', () => {
    expect(decide(base, localChanged, remoteChanged())).toBe('compare-content');
  });

  it('present changed, present changed with another sha256: conflict-content', () => {
    expect(decide(base, localChanged, remoteChanged('h2'))).toBe('conflict-content');
  });

  it('deleted, present unchanged: trash-remote', () => {
    expect(decide(base, localDeleted, remoteUnchanged)).toBe('trash-remote');
    expect(decide(base, localAbsent, remoteUnchanged)).toBe('trash-remote');
  });

  it('deleted, present changed: conflict-deleted-here', () => {
    expect(decide(base, localDeleted, remoteChanged('h2'))).toBe('conflict-deleted-here');
    expect(decide(base, localAbsent, remoteChanged())).toBe('conflict-deleted-here');
  });

  it('present unchanged, trashed or absent: trash-local', () => {
    for (const remote of remoteGone) expect(decide(base, localUnchanged, remote)).toBe('trash-local');
  });

  it('present changed, trashed or absent: conflict-deleted-remote', () => {
    for (const remote of remoteGone) expect(decide(base, localChanged, remote)).toBe('conflict-deleted-remote');
  });

  it('deleted, trashed or absent: drop-record', () => {
    for (const remote of remoteGone) {
      expect(decide(base, localDeleted, remote)).toBe('drop-record');
      expect(decide(base, localAbsent, remote)).toBe('drop-record');
    }
  });
});

describe('decide without a sync record', () => {
  it('present, absent or trashed: create-remote', () => {
    for (const remote of remoteGone) expect(decide(undefined, localNew, remote)).toBe('create-remote');
  });

  it('absent, present: create-local', () => {
    expect(decide(undefined, localAbsent, remoteNew('bb22'))).toBe('create-local');
    expect(decide(undefined, localDeleted, remoteNew())).toBe('create-local');
  });

  it('present, present with the same sha256: adopt', () => {
    expect(decide(undefined, localNew, remoteNew('aa11'))).toBe('adopt');
  });

  it('present, present with no sha256: compare-content', () => {
    expect(decide(undefined, localNew, remoteNew())).toBe('compare-content');
    expect(decide(undefined, { state: 'present' }, remoteNew('aa11'))).toBe('compare-content');
  });

  it('present, present with another sha256: conflict-content', () => {
    expect(decide(undefined, localNew, remoteNew('bb22'))).toBe('conflict-content');
  });

  it('absent, absent or trashed: none', () => {
    for (const remote of remoteGone) {
      expect(decide(undefined, localAbsent, remote)).toBe('none');
      expect(decide(undefined, localDeleted, remote)).toBe('none');
    }
  });
});

describe('decide comparing content', () => {
  it("counts 'ABC' and 'abc' as the same sha256", () => {
    expect(decide(undefined, { state: 'present', hash: 'abc' }, remoteNew('ABC'))).toBe('adopt');
    expect(decide(base, { state: 'present', hash: 'ABC' }, remoteChanged('abc'))).toBe('adopt');
  });
});
