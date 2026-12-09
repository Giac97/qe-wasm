// Plane-Wave Lab service worker.
// On install it stores only the core: the app itself and pw.x (about 6 MB over the network). Every other file of this
// build (pp.x, projwfc.x, ld1.x, pseudopotentials …) is stored the first time it is used, so what you have used keeps
// working offline. "Save everything" (sidebar → Storage) stores the rest at once, for a classroom without network.
// The file list (with sizes and the core flag) and the version are filled in at build time (vite.config.js, "precache").
const VERSION = '__VERSION__';
const FILES = __PRECACHE__;            // [{url, bytes, core}] relative to the scope
const SHELL = `pwlab-${VERSION}`;     // files of this build: versioned, dropped with the build
const RUNTIME = 'pwlab-runtime';      // other files (the SSSP mirror), content-addressed by name, kept across versions

const abs = (u) => new URL(u, self.registration.scope).href;
const BUILD = new Set(FILES.map((f) => abs(f.url)));

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.filter((f) => f.core).map((f) => f.url))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pwlab-') && k !== SHELL && k !== RUNTIME) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function status() {
  const have = new Set((await (await caches.open(SHELL)).keys()).map((r) => r.url.split('?')[0]));
  const stored = FILES.filter((f) => have.has(abs(f.url)));
  return {
    type: 'status', version: VERSION,
    core: FILES.filter((f) => f.core).every((f) => have.has(abs(f.url))),
    cached: stored.length, total: FILES.length,
    bytes: stored.reduce((t, f) => t + f.bytes, 0), totalBytes: FILES.reduce((t, f) => t + f.bytes, 0),
  };
}

let saving = null;
async function saveAll(client) {
  const c = await caches.open(SHELL);
  const have = new Set((await c.keys()).map((r) => r.url.split('?')[0]));
  const todo = FILES.filter((f) => !have.has(abs(f.url)));
  let done = 0;
  // a few at a time: progress for the page, and no 100 parallel downloads on a phone
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (f) => { try { await c.add(f.url); } catch { /* retried on the next save */ } done++; }));
    client?.postMessage({ type: 'saving', done, total: todo.length });
  }
}

self.addEventListener('message', (ev) => {
  const t = ev.data?.type;
  if (t === 'status') status().then((s) => ev.source?.postMessage(s));
  if (t === 'save-all') {
    saving ??= saveAll(ev.source).finally(() => { saving = null; });
    saving.then(status).then((s) => ev.source?.postMessage(s));
  }
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // pages: network first (new versions arrive), the stored shell when offline
  if (req.mode === 'navigate') {
    ev.respondWith(fetch(req).catch(async () => (await caches.match(req, { ignoreSearch: true })) || caches.match(abs('./'))));
    return;
  }
  ev.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const resp = await fetch(req);
    // keep what was used: files of this build in the versioned cache, anything else (SSSP files) in the runtime cache
    if (resp.ok && !/text\/html/.test(resp.headers.get('content-type') || '')) {
      const key = url.origin + url.pathname;
      const c = await caches.open(BUILD.has(key) ? SHELL : RUNTIME);
      c.put(req, resp.clone());
    }
    return resp;
  })());
});
