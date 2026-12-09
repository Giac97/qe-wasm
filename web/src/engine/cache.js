// Result cache: a run whose inputs, pseudopotentials and programs are unchanged is replayed from IndexedDB instead of
// being computed again. Entries hold the program output lines (replayed through the same parsers) and the step results.
// Everything is best effort: without IndexedDB (private windows, blocked storage) the cache is simply off.

/* global __CORE_VERSION__ */
const CORE = typeof __CORE_VERSION__ === 'string' ? __CORE_VERSION__ : 'dev';
const DB = 'pwlab-results', STORE = 'runs', META = 'meta', LIMIT = 200e6;   // bytes kept at most; the oldest entries go first
// META holds {key, size, created} per run, so that statistics and eviction never load the (large) stored outputs
const SETTING = 'pwlab.cache';

let dbp = null;
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      for (const name of [STORE, META]) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath: 'key' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}
const request = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const store = async (mode, name = STORE) => (await db()).transaction(name, mode).objectStore(name);

export const cacheEnabled = () => { try { return localStorage.getItem(SETTING) !== 'off'; } catch { return true; } };
export const setCacheEnabled = (on) => { try { localStorage.setItem(SETTING, on ? 'on' : 'off'); } catch { /* storage blocked */ } };

const hashes = new WeakMap();   // pseudopotential bytes → hex digest (loadPseudo returns the same arrays)
async function sha256(data) {
  const buf = await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Cache key: the programs' build, every step's program and input, and the content of every pseudopotential used. */
export async function runKey(steps, pseudos) {
  const pp = [];
  for (const name of Object.keys(pseudos).sort()) {
    const bytes = pseudos[name];
    if (!hashes.has(bytes)) hashes.set(bytes, await sha256(bytes));
    pp.push([name, hashes.get(bytes)]);
  }
  return sha256(JSON.stringify({ core: CORE, steps: steps.map((s) => (s.env || s.keep ? [s.program || 'pw', s.input, s.env || null, s.keep || null] : [s.program || 'pw', s.input])), pp }));
}

export async function cacheGet(key) {
  try { return (await request((await store('readonly')).get(key))) || null; } catch { return null; }
}

/** entry: {key, lines: string[][] (per step), results, ms}. Evicts the oldest entries beyond LIMIT bytes. */
export async function cachePut(entry) {
  try {
    let bin = 0;   // binary step files (step.keep) count by their length, not as JSON
    const size = JSON.stringify(entry, (k, v) => (ArrayBuffer.isView(v) ? ((bin += v.byteLength), undefined) : v)).length + bin;
    if (size > LIMIT / 4) return;
    const created = Date.now();
    await request((await store('readwrite')).put({ ...entry, size, created }));
    await request((await store('readwrite', META)).put({ key: entry.key, size, created }));
    const all = (await request((await store('readonly', META)).getAll())).sort((a, b) => a.created - b.created);
    let total = all.reduce((t, e) => t + e.size, 0);
    for (const e of all) {
      if (total <= LIMIT) break;
      await request((await store('readwrite')).delete(e.key));
      await request((await store('readwrite', META)).delete(e.key));
      total -= e.size;
    }
  } catch { /* quota or storage blocked: not cached */ }
}

export async function cacheStats() {
  try {
    const all = await request((await store('readonly', META)).getAll());
    return { runs: all.length, bytes: all.reduce((t, e) => t + e.size, 0) };
  } catch { return { runs: 0, bytes: 0, unavailable: true }; }
}

export async function cacheClear() {
  try {
    await request((await store('readwrite')).clear());
    await request((await store('readwrite', META)).clear());
  } catch { /* nothing to clear */ }
}
