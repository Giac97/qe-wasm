// Runs QE programs (Emscripten builds, MODULARIZE + ES6) inside a dedicated worker: pw.x at start-up,
// the post-processing programs (projwfc.x, pp.x) downloaded and compiled on first use.
// Every step gets a fresh wasm instance: QE keeps its state in Fortran module
// variables, so main() cannot safely be called twice in one instance. The
// compiled WebAssembly.Module is cached, so a new instance costs milliseconds.
// Files under /work (QE's outdir /work/tmp, and whatever a program wrote next to its input) are carried from
// one step to the next, which is what multi-step workflows (scf -> bands, ld1 -> pw) need. A pseudopotential
// written by ld1.x is also put into /pseudo, where pw.x looks for it.

let base = null;
const programs = {};   // name -> Promise<{factory, compiled, size}>

const post = (msg) => self.postMessage(msg);

// The main thread fetches the programs (its requests go through the service worker, so this works offline; a worker's
// own requests may not) and transfers them here: the module text is imported from a Blob URL, the wasm bytes compiled.
const supplied = {};   // name -> {resolve}
function fetchProgram(name) {
  return new Promise((resolve) => { supplied[name] = { resolve }; post({ type: 'need', name }); });
}

function load(name) {
  programs[name] ??= (async () => {
    const { js, wasm, error } = await fetchProgram(name);
    if (error) throw new Error(error);
    const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
    const { default: factory } = await import(/* @vite-ignore */ url);
    const size = wasm.byteLength;
    try {
      return { factory, compiled: await WebAssembly.compile(wasm), size };
    } catch (e) {
      // the build uses WebAssembly SIMD (Chrome/Edge 91+, Firefox 89+, Safari 16.4+)
      if (e instanceof WebAssembly.CompileError) throw new Error(`This browser cannot run ${name}.x: it needs WebAssembly SIMD (Chrome or Edge 91+, Firefox 89+, Safari 16.4+). ${e.message}`);
      throw e;
    }
  })();
  programs[name].catch(() => { delete programs[name]; });
  return programs[name];
}

async function init(baseUrl) {
  base = baseUrl;
  const t0 = performance.now();
  const { size } = await load('pw');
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

const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);

/** Files this step wrote next to its input (PDOS tables, cube files, pseudopotentials …), as text; carried files only if changed. */
function outputs(FS, inputName, carry) {
  const out = {};
  for (const name of FS.readdir('/work')) {
    const full = '/work/' + name;
    if (name === '.' || name === '..' || name === inputName || name === 'input_tmp.in' || FS.isDir(FS.stat(full).mode)) continue;
    const data = FS.readFile(full);
    if (!same(data, carry[full])) out[name] = new TextDecoder().decode(data);
  }
  return out;
}

async function runStep(step, pseudos, carry, jobId, index) {
  let exitCode = null;
  const program = step.program || 'pw';
  if (!programs[program]) post({ type: 'line', jobId, step: index, line: `(loading ${program}.x …)` });
  const { factory, compiled } = await load(program);
  const mod = await factory({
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
      for (const [k, val] of Object.entries(step.env || {})) m.ENV[k] = String(val);   // e.g. PWLAB_SCF_DUMP
    }],
  });
  const { FS } = mod;
  mkdirp(FS, '/pseudo');
  for (const [name, data] of Object.entries(pseudos)) FS.writeFile('/pseudo/' + name, data);
  mkdirp(FS, '/work/tmp');
  for (const [path, data] of Object.entries(carry)) {
    mkdirp(FS, path.slice(0, path.lastIndexOf('/')));
    FS.writeFile(path, data);
    if (/^\/work\/[^/]+\.upf$/i.test(path)) FS.writeFile('/pseudo/' + path.slice(6), data);
  }
  FS.chdir('/work');
  const inputName = program + '.in';
  FS.writeFile('/work/' + inputName, step.input);

  const t0 = performance.now();
  let error = null;
  try {
    const rc = mod.callMain(['-i', inputName]);
    if (exitCode === null && typeof rc === 'number') exitCode = rc;
  } catch (e) {
    if (e && e.name === 'ExitStatus') exitCode = e.status;
    else error = String(e && e.message ? e.message : e);
  }
  const ms = performance.now() - t0;
  const outFiles = snapshot(FS, '/work');
  delete outFiles['/work/' + inputName];
  delete outFiles['/work/input_tmp.in'];
  let xml = null;
  for (const [p, d] of Object.entries(outFiles)) {
    if (p.endsWith('data-file-schema.xml')) xml = new TextDecoder().decode(d);
  }
  // step.keep: name prefix of binary files written next to the input that the caller wants back (bytes, not text)
  const binary = {};
  if (step.keep) for (const [p, d] of Object.entries(outFiles)) {
    const name = p.slice(6);
    if (p.startsWith('/work/') && !name.includes('/') && name.startsWith(step.keep)) { binary[name] = d; delete outFiles[p]; }
  }
  return { exitCode: exitCode ?? 0, error, ms, files: outFiles, xml, binary, outputs: program === 'pw' ? {} : outputs(FS, inputName, carry) };
}

async function runJob({ jobId, steps, pseudos }) {
  let carry = {};
  const results = [];
  for (let i = 0; i < steps.length; i++) {
    post({ type: 'step', jobId, step: i, label: steps[i].label });
    const r = await runStep(steps[i], pseudos, carry, jobId, i);
    carry = r.files;
    results.push({ exitCode: r.exitCode, error: r.error, ms: r.ms, xml: r.xml, outputs: r.outputs, ...(steps[i].keep ? { binary: r.binary } : {}) });
    if (r.error || r.exitCode !== 0) break;
  }
  post({ type: 'done', jobId, results });
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'program') supplied[msg.name]?.resolve(msg);
    else if (msg.type === 'init') await init(msg.base);
    else if (msg.type === 'run') await runJob(msg);
  } catch (e) {
    post({ type: 'fatal', jobId: msg.jobId, error: String(e && e.stack ? e.stack : e) });
  }
};
