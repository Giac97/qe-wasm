// Readers for ld1.x (atomic code) output: orbital tables, logarithmic derivatives, transferability tests,
// the spherical-Bessel cutoff test and the all-electron eigenvalues. Energies in Ry, lengths in bohr.

const num = (s) => parseFloat(s.replace(/[dD]/, 'e'));

/** A table file with a '#' header naming the columns (`prefix.wfc`, `prefixps.wfc`): {cols, rows}. */
export function readTable(text) {
  const lines = text.split('\n');
  const head = lines.find((l) => l.trim().startsWith('#'));
  const cols = head ? head.replace('#', '').trim().split(/\s+/) : [];
  const rows = lines.filter((l) => l.trim() && !l.trim().startsWith('#')).map((l) => l.trim().split(/\s+/).map(num));
  return { cols, rows };
}

/**
 * Pseudo-wavefunction file (`prefixps.wfc`): columns r, then PS orbitals, then the matching AE orbitals.
 * @returns {r, ps: {label: number[]}, ae: {label: number[]}}
 */
export function readPsWfc(text) {
  const { cols, rows } = readTable(text);
  const n = (cols.length - 1) / 2;
  const col = (j) => rows.map((x) => x[j]);
  const ps = {}, ae = {};
  for (let j = 0; j < n; j++) { ps[cols[1 + j]] = col(1 + j); ae[cols[1 + n + j]] = col(1 + n + j); }
  // ld1 may store the AE orbital with the opposite sign: align it with the PS one beyond the core
  for (const k of Object.keys(ps)) {
    const i = rows.length - 1 - rows.slice().reverse().findIndex((x) => x[0] < 6);
    if (Math.sign(ps[k][i]) !== Math.sign(ae[k][i])) ae[k] = ae[k].map((v) => -v);
  }
  return { r: col(0), ps, ae };
}

/** Logarithmic derivatives (`prefix.dlog`, `prefixps.dlog`): {e, l: [values for l = 0, 1, …]}. */
export function readLogder(text) {
  const rows = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).map((l) => l.trim().split(/\s+/).map(num));
  return { e: rows.map((x) => x[0]), l: rows[0].slice(1).map((_, j) => rows.map((x) => x[j + 1])) };
}

/** Number of poles of a logarithmic derivative on its energy grid (it jumps from −∞ to +∞ as E increases). */
export const poles = (ys) => ys.slice(1).filter((y, i) => y - ys[i] > 5).length;

/**
 * Transferability test (`prefix.test` of an iswitch = 2 run): one entry per configuration.
 * @returns [{states: [{label, occ, ae, ps}], dEae, dEps}]  (the first configuration has no dE)
 */
export function readTest(text) {
  const confs = [];
  let cur = null;
  for (const line of text.split('\n')) {
    const st = line.match(/^\s*\d+\s+\d+\s+(\d[SPDF])\s+\d+\(\s*([\d.]+)\)\s+(\S+)\s+(\S+)/);
    if (st) {
      if (!cur || cur.closed) { cur = { states: [], closed: false }; confs.push(cur); }
      cur.states.push({ label: st[1], occ: num(st[2]), ae: num(st[3]), ps: num(st[4]) });
      continue;
    }
    let m;
    if ((m = line.match(/dEtot_ae =\s+(\S+)/))) cur.dEae = num(m[1]);
    else if ((m = line.match(/dEtot_ps =\s+(\S+)/))) { cur.dEps = num(m[1]); cur.closed = true; }
    else if (/Etotps =/.test(line) && cur) cur.closed = true;
  }
  return confs.map(({ closed, ...c }) => c);
}

/** Spherical-Bessel cutoff test from ld1.x stdout: [{ecut, l: [[E(N=1), E(N=2), …] for l = 0, 1, …]}]. */
export function readBessel(stdout) {
  const out = [];
  let cur = null;
  for (const line of stdout.split('\n')) {
    let m;
    if ((m = line.match(/^\s*Cutoff \(Ry\) :\s+(\S+)/))) { cur = { ecut: num(m[1]), l: [] }; out.push(cur); }
    else if (cur && (m = line.match(/^\s*E\(L=(\d)\) =\s+(.*)$/))) cur.l[+m[1]] = [...m[2].matchAll(/(-?[\d.]+)\s*Ry/g)].map((x) => num(x[1]));
  }
  return out;
}

/** All-electron levels (first table of an ld1.x run): [{label, occ, e}] with e in Ry. */
export function readLevels(stdout) {
  const lines = stdout.split('\n');
  const i = lines.findIndex((l) => /n l\s+nl\s+e\(Ry\)/.test(l));
  const out = [];
  for (let j = i + 1; i >= 0 && j < lines.length; j++) {
    const m = lines[j].match(/^\s*\d+\s+\d+\s+(\d[SPDF])\s*\d?\(\s*([\d.]+)\)\s+(\S+)/);
    if (!m) break;
    out.push({ label: m[1], occ: num(m[2]), e: num(m[3]) });
  }
  return out;
}

/** Matching radii ld1.x actually used (snapped to its radial grid): {label: rc}. */
export const readRcut = (stdout) => Object.fromEntries([...stdout.matchAll(/Wfc\s+(\d[SPDF])\s+rcut=\s*(\S+)/g)].map((m) => [m[1], num(m[2])]));
