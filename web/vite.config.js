import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// version of the computational core: results cached in the browser are only reused by the same programs
function coreVersion() {
  const h = createHash('sha256');
  const dir = new URL('./public/qe/', import.meta.url).pathname;
  if (existsSync(dir)) for (const f of readdirSync(dir).sort()) if (f.endsWith('.wasm')) h.update(readFileSync(join(dir, f)));
  return h.digest('hex').slice(0, 16);
}

// writes the file list (url, bytes, core) and a content version into dist/sw.js (see public/sw.js)
function precache() {
  let outDir;
  return {
    name: 'precache',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    closeBundle() {
      const dist = outDir;
      const files = [];
      const walk = (d) => {
        for (const f of readdirSync(d)) {
          const p = join(d, f);
          if (statSync(p).isDirectory()) { if (f !== 'pseudo-library') walk(p); } else files.push(p);
        }
      };
      walk(dist);
      const h = createHash('sha256');
      const list = [];
      // core: stored when the service worker installs (the app and pw.x); the rest when first used or on "Save everything"
      const core = (rel) => rel === 'index.html' || rel.startsWith('assets/') || /^qe\/pw\.(js|wasm)$/.test(rel) || /^(icon|manifest)/.test(rel);
      for (const p of files.sort()) {
        const rel = relative(dist, p);
        if (rel === 'sw.js' || rel === '.nojekyll' || rel === 'robots.txt' || rel === 'og.png') continue;
        h.update(rel).update(readFileSync(p));
        list.push({ url: rel === 'index.html' ? './' : './' + rel, bytes: statSync(p).size, core: core(rel) });
      }
      const sw = join(dist, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8').replace("'__VERSION__'", JSON.stringify(h.digest('hex').slice(0, 12))).replace('__PRECACHE__', JSON.stringify(list)));
    },
  };
}

// filled into index.html and about.html (%VITE_…%); the deploy script sets them, local builds leave them empty
process.env.VITE_SOURCE_URL ??= '';
process.env.VITE_SITE_URL ??= '';

export default defineConfig({
  base: './',
  plugins: [preact(), precache()],
  define: { __CORE_VERSION__: JSON.stringify(coreVersion()) },
  worker: { format: 'es' },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 1500,
    // a second, static page (about.html): readable without JavaScript, for search engines and link previews
    rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), about: fileURLToPath(new URL('./about.html', import.meta.url)) } },
  },
});
