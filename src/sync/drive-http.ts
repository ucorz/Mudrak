import { SYNC } from '../core/constants';

// Pure helpers for the Drive REST calls of spec §11.3. Nothing here sends a request.

export const DRIVE_API = 'https://www.googleapis.com';
export const DRIVE_FILE_FIELDS = 'id,name,mimeType,parents,size,modifiedTime,headRevisionId,md5Checksum,sha256Checksum,appProperties,trashed';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

// Drive's query language quotes strings with ' and escapes with \.
const quoted = (s: string) => `'${s.replace(/[\\']/g, c => `\\${c}`)}'`;

export function appPropertyQuery(key: string, value: string): string {
  return `appProperties has { key=${quoted(key)} and value=${quoted(value)} } and trashed=false`;
}

export function childrenQuery(folderId: string): string {
  return `${quoted(folderId)} in parents and trashed=false`;
}

// Exponential backoff with full jitter: any wait from 0 up to the cap for this attempt.
export function backoffDelay(attempt: number, random: () => number): number {
  return Math.floor(random() * Math.min(SYNC.retryMaxMs, SYNC.retryBaseMs * 2 ** attempt));
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

export function isRetryable(status: number, reason?: string): boolean {
  return RETRYABLE_STATUS.has(status) || (status === 403 && reason !== undefined && RATE_LIMIT_REASONS.has(reason));
}

export function multipartBody(meta: object, bytes: Uint8Array, boundary: string): Blob {
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`
    + `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`;
  return new Blob([head, bytes as Uint8Array<ArrayBuffer>, `\r\n--${boundary}--`]);
}
