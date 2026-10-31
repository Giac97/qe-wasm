// Fit the guided builder's cost model to build/builder-smoke.json (written by tools/builder-smoke.mjs).
// Model: t = T0 + C · W^ALPHA, with W = nks · nspin · nbnd · npw · ln(npw) from features known before the run.
//   node tools/fit-cost.mjs
import { readFileSync } from 'node:fs';
import { features } from '../web/src/sandbox/cost.js';
import { DEFAULT_STATE, catalogue, generate, PROTOTYPES } from '../web/src/sandbox/builder.js';

// number of ultrasoft/PAW atoms per case, regenerated from the (deterministic) builder
const lib = JSON.parse(readFileSync(new URL('../web/public/pseudo-library/index.json', import.meta.url)));
const cat = catalogue(lib);
function augAtoms(tag) {
  const [functional, accuracy, ...rest] = tag.split(/\s+/);
  const st = rest[0] === 'molecule'
    ? { ...DEFAULT_STATE, source: 'molecule', molecule: rest[1], functional, accuracy }
    : { ...DEFAULT_STATE, proto: rest[0], species: PROTOTYPES.find((p) => p.id === rest[0]).example, functional, accuracy };
  const g = generate(st, cat);
  return g.structure.atoms.filter((a) => cat[functional][a.s]?.type !== 'NC').length;
}

const rows = JSON.parse(readFileSync(new URL('../build/builder-smoke.json', import.meta.url))).filter((r) => r.ok);
let T0 = 1.5;     // Node start-up + wasm compile, included in the measured wall time (fitted below)

// k-point reduction per lattice: observed irreducible / full grid
const red = {};
for (const r of rows) {
  if (!r.f.kgrid) continue;
  const tot = r.f.kgrid.reduce((a, b) => a * b, 1);
  (red[r.f.ibrav] ||= []).push(r.f.nks / tot);
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
console.log('k-point reduction (median irreducible/full) by ibrav:', Object.fromEntries(Object.entries(red).map(([k, v]) => [k, +median(v).toFixed(3)])));

// three-term model, fitted by minimising the *relative* error: t − T0 = A·W1^α + B·W2 + C·W3
//   W1 = nks·nspin·nbnd·npw·ln(npw)   (wavefunction work, per k-point and band)
//   W2 = nfft·ln(nfft)                (dense-grid work: density and potential)
//   W3 = n_aug·nfft                   (ultrasoft/PAW augmentation, per US/PAW atom on the dense grid)
const kred = Object.fromEntries(Object.entries(red).map(([k, v]) => [k, median(v)]));
const raw = rows.map((r) => {
  const f = features(r.f, kred);
  const gga = r.tag.startsWith('PBE');
  // W2: dense-grid work, separate coefficients for LDA and GGA (gradient corrections need extra FFTs)
  // W3: nonlocal pseudopotential work ∝ k-points × bands × plane waves × atoms (≈ projectors), heavier for US/PAW
  const W3 = f.nks * f.nspin * f.nbnd * f.npw * (r.f.nat + augAtoms(r.tag));
  return { tag: r.tag, secs: r.secs, W1: f.W, W2: gga ? 0 : f.nfft * Math.log(f.nfft), W4: gga ? f.nfft * Math.log(f.nfft) : 0, W3 };
});
let pts = [];
function lsq(alpha) {
  // minimise Σ ((A x1 + B x2 + C x3 + D x4)/t − 1)²: normal equations, Gaussian elimination
  const n = 4, M = Array.from({ length: n }, () => Array(n + 1).fill(0));
  for (const p of pts) {
    const x = [p.W1 ** alpha / p.t, p.W2 / p.t, p.W3 / p.t, p.W4 / p.t];
    for (let i = 0; i < n; i++) { M[i][n] += x[i]; for (let j = 0; j < n; j++) M[i][j] += x[i] * x[j]; }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
let best = null;
for (let t0 = 0.5; t0 <= 4.01; t0 += 0.25) {
pts = raw.map((p) => ({ ...p, t: Math.max(p.secs - t0, 0.2) }));
for (let alpha = 0.5; alpha <= 1.2; alpha += 0.02) {
  const [A, B, C, D] = lsq(alpha);
  if (A < 0 || B < 0 || C < 0 || D < 0) continue;
  const err = pts.reduce((m, p) => m + Math.log((A * p.W1 ** alpha + B * p.W2 + C * p.W3 + D * p.W4) / p.t) ** 2, 0);
  if (!best || err < best.err) best = { alpha, A, B, C, D, err, t0 };
}
}
T0 = best.t0;
pts = raw.map((p) => ({ ...p, t: Math.max(p.secs - T0, 0.2) }));
console.log(`fit: t = ${T0} + ${best.A.toExponential(3)}·W1^${best.alpha.toFixed(2)} + ${best.B.toExponential(3)}·W2(LDA) + ${best.D.toExponential(3)}·W2(GGA) + ${best.C.toExponential(3)}·W3`);
let worst = 1, within2 = 0;
for (const p of pts) {
  const pred = best.A * p.W1 ** best.alpha + best.B * p.W2 + best.C * p.W3 + best.D * p.W4;
  const ratio = Math.max(pred / p.t, p.t / pred);
  worst = Math.max(worst, ratio);
  if (ratio <= 2) within2++;
  else console.log(`  off by ×${ratio.toFixed(2)}: ${p.tag} measured ${(p.t + T0).toFixed(1)} s, predicted ${(pred + T0).toFixed(1)} s`);
}
console.log(`${within2}/${pts.length} within a factor of 2 (worst ×${worst.toFixed(2)})`);
console.log(`KRED = ${JSON.stringify(Object.fromEntries(Object.entries(kred).map(([k, v]) => [k, +v.toFixed(3)])))}`);
console.log(`FIT = ${JSON.stringify({ T0, A: +best.A.toPrecision(4), ALPHA: +best.alpha.toFixed(2), B_LDA: +best.B.toPrecision(4), B_GGA: +best.D.toPrecision(4), C_NL: +best.C.toPrecision(4) })}`);
const ratios = pts.map((p) => { const pred = best.A * p.W1 ** best.alpha + best.B * p.W2 + best.C * p.W3 + best.D * p.W4; return Math.max(pred / p.t, p.t / pred); }).sort((a, b) => a - b);
console.log(`ratio percentiles: median ×${ratios[Math.floor(ratios.length / 2)].toFixed(2)}, 90% ×${ratios[Math.floor(0.9 * ratios.length)].toFixed(2)}`);
