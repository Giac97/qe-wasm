// Plane-Wave Lab service worker.
// On install it stores only the core: the app itself and pw.x (about 6 MB over the network). Every other file of this
// build (pp.x, projwfc.x, ld1.x, pseudopotentials …) is stored the first time it is used, so what you have used keeps
// working offline. "Save everything" (sidebar → Storage) stores the rest at once, for a classroom without network.
// The file list (with sizes and the core flag) and the version are filled in at build time (vite.config.js, "precache").
const VERSION = "5a4cf11c0df3";
const FILES = [{"url":"./about.html","bytes":6066,"core":false},{"url":"./assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","bytes":25960,"core":true},{"url":"./assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","bytes":18748,"core":true},{"url":"./assets/inter-greek-ext-wght-normal-DlzME5K_.woff2","bytes":11232,"core":true},{"url":"./assets/inter-greek-wght-normal-CkhJZR-_.woff2","bytes":18996,"core":true},{"url":"./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","bytes":85068,"core":true},{"url":"./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","bytes":48256,"core":true},{"url":"./assets/inter-vietnamese-wght-normal-CBcvBZtf.woff2","bytes":10252,"core":true},{"url":"./assets/jetbrains-mono-cyrillic-wght-normal-D73BlboJ.woff2","bytes":12108,"core":true},{"url":"./assets/jetbrains-mono-greek-wght-normal-Bw9x6K1M.woff2","bytes":9004,"core":true},{"url":"./assets/jetbrains-mono-latin-ext-wght-normal-DBQx-q_a.woff2","bytes":15196,"core":true},{"url":"./assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2","bytes":40404,"core":true},{"url":"./assets/jetbrains-mono-vietnamese-wght-normal-Bt-aOZkq.woff2","bytes":7504,"core":true},{"url":"./assets/main-B5y2aQxm.css","bytes":67689,"core":true},{"url":"./assets/main-C6VFwEV2.js","bytes":1243236,"core":true},{"url":"./assets/scf-si-Bev9k6qj.js","bytes":85505,"core":true},{"url":"./assets/worker-hdHOn4HL.js","bytes":3480,"core":true},{"url":"./icon-192.png","bytes":5822,"core":true},{"url":"./icon-512.png","bytes":16147,"core":true},{"url":"./icon.svg","bytes":286,"core":true},{"url":"./","bytes":2068,"core":true},{"url":"./ld1-recipes.json","bytes":242181,"core":false},{"url":"./manifest.webmanifest","bytes":535,"core":true},{"url":"./pseudo/Al.pz-n-kjpaw_psl.1.0.0.UPF","bytes":1701666,"core":false},{"url":"./pseudo/Al.pz-n-tm_pwlab.1.0.UPF","bytes":251943,"core":false},{"url":"./pseudo/As.pz-n-rrkjus_psl.1.0.0.UPF","bytes":712400,"core":false},{"url":"./pseudo/B.pz-n-rrkjus_psl.1.0.0.UPF","bytes":624728,"core":false},{"url":"./pseudo/C.pz-n-kjpaw_psl.1.0.0.UPF","bytes":896509,"core":false},{"url":"./pseudo/C.pz-n-rrkjus_psl.1.0.0.UPF","bytes":632915,"core":false},{"url":"./pseudo/C.pz-tm_pwlab.1.0.UPF","bytes":185693,"core":false},{"url":"./pseudo/Cu.pz-dn-rrkjus_psl.1.0.0.UPF","bytes":1411337,"core":false},{"url":"./pseudo/Fe.pz-n-rrkjus_psl.1.0.0.UPF","bytes":1401958,"core":false},{"url":"./pseudo/Ga.pz-dnl-rrkjus_psl.1.0.0.UPF","bytes":1418343,"core":false},{"url":"./pseudo/Ge.pz-n-rrkjus_psl.1.0.0.UPF","bytes":711248,"core":false},{"url":"./pseudo/H.pz-rrkjus_psl.1.0.0.UPF","bytes":229611,"core":false},{"url":"./pseudo/H.pz-tm_pwlab.1.0.UPF","bytes":115398,"core":false},{"url":"./pseudo/Mg.pz-n-tm_pwlab.1.0.UPF","bytes":250629,"core":false},{"url":"./pseudo/Mg.pz-spnl-rrkjus_psl.1.0.0.UPF","bytes":693418,"core":false},{"url":"./pseudo/N.pz-n-rrkjus_psl.1.0.0.UPF","bytes":639923,"core":false},{"url":"./pseudo/N.pz-tm_pwlab.1.0.UPF","bytes":187737,"core":false},{"url":"./pseudo/Ni.pz-n-rrkjus_psl.1.0.0.UPF","bytes":1406658,"core":false},{"url":"./pseudo/O.pz-n-rrkjus_psl.1.0.0.UPF","bytes":645755,"core":false},{"url":"./pseudo/O.pz-tm_pwlab.1.0.UPF","bytes":189440,"core":false},{"url":"./pseudo/Si.pz-n-rrkjus_psl.1.0.0.UPF","bytes":1315598,"core":false},{"url":"./pseudo/Si.pz-n-tm_pwlab.1.0.UPF","bytes":253257,"core":false},{"url":"./qe/ld1.js","bytes":63051,"core":false},{"url":"./qe/ld1.wasm","bytes":1402732,"core":false},{"url":"./qe/pp.js","bytes":65501,"core":false},{"url":"./qe/pp.wasm","bytes":5884725,"core":false},{"url":"./qe/projwfc.js","bytes":65521,"core":false},{"url":"./qe/projwfc.wasm","bytes":6022247,"core":false},{"url":"./qe/pw.js","bytes":81731,"core":true},{"url":"./qe/pw.wasm","bytes":10654757,"core":true}];            // [{url, bytes, core}] relative to the scope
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
