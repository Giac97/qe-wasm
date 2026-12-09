// Main-thread facade over the pw.x worker.
import PwWorker from './worker.js?worker';

import bundled from '../pseudos.json' with { type: 'json' };
import { cacheEnabled, runKey, cacheGet, cachePut } from './cache.js';
import { pseudosOf } from '../qe/input.js';

export { pseudosOf };

const pseudoCache = new Map();
export const userPseudos = new Map(); // name -> Uint8Array (uploaded in the sandbox)

let libraryPromise = null;
/** The mirrored pseudopotential library (web/public/pseudo-library/index.json), or null if not deployed. */
export function pseudoLibrary() {
  libraryPromise ??= fetch(new URL('pseudo-library/index.json', document.baseURI))
    .then((r) => (r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null))
    .catch(() => null);
  return libraryPromise;
}

// where the bundled files come from (docs/PSEUDO-LICENSES.md); shown like the sources of library entries
export const BUNDLED_SOURCE = (file) => (/_psl\./.test(file)
  ? { name: 'pslibrary 1.0.0, generated with ld1.x', license: 'GPL-2.0-or-later', license_url: 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.en.html', reference: 'A. Dal Corso, Comput. Mater. Sci. 95, 337 (2014)' }
  : /_pwlab\./.test(file)
    ? { name: 'Plane-Wave Lab recipe (Troullier–Martins), generated with ld1.x', license: 'GPL-3.0-or-later', license_url: 'https://www.gnu.org/licenses/gpl-3.0.en.html', reference: 'recipe in the file (PP_INPUTFILE)' }
    : null);

/** Source (name, licence, licence_url, reference) of a pseudopotential file, or null if unknown (uploaded files). */
export async function pseudoSource(name) {
  const where = await locatePseudo(name);
  if (where?.origin === 'bundled') return BUNDLED_SOURCE(name);
  if (where?.origin === 'library') return (await pseudoLibrary())?.sources?.[where.entry.source] || null;
  return null;
}

/** Where a pseudopotential file comes from: 'uploaded' | 'bundled' | library entry | null. */
export async function locatePseudo(name) {
  if (userPseudos.has(name)) return { origin: 'uploaded' };
  if (bundled.some((p) => p.file === name)) return { origin: 'bundled', url: 'pseudo/' + name };
  const lib = await pseudoLibrary();
  for (const set of lib?.sets || []) {
    const e = set.entries.find((x) => x.file === name);
    if (e) return { origin: 'library', url: e.url, entry: e, set };
  }
  return null;
}

export async function loadPseudo(name) {
  if (userPseudos.has(name)) return userPseudos.get(name);
  if (!pseudoCache.has(name)) {
    const where = await locatePseudo(name);
    pseudoCache.set(name, fetch(new URL(where?.url || 'pseudo/' + name, document.baseURI)).then(async (r) => {
      // static hosts often answer unknown paths with the app's index.html
      if (!r.ok || /text\/html/.test(r.headers.get('content-type') || '')) {
        throw new Error(`Pseudopotential ${name} is not in the library — add it on the Pseudopotentials tab`);
      }
      return new Uint8Array(await r.arrayBuffer());
    }));
  }
  try {
    return await pseudoCache.get(name);
  } catch (e) {
    pseudoCache.delete(name);
    throw e;
  }
}

class Engine {
  constructor() {
    this.listeners = new Set();
    this.state = { status: 'loading', loadMs: 0, size: 0 };
    this.job = null;
    this.nextId = 1;
    this.spawn();
  }

  spawn() {
    this.worker = new PwWorker();
    this.worker.onmessage = (ev) => this.onMessage(ev.data);
    this.worker.postMessage({ type: 'init', base: new URL('qe/', document.baseURI).href });
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  setState(patch) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  onMessage(msg) {
    const job = this.job;
    switch (msg.type) {
      case 'ready':
        this.setState({ status: this.job ? 'running' : 'ready', loadMs: msg.ms, size: msg.size || this.state.size });
        if (this.pending) { const p = this.pending; this.pending = null; p(); }
        return;
      case 'need':
        this.supply(msg.name);
        return;
      case 'line':
        if (job && msg.jobId === job.id) job.onLine?.(msg.line, msg.step, msg.err);
        return;
      case 'step':
        if (job && msg.jobId === job.id) job.onStep?.(msg.step, msg.label);
        return;
      case 'done':
        if (job && msg.jobId === job.id) { this.job = null; this.setState({ status: 'ready' }); job.resolve(msg.results); }
        return;
      case 'fatal':
        if (job) { this.job = null; this.setState({ status: 'ready' }); job.reject(new Error(msg.error)); }
        else this.setState({ status: 'error', error: msg.error });
        return;
    }
  }

  /**
   * Run a sequence of QE steps ({input, label, program?, env?, keep?}) sharing the outdir; program is pw (default), projwfc or pp.
   * env: extra environment variables for that step; keep: name prefix of binary files the step writes that come back as `binary`.
   * Resolves with one {exitCode, error, ms, xml, outputs} per executed step (outputs: files written by post-processing).
   */
  async run(steps, { onLine, onStep } = {}) {
    if (this.job) throw new Error('engine busy');
    // pseudopotentials the job itself writes (ld1.x `file_pseudopw`) are not fetched
    const made = new Set(steps.filter((s) => s.program === 'ld1').flatMap((s) => [...s.input.matchAll(/file_pseudopw\s*=\s*['"]([^'"]+)['"]/gi)].map((m) => m[1])));
    const names = [...new Set(steps.filter((s) => !s.program || s.program === 'pw').flatMap((s) => pseudosOf(s.input)))].filter((n) => !made.has(n));
    const pseudos = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await loadPseudo(n)])));
    // identical inputs, pseudopotentials and programs: replay the stored output instead of computing again
    const key = cacheEnabled() ? await runKey(steps, pseudos).catch(() => null) : null;
    const hit = key && await cacheGet(key);
    if (hit && hit.lines.length === steps.length) {
      hit.lines.forEach((lines, i) => { onStep?.(i, steps[i].label); for (const l of lines) onLine?.(l, i); });
      return Object.assign(hit.results, { cached: { created: hit.created, ms: hit.ms } });
    }
    if (this.state.status === 'loading') await new Promise((r) => { this.pending = r; });
    const lines = steps.map(() => []);
    const results = await new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.job = { id, resolve, reject, onStep, onLine: (l, i, err) => { lines[i]?.push(l); onLine?.(l, i, err); } };
      this.setState({ status: 'running' });
      this.worker.postMessage({ type: 'run', jobId: id, steps, pseudos });
    });
    if (key && results.length === steps.length && results.every((r) => !r.error && r.exitCode === 0)) {
      // awaited: the Storage card refreshes its count when the run returns (cachePut never throws)
      await cachePut({ key, lines, results, ms: results.reduce((t, r) => t + (r.ms || 0), 0) });
    }
    return results;
  }

  /** Fetch a program (module text + wasm) for the worker; these requests go through the service worker (offline use). */
  async supply(name) {
    const worker = this.worker;
    const base = new URL('qe/', document.baseURI);
    const get = async (file, kind) => {
      const r = await fetch(new URL(file, base));
      // static hosts often answer unknown paths with the app's index.html
      if (!r.ok || /text\/html/.test(r.headers.get('content-type') || '')) throw new Error(`${file}: ${r.status}`);
      return kind === 'text' ? r.text() : r.arrayBuffer();
    };
    try {
      const [js, wasm] = await Promise.all([get(name + '.js', 'text'), get(name + '.wasm', 'bytes')]);
      worker.postMessage({ type: 'program', name, js, wasm }, [wasm]);
    } catch (e) {
      worker.postMessage({ type: 'program', name, error: `${name}.x is not available (${e.message}); offline, only programs used before can run` });
    }
  }

  /** Abort the running job: the worker is killed and a fresh one is started. */
  cancel() {
    const job = this.job;
    this.worker.terminate();
    this.job = null;
    this.setState({ status: 'loading' });
    this.spawn();
    if (job) job.reject(Object.assign(new Error('cancelled'), { cancelled: true }));
  }
}

export const engine = new Engine();
