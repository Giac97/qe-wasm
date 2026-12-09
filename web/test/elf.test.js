// ELF helpers (qe/elf.js) on a synthetic periodic grid: profiles, minimal images, the off-bond (lone-pair) maximum.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alongLine, offBondMax, minimalImage, peak } from '../src/qe/elf.js';

const BOHR = 0.529177210903;

/** A 10-bohr cubic box, 40³ grid, with Gaussian bumps (centres in bohr) on a zero background, periodic. */
function box(bumps) {
  const n = 40, L = 10, h = L / n;
  const data = new Float32Array(n * n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    let v = 0;
    for (const { c, a, w } of bumps) {
      const d = [i * h - c[0], j * h - c[1], k * h - c[2]].map((x) => x - L * Math.round(x / L));
      v += a * Math.exp(-(d[0] ** 2 + d[1] ** 2 + d[2] ** 2) / (w * w));
    }
    data[(i * n + j) * n + k] = v;
  }
  return { n: [n, n, n], origin: [0, 0, 0], axes: [[h, 0, 0], [0, h, 0], [0, 0, h]], cell: [[L, 0, 0], [0, L, 0], [0, 0, L]], data, atoms: [] };
}

test('minimalImage wraps across the box', () => {
  const c = box([]);
  assert.deepEqual(minimalImage(c, [9.5, 0, 0], [0.5, 0, 0]).map((x) => +x.toFixed(9)), [-1, 0, 0]);
  assert.deepEqual(minimalImage(c, [1, 2, 3], [0, 0, 0]), [1, 2, 3]);
});

test('alongLine and peak: a bump halfway along the line', () => {
  const c = box([{ c: [5, 5, 5], a: 0.9, w: 0.8 }]);
  const prof = alongLine(c, [3, 5, 5], [7, 5, 5], 81);
  assert.equal(prof.length, 81);
  assert.ok(Math.abs(prof.at(-1).x - 4 * BOHR) < 1e-12);
  const p = peak(prof);
  assert.ok(Math.abs(p.x - 2 * BOHR) < 0.05, `peak at ${p.x}`);
  assert.ok(p.v > 0.85 && p.v <= 0.9);
});

test('offBondMax finds the lone pair and ignores bumps on the bonds', () => {
  // centre at the origin; a strong bump along the "bond" +x, a weaker one at 120° (the lone pair), across the boundary
  const lpDir = [Math.cos((2 * Math.PI) / 3), -Math.sin((2 * Math.PI) / 3), 0];
  const c = box([
    { c: [1.5, 0, 0], a: 1.0, w: 0.5 },
    { c: lpDir.map((x) => 1.2 * x), a: 0.8, w: 0.5 },
  ]);
  const lp = offBondMax(c, [0, 0, 0], [[1.8, 0, 0]], { minAngle: 70 });
  assert.ok(lp.value > 0.7 && lp.value <= 0.8, `value ${lp.value}`);
  assert.ok(Math.abs(lp.distÅ - 1.2 * BOHR) < 0.15, `distance ${lp.distÅ}`);
  const cosAngle = lp.dir[0] * lpDir[0] + lp.dir[1] * lpDir[1] + lp.dir[2] * lpDir[2];
  assert.ok(cosAngle > 0.95, `direction off by ${Math.acos(cosAngle)} rad`);
  // with the lone-pair direction declared as a bond too, nothing strong is left
  const none = offBondMax(c, [0, 0, 0], [[1.8, 0, 0], lpDir], { minAngle: 70 });
  assert.ok(none.value < 0.2, `left over ${none.value}`);
});
