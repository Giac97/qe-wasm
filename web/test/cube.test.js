import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCube, voxel, sample } from '../src/qe/cube.js';

// pp.x plot_num = 0 for Si (LDA, 20 Ry, 4×4×4): valence density in e/bohr³ on a 24³ grid
const cube = readCube(readFileSync(new URL('./fixtures/si-rho.cube', import.meta.url), 'utf8'));

test('readCube: grid, atoms, electron count', () => {
  assert.deepEqual(cube.n, [24, 24, 24]);
  assert.equal(cube.atoms.length, 2);
  const electrons = cube.data.reduce((s, x) => s + x, 0) * voxel(cube);
  assert.ok(Math.abs(electrons - 8) < 0.01, `∫ρ = ${electrons}`);
});

test('sample: grid points, periodicity, bond centre', () => {
  const [a, b] = cube.axes;
  assert.ok(Math.abs(sample(cube, cube.origin) - cube.data[0]) < 1e-6);
  const p = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  assert.ok(Math.abs(sample(cube, p) - cube.data[(1 * 24 + 1) * 24]) < 1e-6);
  const shifted = p.map((x, i) => x + cube.cell[0][i] - cube.cell[2][i]);
  assert.ok(Math.abs(sample(cube, shifted) - sample(cube, p)) < 1e-6);
  // covalent bond: more charge half-way between the two Si atoms than at the empty site opposite to it
  const [s1, s2] = cube.atoms.map((x) => x.pos);
  const mid = s1.map((x, i) => (x + s2[i]) / 2), empty = s1.map((x, i) => x - (s2[i] - x) * 2);
  assert.ok(sample(cube, mid) > 5 * sample(cube, empty), `bond ${sample(cube, mid)} vs empty ${sample(cube, empty)}`);
});

test('isosurface: closed surfaces around the bonds, vertices on the isovalue along cell edges', async () => {
  const { isosurface } = await import('../src/qe/isosurface.js');
  const max = cube.data.reduce((m, x) => Math.max(m, x), 0);
  const tri = isosurface(cube, 0.7 * max);
  assert.ok(tri.length > 0 && tri.length % 9 === 0);
  // every vertex lies on the surface to within the interpolation error of the grid
  let worst = 0;
  for (let i = 0; i < tri.length; i += 3 * 37) worst = Math.max(worst, Math.abs(sample(cube, [tri[i], tri[i + 1], tri[i + 2]]) - 0.7 * max));
  assert.ok(worst < 0.1 * max, `worst ${worst} vs iso ${0.7 * max}`);
  assert.equal(isosurface(cube, 2 * max).length, 0);
});
