import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symmetricEigen, harmonicModes } from '../src/qe/linalg.js';

test('Jacobi eigenvalues and eigenvectors of a symmetric matrix', () => {
  const A = [[4, 1, 2], [1, 3, 0], [2, 0, 5]];
  const { values, vectors } = symmetricEigen(A);
  for (let k = 0; k < 3; k++) {
    const v = vectors[k];
    const Av = A.map((r) => r.reduce((s, x, j) => s + x * v[j], 0));
    Av.forEach((x, i) => assert.ok(Math.abs(x - values[k] * v[i]) < 1e-9));
  }
  assert.ok(Math.abs(values.reduce((a, b) => a + b) - 12) < 1e-9);   // trace
});

test('two masses on a spring: one zero mode and ω = sqrt(k/μ)', () => {
  // 1D spring along x between atoms of 12 and 16 amu, k = 1 Ry/bohr²; y, z free
  const k = 1, H = Array.from({ length: 6 }, () => Array(6).fill(0));
  H[0][0] = k; H[3][3] = k; H[0][3] = -k; H[3][0] = -k;
  const modes = harmonicModes(H, [12, 16]);
  const mu = (12 * 16) / 28;
  const expected = Math.sqrt(k * 2.1798723611035e-18 / ((5.29177210903e-11) ** 2 * mu * 1.66053906660e-27)) / (2 * Math.PI * 2.99792458e10);
  assert.ok(Math.abs(modes[5].cm - expected) / expected < 1e-9);
  assert.ok(modes.slice(0, 5).every((m) => Math.abs(m.cm) < 1e-3));   // cm⁻¹; Jacobi tolerance limits the zeros
  // the two atoms move in opposite directions along x
  assert.ok(Math.sign(modes[5].displacement[0][0]) === -Math.sign(modes[5].displacement[1][0]));
});
