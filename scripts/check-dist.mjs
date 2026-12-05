// First version: the build produced the page. M1-T12 adds budgets, base path and CSP checks.
import { existsSync, readFileSync } from 'node:fs';

const page = 'dist/index.html';
if (!existsSync(page)) {
  console.error(`check-dist: ${page} is missing; run npm run build first`);
  process.exit(1);
}
if (!readFileSync(page, 'utf8').includes('<title>Mudrak</title>')) {
  console.error(`check-dist: ${page} has no <title>Mudrak</title>`);
  process.exit(1);
}
console.log('check-dist: ok');
