// Radial transforms for pseudopotential views: spherical Bessel transforms of r·χ(r) on a (logarithmic) radial grid.

/**
 * Spherical Bessel function j_l(x), l = 0…3. Power series below x = 1 (the closed forms lose all digits to
 * cancellation there for l ≥ 2), closed forms above.
 */
export function besselJ(l, x) {
  if (Math.abs(x) < 1) {
    let pref = 1;
    for (let k = 1; k <= l; k++) pref *= x / (2 * k + 1);   // x^l / (2l+1)!!
    let term = 1, sum = 1;
    for (let k = 1; k < 12; k++) { term *= -(x * x) / (2 * k * (2 * l + 2 * k + 1)); sum += term; }
    return pref * sum;
  }
  const s = Math.sin(x), c = Math.cos(x);
  if (l === 0) return s / x;
  if (l === 1) return s / (x * x) - c / x;
  if (l === 2) return (3 / (x * x) - 1) * s / x - (3 * c) / (x * x);
  return (15 / (x * x * x) - 6 / x) * s / x - (15 / (x * x) - 1) * c / x;
}

/** Integration weights dr for a grid given by its points (trapezoid on the actual spacing). */
export function weights(r) {
  return r.map((_, i) => 0.5 * ((r[Math.min(i + 1, r.length - 1)] - r[i]) + (r[i] - r[Math.max(i - 1, 0)])));
}

/**
 * Plane-wave content of an orbital u(r) = r·R(r) with angular momentum l: f(q) = ∫ j_l(qr) u(r) r dr (so that
 * ∫ |u|² dr = (2/π) ∫ f(q)² q² dq). Returns, on a grid of kinetic energies E = q² (Ry), the fraction of the norm that
 * plane waves above E would have to carry: missing(E) = 1 − (2/π) ∫_0^√E f² q² dq / ∫ u² dr.
 */
export function missingNorm(r, u, l, { emax = 400, n = 400, rmax = 25 } = {}) {
  const idx = r.map((x, i) => (x <= rmax ? i : -1)).filter((i) => i >= 0);
  const rr = idx.map((i) => r[i]), uu = idx.map((i) => u[i]), w = weights(rr);
  const norm = uu.reduce((s, v, i) => s + v * v * w[i], 0);
  const qmax = Math.sqrt(emax), dq = qmax / n;
  const E = [], missing = [];
  let acc = 0, prev = 0;
  for (let k = 0; k <= n; k++) {
    const q = k * dq;
    let f = 0;
    for (let i = 0; i < rr.length; i++) f += besselJ(l, q * rr[i]) * uu[i] * rr[i] * w[i];
    const g = (2 / Math.PI) * f * f * q * q;
    if (k > 0) acc += 0.5 * (g + prev) * dq;
    prev = g;
    E.push(q * q);
    missing.push(Math.max(1 - acc / norm, 1e-7));
  }
  return { E, missing };
}

/** Smallest E (Ry) at which the missing norm drops below `tol` (null if never within the grid). */
export function cutoffFor({ E, missing }, tol) {
  const i = missing.findIndex((m, k) => missing.slice(k).every((x) => x < tol));
  return i < 0 ? null : E[i];
}
