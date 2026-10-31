// Main-thread facade over the pw.x worker.
import PwWorker from './worker.js?worker';

import bundled from '../pseudos.json' with { type: 'json' };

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

/** Species pseudopotential file names listed in the ATOMIC_SPECIES card of an input. */
export function pseudosOf(input) {
  const m = input.match(/ATOMIC_SPECIES[^\n]*\n([\s\S]*?)(?=\n\s*(ATOMIC_POSITIONS|K_POINTS|CELL_PARAMETERS|OCCUPATIONS|CONSTRAINTS|HUBBARD)|$)/i);
  if (!m) return [];
  return m[1].split('\n').map((l) => l.replace(/!.*/, '').trim().split(/\s+/)).filter((p) => p.length >= 3).map((p) => p[2]);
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
   * Run a sequence of QE steps ({input, label, program?}) sharing the outdir; program is pw (default), projwfc or pp.
   * Resolves with one {exitCode, error, ms, xml, outputs} per executed step (outputs: files written by post-processing).
   */
  async run(steps, { onLine, onStep } = {}) {
    if (this.job) throw new Error('engine busy');
    // pseudopotentials the job itself writes (ld1.x `file_pseudopw`) are not fetched
    const made = new Set(steps.filter((s) => s.program === 'ld1').flatMap((s) => [...s.input.matchAll(/file_pseudopw\s*=\s*['"]([^'"]+)['"]/gi)].map((m) => m[1])));
    const names = [...new Set(steps.filter((s) => !s.program || s.program === 'pw').flatMap((s) => pseudosOf(s.input)))].filter((n) => !made.has(n));
    const pseudos = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await loadPseudo(n)])));
    if (this.state.status === 'loading') await new Promise((r) => { this.pending = r; });
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.job = { id, resolve, reject, onLine, onStep };
      this.setState({ status: 'running' });
      this.worker.postMessage({ type: 'run', jobId: id, steps, pseudos });
    });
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
