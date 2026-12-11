import fs from 'node:fs';
import { defineConfig } from 'vitest/config';
import { cspPlugin, siteFilesPlugin, swPlugin } from './scripts/vite-plugins.ts';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [siteFilesPlugin(), cspPlugin(), swPlugin()],
  build: {
    target: 'es2022',
    modulePreload: false,
    // No asset becomes a data: URL: the CSP allows fonts only from 'self' (spec §12.2).
    assetsInlineLimit: 0,
    rollupOptions: { input: { main: 'index.html', notFound: '404.html' } },
  },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'tests/support/**/*.test.ts'] },
});
