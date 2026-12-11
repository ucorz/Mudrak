import { describe, expect, it } from 'vitest';
import { appPropertyQuery, backoffDelay, childrenQuery, isRetryable, multipartBody } from './drive-http';

const utf8 = (s: string) => new TextEncoder().encode(s);

describe('appPropertyQuery', () => {
  it('matches one key and value among files not in the bin', () => {
    expect(appPropertyQuery('tsRole', 'root')).toBe("appProperties has { key='tsRole' and value='root' } and trashed=false");
  });

  it("escapes ' and \\ with \\", () => {
    expect(appPropertyQuery('tsProject', "a'b")).toBe("appProperties has { key='tsProject' and value='a\\'b' } and trashed=false");
    expect(appPropertyQuery('tsProject', 'a\\b')).toBe("appProperties has { key='tsProject' and value='a\\\\b' } and trashed=false");
  });
});

describe('childrenQuery', () => {
  it('lists what a folder holds, not in the bin', () => {
    expect(childrenQuery('folder-1')).toBe("'folder-1' in parents and trashed=false");
  });
});

describe('backoffDelay', () => {
  it('grows from 1 s with full jitter and stops at 32 s', () => {
    expect(backoffDelay(0, () => 0.5)).toBe(500);
    expect(backoffDelay(5, () => 1)).toBe(32000);
    expect(backoffDelay(9, () => 1)).toBe(32000);
  });
});

describe('isRetryable', () => {
  it('retries rate limits and server errors, nothing else', () => {
    expect(isRetryable(429)).toBe(true);
    expect(isRetryable(403, 'userRateLimitExceeded')).toBe(true);
    expect(isRetryable(403, 'rateLimitExceeded')).toBe(true);
    for (const status of [500, 502, 503, 504]) expect(isRetryable(status)).toBe(true);
    expect(isRetryable(403)).toBe(false);
    expect(isRetryable(403, 'insufficientPermissions')).toBe(false);
    expect(isRetryable(401)).toBe(false);
    expect(isRetryable(404)).toBe(false);
  });
});

describe('multipartBody', () => {
  it('puts the metadata, then the bytes, between the boundaries', async () => {
    const body = multipartBody({ name: 'a.typ' }, utf8('hello'), 'b');
    expect(await body.text()).toBe(
      '--b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.typ"}\r\n--b\r\nContent-Type: application/octet-stream\r\n\r\nhello\r\n--b--',
    );
  });

  it('keeps binary bytes as they are', async () => {
    const bytes = new Uint8Array([0, 255, 13, 10, 128]);
    const body = new Uint8Array(await multipartBody({}, bytes, 'b').arrayBuffer());
    const head = utf8('--b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{}\r\n--b\r\nContent-Type: application/octet-stream\r\n\r\n');
    expect(Array.from(body.slice(head.length, head.length + bytes.length))).toEqual(Array.from(bytes));
  });
});
