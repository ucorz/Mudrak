import { describe, expect, it } from 'vitest';
import { isSafariUA, needsBackupReminder, shouldShowSafariNotice, WEEK_MS } from './notices';

const DAY = 24 * 60 * 60 * 1000;
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

describe('isSafariUA', () => {
  it('is true for Safari on a Mac and on an iPhone', () => {
    expect(isSafariUA(MAC)).toBe(true);
    expect(isSafariUA(IPHONE)).toBe(true);
  });

  it('is false for Chrome, Edge, Firefox and the iOS shells of Chrome and Firefox', () => {
    expect(isSafariUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe(false);
    expect(isSafariUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0')).toBe(false);
    expect(isSafariUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe(false);
    expect(isSafariUA('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(isSafariUA('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15')).toBe(false);
  });
});

describe('shouldShowSafariNotice', () => {
  const now = 100 * DAY;
  it('is false when storage is persistent', () => {
    expect(shouldShowSafariNotice({ isSafari: true, persisted: true, now })).toBe(false);
  });
  it('is false outside Safari', () => {
    expect(shouldShowSafariNotice({ isSafari: false, persisted: false, now })).toBe(false);
  });
  it('is true when never shown', () => {
    expect(shouldShowSafariNotice({ isSafari: true, persisted: false, now })).toBe(true);
  });
  it('is false 6 days after the last showing and true 7 days after', () => {
    expect(shouldShowSafariNotice({ isSafari: true, persisted: false, lastShownAt: now - 6 * DAY, now })).toBe(false);
    expect(shouldShowSafariNotice({ isSafari: true, persisted: false, lastShownAt: now - 7 * DAY, now })).toBe(true);
  });
});

describe('needsBackupReminder', () => {
  const now = 100 * DAY;
  it('is a week in milliseconds', () => {
    expect(WEEK_MS).toBe(7 * DAY);
  });
  it('is true when updated 1 day ago and never copied', () => {
    expect(needsBackupReminder({ updatedAt: now - DAY, now })).toBe(true);
  });
  it('is false when copied 2 days ago', () => {
    expect(needsBackupReminder({ updatedAt: now - DAY, lastSafeCopyAt: now - 2 * DAY, now })).toBe(false);
  });
  it('is true when the last copy is 8 days old', () => {
    expect(needsBackupReminder({ updatedAt: now - DAY, lastSafeCopyAt: now - 8 * DAY, now })).toBe(true);
  });
  it('is false when not updated in 8 days', () => {
    expect(needsBackupReminder({ updatedAt: now - 8 * DAY, now })).toBe(false);
  });
  // M6-U3: a project nobody changed since it was made (the first visit's template, a new project, an
  // import) holds nothing of the user's yet, so it needs no copy.
  it('is false for a project unchanged since it was created', () => {
    expect(needsBackupReminder({ createdAt: now - DAY, updatedAt: now - DAY, now })).toBe(false);
  });
  it('is true once the project changed after it was created', () => {
    expect(needsBackupReminder({ createdAt: now - 2 * DAY, updatedAt: now - DAY, now })).toBe(true);
    expect(needsBackupReminder({ createdAt: now - DAY, updatedAt: now - DAY + 1, now })).toBe(true);
  });
});
