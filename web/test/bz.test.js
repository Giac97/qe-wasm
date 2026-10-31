import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reciprocal, wignerSeitz, edgesOf, highSymmetryPoints } from '../src/qe/bz.js';

// QE ibrav cells in units of a
const CELLS = {
  sc: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  fcc: [[-0.5, 0, 0.5], [0, 0.5, 0.5], [-0.5, 0.5, 0]],
  bcc: [[0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, -0.5, 0.5]],
  hex: [[1, 0, 0], [-0.5, Math.sqrt(3) / 2, 0], [0, 0, 1.6]],
};
const count = (cell) => { const bz = wignerSeitz(reciprocal(cell)); return [bz.vertices.length, bz.faces.length, edgesOf(bz.faces).length]; };

test('Brillouin-zone shapes (vertices, faces, edges; Euler V − E + F = 2)', () => {
  assert.deepEqual(count(CELLS.sc), [8, 6, 12]);      // cube
  assert.deepEqual(count(CELLS.fcc), [24, 14, 36]);   // truncated octahedron
  assert.deepEqual(count(CELLS.bcc), [14, 12, 24]);   // rhombic dodecahedron
  assert.deepEqual(count(CELLS.hex), [12, 8, 18]);    // hexagonal prism
});

test('fcc high-symmetry points lie on the zone boundary (L, X, K, W, U) ', () => {
  const b = reciprocal(CELLS.fcc);
  const Gs = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++)
    if (i || j || k) Gs.push([0, 1, 2].map((d) => i * b[0][d] + j * b[1][d] + k * b[2][d]));
  for (const [name, p] of Object.entries(highSymmetryPoints(2))) {
    if (name === 'Γ') continue;
    // on the boundary: max over G of (G·k − |G|²/2) is 0
    const m = Math.max(...Gs.map((G) => G[0] * p[0] + G[1] * p[1] + G[2] * p[2] - (G[0] ** 2 + G[1] ** 2 + G[2] ** 2) / 2));
    assert.ok(Math.abs(m) < 1e-9, `${name} not on the boundary (${m})`);
  }
});

test('folding maps equivalent points into the first zone', async () => {
  const { foldToBZ } = await import('../src/qe/bz.js');
  const b = reciprocal(CELLS.fcc);
  // (2, 0, 0)·2π/a is a reciprocal-lattice vector of fcc → folds to Γ; (1.5, 0, 0) → (−0.5, 0, 0)
  assert.ok(Math.hypot(...foldToBZ([2, 0, 0], b)) < 1e-12);
  const f = foldToBZ([1.5, 0, 0], b);
  assert.ok(Math.abs(f[0] + 0.5) < 1e-12 && Math.abs(f[1]) < 1e-12 && Math.abs(f[2]) < 1e-12);
});
