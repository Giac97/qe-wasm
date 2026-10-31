import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { besselJ, missingNorm, cutoffFor } from '../src/qe/radial.js';
import { readUpf } from '../src/qe/upf.js';
import { readPsWfc, readTable } from '../src/qe/ld1.js';

const fx = (n) => readFileSync(new URL(`./fixtures/ld1-si/${n}`, import.meta.url), 'utf8');

test('spherical Bessel functions: series and closed forms meet at x = 1, small-x limit', () => {
  // reference values (A&S 10.1): j0(1) = sin 1, j1(1) = sin 1 − cos 1, j2(1), j3(1)
  const ref = [0.8414709848078965, 0.3011686789397568, 0.06203505201137386, 0.009006581117112516];
  for (let l = 0; l <= 3; l++) {
    assert.ok(Math.abs(besselJ(l, 0.9999999) - ref[l]) < 1e-7, `series l=${l}`);
    assert.ok(Math.abs(besselJ(l, 1.0000001) - ref[l]) < 1e-7, `closed l=${l}`);
  }
  // j3(x) → x³/105 for small x (where the closed form fails)
  assert.ok(Math.abs(besselJ(3, 0.004) / (0.004 ** 3 / 105) - 1) < 1e-5);
  assert.ok(Math.abs(besselJ(1, 2) - 0.4353977749) < 1e-9);
});

test('missing norm of a Gaussian matches the analytic result', () => {
  // u = r·exp(−r²/2): f(q) = √(π/2)·exp(−q²/2), missing(E) = erfc-like: 1 − P(q) with P from (2/π)∫ f² q² dq / ∫ u² dr
  const r = Array.from({ length: 1200 }, (_, i) => 1e-4 * Math.exp(i * 0.0125));
  const u = r.map((x) => x * Math.exp(-x * x / 2));
  const m = missingNorm(r, u, 0, { emax: 36, n: 600 });
  // exact: missing(q) = 1 − [erf(q) − (2/√π) q e^{−q²}]
  const erf = (x) => { const t = 1 / (1 + 0.3275911 * x); return 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };
  for (const E of [1, 4, 9]) {
    const k = m.E.findIndex((e) => e >= E), q = Math.sqrt(m.E[k]);
    const exact = 1 - (erf(q) - (2 / Math.sqrt(Math.PI)) * q * Math.exp(-q * q));
    assert.ok(Math.abs(m.missing[k] - exact) < 2e-3, `E=${E}: ${m.missing[k]} vs ${exact}`);
  }
});

test('Si: the pseudo 3s needs far fewer plane waves than the all-electron one', () => {
  const w = readPsWfc(fx('sips.wfc'));
  const ps = cutoffFor(missingNorm(w.r, w.ps['3S'], 0), 1e-3), ae = cutoffFor(missingNorm(w.r, w.ae['3S'], 0), 1e-3);
  assert.ok(ps < 40, `PS 3s: ${ps} Ry`);
  assert.ok(ae === null || ae > 4 * ps, `AE 3s: ${ae} Ry`);
});

test('readUpf: header, mesh, local potential, projectors, valence charge', () => {
  const u = readUpf(fx('Si.lab.UPF'));
  assert.equal(u.zval, 4);
  assert.equal(u.r.length, u.local.length);
  assert.equal(u.betas.length, 1);
  assert.equal(u.betas[0].l, 0);
  // the local potential tends to −2 Z_val / r far away (Ry)
  const i = u.r.findIndex((x) => x > 8);
  assert.ok(Math.abs(u.local[i] * u.r[i] + 2 * u.zval) < 0.05, `r·V_loc = ${u.local[i] * u.r[i]}`);
  // ∫ 4πr²ρ dr = Z_val
  const q = u.rhoatom.reduce((s, v, k) => s + v * u.rab[k], 0);
  assert.ok(Math.abs(q - 4) < 1e-3, `∫ρ = ${q}`);
  assert.deepEqual(readTable(fx('si.wfc')).cols.slice(1), ['3P', '3S', '2P', '2S', '1S']);
});
