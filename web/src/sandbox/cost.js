// Cost estimate for the guided builder: run time and memory of a pw.x job in the browser, from quantities
// known before running. Fitted by tools/fit-cost.mjs on 54 tools/builder-smoke.mjs runs (Node build, 6 jobs in
// parallel, 2026-10-30): 41/54 within a factor of 2, 90% within ×2.5, worst ×3.7. Most of the remaining error is
// the number of SCF iterations, which cannot be known in advance, and it mostly underestimates heavy PBE
// (ultrasoft/PAW) jobs. So the UI shows a range and judges the traffic light on 1.5 × the estimate.

import { irRuns } from '../qe/ir.js';

const BOHR3 = 0.529177210903 ** 3;

// irreducible fraction of the Monkhorst–Pack grid per ibrav (median of the smoke runs); 0 = imported cell (no data, conservative)
export const KRED = { 0: 0.25, 1: 0.068, 2: 0.057, 3: 0.048, 4: 0.122 };
// t = A·W1^ALPHA + B·nfft·ln(nfft) + C_NL·nks·nspin·nbnd·npw·(nat + nAug)
export const FIT = { A: 0.005852, ALPHA: 0.5, B_LDA: 2.319e-7, B_GGA: 3.847e-7, C_NL: 6.848e-6 };
const BROWSER_T0 = 0.5;   // per run: the browser keeps the compiled module

/** Features of a job. f = {vol (Å³), wfc, rho, kgrid | null, ibrav, nelec, metal, nspin}. */
export function features(f, kred = KRED) {
  const omega = f.vol / BOHR3;
  const npw = Math.max(50, (omega * f.wfc ** 1.5) / (6 * Math.PI ** 2));
  const ktot = f.kgrid ? f.kgrid.reduce((a, b) => a * b, 1) : 1;
  const nks = f.kgrid ? Math.max(1, Math.round(ktot * (kred[f.ibrav] ?? 0.25))) : 1;
  const half = Math.ceil(f.nelec / 2);
  const nbnd = f.metal ? Math.max(Math.ceil(1.2 * half), half + 4) : half;
  const nspin = f.nspin || 1;
  const nfft = ((omega * f.rho ** 1.5) / (6 * Math.PI ** 2)) * 8;   // dense FFT grid (up to a constant)
  return { npw: Math.round(npw), nks, nbnd, nspin, nfft, W: nks * nspin * nbnd * npw * Math.log(npw) };
}

const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
const fmtTime = (s) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : `${(s / 60).toFixed(s < 600 ? 1 : 0)} min`);

/** Estimate for a generate() result: {secs, label, range, memMB, memLabel, level: green|amber|red, block, ...features}. */
export function estimate(gen) {
  const m = gen.meta;
  const f = features({ vol: Math.abs(det(gen.structure.cell)), wfc: m.wfc, rho: m.rho, kgrid: m.kpts, ibrav: m.ibrav, nelec: m.nelec, metal: m.metal, nspin: m.magnetic ? 2 : 1 });
  const scf = (ff) => FIT.A * ff.W ** FIT.ALPHA + (m.gga ? FIT.B_GGA : FIT.B_LDA) * ff.nfft * Math.log(ff.nfft)
    + FIT.C_NL * ff.nks * ff.nspin * ff.nbnd * ff.npw * (m.nat + m.nAug);
  const one = scf(f);
  // the k-point work of an SCF run, per k-point (for the non-self-consistent steps of a band structure)
  const perK = (one - (m.gga ? FIT.B_GGA : FIT.B_LDA) * f.nfft * Math.log(f.nfft)) / f.nks;
  let secs, steps = 1;
  if (gen.task === 'bands') {
    // scf + nscf on a 2× denser grid + ~80 path points; a non-self-consistent pass ≈ 40% of an SCF per k-point
    const dense = features({ vol: Math.abs(det(gen.structure.cell)), wfc: m.wfc, rho: m.rho, kgrid: m.kpts.map((n) => Math.min(2 * n, 16)), ibrav: m.ibrav, nelec: m.nelec, metal: m.metal });
    steps = 3;
    secs = one + 0.4 * perK * (dense.nks + 80);
  } else if (gen.task === 'eos') {
    steps = 7;
    secs = 7 * one;
  } else if (gen.task === 'ir') {
    // a relaxation, then two SCF runs per displacement
    steps = irRuns(gen.structure.atoms);
    secs = one * (2.5 + steps - 1);
  } else {
    // later relaxation cycles restart from the previous wavefunctions: measured ≈ 2–3 SCF-equivalents
    secs = one * (gen.task === 'relax' ? 2.5 : gen.task === 'vc-relax' ? 3.5 : 1);
  }
  secs += BROWSER_T0 * steps;
  // memory: wavefunctions for every k (kept in RAM for small runs) + ~30 work arrays on the dense FFT grid,
  // whose size is Ω·ecutrho^1.5/π³ (nfft above carries an extra constant factor of 4/(3π)·π³/π² ≈ 4.2)
  const memMB = (16 * f.npw * f.nbnd * (f.nks * f.nspin + 4) + 16 * (f.nfft / 4.2) * 30) / 1e6 + 60;
  const careful = 1.5 * secs;   // the fit mostly underestimates heavy jobs
  const level = careful > 240 || memMB > 3000 ? 'red' : careful > 45 || memMB > 1500 ? 'amber' : 'green';
  return {
    ...f, steps, secs, memMB, level, block: level === 'red',
    label: fmtTime(secs), range: `${fmtTime(secs / 2)}–${fmtTime(2 * secs)}`,
    memLabel: memMB < 1000 ? `${Math.round(memMB / 10) * 10} MB` : `${(memMB / 1000).toFixed(1)} GB`,
  };
}
