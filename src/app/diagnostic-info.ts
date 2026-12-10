// "Copy diagnostic info" (spec §12.2 item 8, M4-T04): versions, the browser and the last error, for a
// GitHub issue. Nothing leaves the device unless the user pastes it. Anything that looks like a token
// is cut out, so a URL or message with credentials in it can't end up in an issue.

const TOKENISH = /\S*token\S*/gi;
const clean = (text: string) => text.replace(/\s+/g, ' ').trim().replace(TOKENISH, '[removed]');

export function diagnosticInfo(i: { appVersion: string; typstVersion: string; tsVersion: string; userAgent: string; lastError?: string }): string {
  return [
    `Mudrak ${clean(i.appVersion)}`,
    `Typst ${clean(i.typstVersion)}`,
    `typst.ts ${clean(i.tsVersion)}`,
    `Browser: ${clean(i.userAgent)}`,
    `Last error: ${i.lastError ? clean(i.lastError) : 'none'}`,
  ].join('\n');
}
