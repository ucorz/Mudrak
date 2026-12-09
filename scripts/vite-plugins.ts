import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { build as viteBuild, type Plugin } from 'vite';
import { listId, splitCacheLists } from './cache-lists.ts';

// Build-time plugins, ported from gati-chitra's scripts/vite-plugins.ts: the sitemap, the service
// worker with its cache lists, and the CSP meta tag (spec §8.1, §12.2 item 1).

// Spec §12.2's policy, its lines joined on single spaces. check-dist.mjs and security.spec.ts each
// hold their own copy, so a change here can't pass without changing the checks too.
export const CSP_POLICY = [
  "default-src 'self';",
  "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client;",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;",
  "img-src 'self' data: blob:;",
  "font-src 'self';",
  "connect-src 'self' https://packages.typst.org https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com/gsi/;",
  'frame-src https://accounts.google.com/gsi/;',
  "worker-src 'self';",
  "manifest-src 'self';",
  "object-src 'none';",
  "base-uri 'none';",
  "form-action 'none'",
].join(' ');

function listFiles(dir: string, root = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full, root) : [path.relative(root, full).split(path.sep).join('/')];
  });
}

export function siteFilesPlugin(): Plugin {
  let siteUrl = '';
  return {
    name: 'mudrak-site-files',
    apply: 'build',
    configResolved(config) {
      siteUrl = process.env.VITE_SITE_URL ?? config.env.VITE_SITE_URL ?? '';
    },
    generateBundle() {
      if (!siteUrl) return;
      const date = new Date().toISOString().slice(0, 10);
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${siteUrl}</loc>\n    <lastmod>${date}</lastmod>\n  </url>\n</urlset>\n`,
      });
    },
  };
}

// The production build only: the dev server's HMR needs a looser policy (spec §12.2 item 1).
export function cspPlugin(): Plugin {
  return {
    name: 'mudrak-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: html => html.replace(/<head>/i, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP_POLICY}">`),
    },
  };
}

// Builds src/sw/sw.ts as one IIFE and fills in its cache lists and ids. Each id hashes the contents
// of the files in its list, so an app deploy changes only the shell id (spec §8.1).
export function swPlugin(): Plugin {
  let base = '/';
  let publicDir = 'public';
  return {
    name: 'mudrak-sw',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
      publicDir = config.publicDir;
    },
    async generateBundle(_options, bundle) {
      const contents = new Map<string, string | Uint8Array>();
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk') {
          if (item.code) contents.set(name, item.code);
        } else {
          contents.set(name, item.source);
        }
      }
      for (const file of listFiles(publicDir)) if (!contents.has(file)) contents.set(file, fs.readFileSync(path.join(publicDir, file)));

      const lists = splitCacheLists([...contents.keys()], base);
      const entries = (urls: string[]) => urls.map(url => {
        const content = contents.get(url === base ? 'index.html' : url.slice(base.length));
        if (content === undefined) throw new Error(`sw: no content for ${url}`);
        return { url, hash: createHash('sha256').update(content).digest('hex') };
      });
      const ids = {
        buildId: listId(entries(lists.shell)), engineId: listId(entries(lists.engine)),
        fontsId: listId(entries(lists.fonts)), toolsId: listId(entries(lists.tools)),
      };

      const result = await viteBuild({
        configFile: false,
        logLevel: 'silent',
        build: {
          write: false,
          minify: true,
          target: 'es2022',
          lib: { entry: path.resolve('src/sw/sw.ts'), formats: ['iife'], name: 'mudrakSw', fileName: () => 'sw.js' },
        },
      });
      const output = Array.isArray(result) ? result[0] : result;
      const chunk = 'output' in output ? output.output[0] : null;
      const code = chunk && 'code' in chunk ? chunk.code : '';
      if (!code.includes('self.__LISTS__') || !code.includes('self.__IDS__')) throw new Error('sw: the built worker lost its placeholders');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: code.replaceAll('self.__LISTS__', JSON.stringify(lists)).replaceAll('self.__IDS__', JSON.stringify(ids)),
      });
    },
  };
}
