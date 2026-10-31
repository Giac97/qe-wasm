import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readOutputXml } from '../src/qe/xml.js';
import { gaussianDos, at } from '../src/qe/dos.js';

const RY_EV = 13.605693122994;
const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

// Reference: native QE dos.x (ngauss = 0, degauss = 0.01 Ry, DeltaE = 0.01 eV) on the same nscf run (Si, 16³, 8 bands).
const ref = fx('si-dosx-degauss0.01Ry.dos').split('\n').filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => l.trim().split(/\s+/).map(Number));

test('Gaussian DOS matches dos.x on the same eigenvalues', () => {
  const r = readOutputXml(fx('si-nscf16-native.xml'));
  const d = gaussianDos(r.eigenvalues, r.weights, { width: 0.01 * RY_EV, emin: -8, emax: 16, de: 0.01, spinFactor: r.spinFactor });
  const peak = Math.max(...ref.map((x) => x[1]));
  let worst = 0;
  for (const [E, dos] of ref) worst = Math.max(worst, Math.abs(at(d.e, d.dos, E) - dos));
  assert.ok(worst / peak < 0.02, `max |ΔDOS| = ${(100 * worst / peak).toFixed(2)}% of the peak`);
  // integrated DOS: 8 valence electrons below the gap (dos.x's own column 3)
  const homo = r.homo;
  assert.ok(Math.abs(at(d.e, d.idos, homo + 0.25) - 8) < 0.02, `N(E_VBM + 0.25 eV) = ${at(d.e, d.idos, homo + 0.25)}`);
  const refN = ref.find((x) => x[0] >= homo + 0.25)[2];
  assert.ok(Math.abs(refN - 8) < 0.05, `dos.x N = ${refN}`);
});
