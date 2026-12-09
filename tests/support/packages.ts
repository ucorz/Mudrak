import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

// Typst Universe in e2e tests (M3-T05): every request to packages.typst.org is answered here, so no
// test reaches the real registry. `@preview/hello:0.1.0` is the fixture tarball; anything else is a
// 404. The server sends `Access-Control-Allow-Origin: *` (spec §6.4), and so does this stand-in.
export const HELLO_URL = 'https://packages.typst.org/preview/hello-0.1.0.tar.gz';
export const HELLO_DOC = '#import "@preview/hello:0.1.0": hello\n#hello("Typst")\n';
const fixture = readFileSync('tests/fixtures/packages/preview-hello-0.1.0.tar.gz');

// Returns the URLs requested from packages.typst.org, in order.
export async function routePackages(page: Page): Promise<string[]> {
  const requested: string[] = [];
  await page.route('https://packages.typst.org/**', async route => {
    const url = route.request().url();
    requested.push(url);
    const headers = { 'access-control-allow-origin': '*' };
    if (url === HELLO_URL) await route.fulfill({ status: 200, contentType: 'application/gzip', headers, body: fixture });
    else await route.fulfill({ status: 404, headers, body: 'Not found' });
  });
  return requested;
}
