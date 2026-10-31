// Small dense linear algebra for the vibrations lesson.

/** Eigen-decomposition of a real symmetric matrix by cyclic Jacobi rotations. Returns {values, vectors (columns)}, ascending. */
export function symmetricEigen(A, { tol = 1e-12, maxSweeps = 100 } = {}) {
  const n = A.length;
  const a = A.map((r) => [...r]);
  const v = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
    if (off < tol) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
  }
  const order = [...Array(n).keys()].sort((i, j) => a[i][i] - a[j][j]);
  return { values: order.map((i) => a[i][i]), vectors: order.map((i) => v.map((row) => row[i])) };
}

// SI constants (CODATA 2018) for converting a mass-weighted Hessian in Ry/(bohr²·amu) to wavenumbers
const RY_J = 2.1798723611035e-18, BOHR_M = 5.29177210903e-11, AMU_KG = 1.66053906660e-27, C_CM = 2.99792458e10;

/**
 * Harmonic frequencies from a Cartesian force-constant matrix H (Ry/bohr², 3N×3N) and masses (amu, N).
 * Returns modes sorted by frequency: {cm (cm⁻¹, negative = imaginary), thz, vector (mass-weighted, normalised), displacement (Cartesian, per atom)}.
 */
export function harmonicModes(H, masses) {
  const n = H.length;
  const m = masses.flatMap((x) => [x, x, x]);
  const D = H.map((row, i) => row.map((h, j) => (0.5 * (h + H[j][i])) / Math.sqrt(m[i] * m[j])));
  const { values, vectors } = symmetricEigen(D);
  return values.map((lam, k) => {
    const omega = Math.sqrt(Math.abs(lam) * RY_J / (BOHR_M ** 2 * AMU_KG));   // rad/s
    const cm = Math.sign(lam) * omega / (2 * Math.PI * C_CM);
    const e = vectors[k];
    const u = e.map((x, i) => x / Math.sqrt(m[i]));
    const umax = Math.max(...u.map(Math.abs)) || 1;
    return {
      cm, thz: (Math.sign(lam) * omega) / (2 * Math.PI * 1e12), vector: e,
      displacement: Array.from({ length: n / 3 }, (_, a) => [u[3 * a] / umax, u[3 * a + 1] / umax, u[3 * a + 2] / umax]),
    };
  });
}
