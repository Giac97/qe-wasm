import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPsWfc, readLogder, poles, readTest, readBessel, readLevels, readRcut } from '../src/qe/ld1.js';

// native ld1.x: Si, LDA, Troullier–Martins rc(s) = 2.0, rc(p) = 2.2 bohr, p local (gen.in), then 4 test configurations (test.in)
const fx = (n) => readFileSync(new URL(`./fixtures/ld1-si/${n}`, import.meta.url), 'utf8');

test('all-electron levels, radii and pseudo wavefunctions', () => {
  const out = fx('gen.out');
  assert.deepEqual(readLevels(out).map((l) => l.label), ['1S', '2S', '2P', '3S', '3P']);
  assert.equal(readLevels(out)[3].e, -0.8);
  assert.deepEqual(readRcut(out), { '3S': 1.986 });
  const w = readPsWfc(fx('sips.wfc'));
  assert.deepEqual(Object.keys(w.ps), ['3S', '3P']);
  // beyond rc the pseudo-wavefunction equals the all-electron one; inside it has no nodes
  const i = w.r.findIndex((r) => r > 3);
  assert.ok(Math.abs(w.ps['3S'][i] - w.ae['3S'][i]) < 1e-4);
  const inside = w.ps['3S'].filter((_, k) => w.r[k] < 1.9);
  assert.ok(inside.every((v) => v >= 0) || inside.every((v) => v <= 0));
});

test('logarithmic derivatives and the ghost check', () => {
  const ae = readLogder(fx('si.dlog')), ps = readLogder(fx('sips.dlog'));
  assert.equal(ae.l.length, 3);
  assert.equal(ae.e[0], -2);
  // same number of poles for every l: no ghost
  assert.deepEqual(ae.l.map(poles), ps.l.map(poles));
});

test('transferability test and Bessel cutoff test', () => {
  const t = readTest(fx('sit.test'));
  assert.equal(t.length, 4);
  assert.equal(t[1].dEae, 0.500274);
  assert.equal(t[1].dEps, 0.500056);
  assert.deepEqual(t[1].states[0], { label: '3S', occ: 1, ae: -0.85547, ps: -0.85476 });
  const b = readBessel(fx('gen.out'));
  assert.equal(b[0].ecut, 8);
  assert.deepEqual(b[0].l[0], [-0.7739, -0.0257, 0.0248]);
  assert.equal(b[b.length - 1].ecut, 40);
});
