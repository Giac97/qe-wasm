import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readProjections, channels } from '../src/qe/projwfc.js';
import { readOutputXml } from '../src/qe/xml.js';
import { gaussianDos, at } from '../src/qe/dos.js';

// Si, LDA, 4×4×4 shifted grid (10 k), 8 bands; native projwfc.x (si.pdos_atm1_s = si.pdos_atm#1(Si)_wfc#1(s)) with degauss = 0.02 Ry, DeltaE = 0.05 eV
const fx = (n) => readFileSync(new URL(`./fixtures/projwfc-si/${n}`, import.meta.url), 'utf8');
const RY_EV = 13.605693122994;
const table = (t) => t.split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/).map(Number));

test('readProjections: states and weights', () => {
  const p = readProjections(fx('si.proj.projwfc_up'));
  assert.equal(p.states.length, 8);
  assert.equal(p.nk, 10);
  assert.equal(p.nbnd, 8);
  assert.deepEqual(p.states[1], { atom: 1, species: 'Si', label: '3P', l: 1, m: 1 });
  assert.equal(p.proj[0][0][0], 0.4491074678);
  const ch = channels(p);
  assert.deepEqual(ch.map((c) => c.label), ['Si s', 'Si p']);
  // valence bands are almost fully described by the atomic orbitals (spilling < 2%)
  const sum = ch[0].weight[0][0] + ch[1].weight[0][0];
  assert.ok(sum > 0.98 && sum <= 1.0001, `band 1 at k1: ${sum}`);
});

test('projected DOS matches native projwfc.x', () => {
  const p = readProjections(fx('si.proj.projwfc_up'));
  const x = readOutputXml(fx('si.xml'));
  const width = 0.02 * RY_EV;
  for (const [file, l] of [['si.pdos_atm1_s', 0], ['si.pdos_atm1_p', 1]]) {
    const ref = table(fx(file));
    const states = p.proj.filter((_, s) => p.states[s].atom === 1 && p.states[s].l === l);
    const proj = x.eigenvalues.map((lv, k) => lv.map((_, b) => states.reduce((a, st) => a + st[k][b], 0)));
    const d = gaussianDos(x.eigenvalues, x.weights, { width, emin: ref[0][0], emax: ref[ref.length - 1][0], de: 0.01, spinFactor: x.spinFactor, proj });
    const peak = Math.max(...ref.map((r) => r[1]));
    const worst = Math.max(...ref.map((r) => Math.abs(at(d.e, d.dos, r[0]) - r[1])));
    assert.ok(worst < 0.01 * peak, `${file}: max deviation ${worst} vs peak ${peak}`);
  }
});
