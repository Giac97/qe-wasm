// Runs pw.x (Emscripten build, MODULARIZE + ES6) inside a dedicated worker.
// Every step gets a fresh wasm instance: QE keeps its state in Fortran module
// variables, so main() cannot safely be called twice in one instance. The
// compiled WebAssembly.Module is cached, so a new instance costs milliseconds.
// Files under /work/tmp (QE's outdir) are carried from one step to the next,
// which is what multi-step workflows (scf -> bands, scf -> nscf) need.

let base = null;
let compiled = null;
let createPW = null;

const post = (msg) => self.postMessage(msg);

async function init(baseUrl) {
  base = baseUrl;
  const t0 = performance.now();
  ({ default: createPW } = await import(/* @vite-ignore */ base + 'pw.js'));
  const resp = await fetch(base + 'pw.wasm');
  const size = Number(resp.headers.get('content-length')) || 0;
  compiled = await WebAssembly.compileStreaming(resp);
  post({ type: 'ready', ms: performance.now() - t0, size });
}

function snapshot(FS, dir) {
  const files = {};
  const walk = (p) => {
    for (const name of FS.readdir(p)) {
      if (name === '.' || name === '..') continue;
      const full = p + '/' + name;
      const st = FS.stat(full);
      if (FS.isDir(st.mode)) walk(full);
      else files[full] = FS.readFile(full);
    }
  };
  try { walk(dir); } catch { /* outdir may not exist */ }
  return files;
}

function mkdirp(FS, path) {
  let cur = '';
  for (const part of path.split('/').filter(Boolean)) {
    cur += '/' + part;
    try { FS.mkdir(cur); } catch { /* exists */ }
  }
}

async function runStep(step, pseudos, carry, jobId, index) {
  let exitCode = null;
  const mod = await createPW({
    print: (line) => post({ type: 'line', jobId, step: index, line }),
    printErr: (line) => post({ type: 'line', jobId, step: index, line, err: true }),
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(compiled, imports).then((inst) => done(inst));
      return {};
    },
    locateFile: (p) => base + p,
    onExit: (code) => { exitCode = code; },
    preRun: [(m) => {
      m.ENV.ESPRESSO_PSEUDO = '/pseudo';
      m.ENV.ESPRESSO_TMPDIR = '/work/tmp';
      m.ENV.OMP_NUM_THREADS = '1';
    }],
  });
  const { FS } = mod;
  mkdirp(FS, '/pseudo');
  for (const [name, data] of Object.entries(pseudos)) FS.writeFile('/pseudo/' + name, data);
  mkdirp(FS, '/work/tmp');
  for (const [path, data] of Object.entries(carry)) {
    mkdirp(FS, path.slice(0, path.lastIndexOf('/')));
    FS.writeFile(path, data);
  }
  FS.chdir('/work');
  FS.writeFile('/work/pw.in', step.input);

  const t0 = performance.now();
  let error = null;
  try {
    const rc = mod.callMain(['-i', 'pw.in']);
    if (exitCode === null && typeof rc === 'number') exitCode = rc;
  } catch (e) {
    if (e && e.name === 'ExitStatus') exitCode = e.status;
    else error = String(e && e.message ? e.message : e);
  }
  const ms = performance.now() - t0;
  const outFiles = snapshot(FS, '/work/tmp');
  let xml = null;
  for (const [p, d] of Object.entries(outFiles)) {
    if (p.endsWith('data-file-schema.xml')) xml = new TextDecoder().decode(d);
  }
  return { exitCode: exitCode ?? 0, error, ms, files: outFiles, xml };
}

async function runJob({ jobId, steps, pseudos }) {
  let carry = {};
  const results = [];
  for (let i = 0; i < steps.length; i++) {
    post({ type: 'step', jobId, step: i, label: steps[i].label });
    const r = await runStep(steps[i], pseudos, carry, jobId, i);
    carry = r.files;
    results.push({ exitCode: r.exitCode, error: r.error, ms: r.ms, xml: r.xml });
    if (r.error || r.exitCode !== 0) break;
  }
  post({ type: 'done', jobId, results });
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') await init(msg.base);
    else if (msg.type === 'run') await runJob(msg);
  } catch (e) {
    post({ type: 'fatal', jobId: msg.jobId, error: String(e && e.stack ? e.stack : e) });
  }
};
