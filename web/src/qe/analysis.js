// Analysis helpers used by the lessons.

export const RYBOHR3_GPA = 14710.507848260711;

function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/** Least-squares polynomial fit of degree `deg`: returns coefficients c0..c_deg. */
export function polyfit(xs, ys, deg) {
  const n = deg + 1;
  const A = Array.from({ length: n }, () => Array(n).fill(0));
  const b = Array(n).fill(0);
  xs.forEach((x, i) => {
    for (let r = 0; r < n; r++) {
      b[r] += ys[i] * x ** r;
      for (let c = 0; c < n; c++) A[r][c] += x ** (r + c);
    }
  });
  return solve(A, b);
}

/**
 * Third-order Birch-Murnaghan fit. E is a cubic polynomial in x = V^(-2/3),
 * so the fit is linear least squares. V in bohr^3, E in Ry.
 * Returns {V0, E0, B0 (GPa), B1, curve(V)}.
 */
export function birchMurnaghan(V, E) {
  const xs = V.map((v) => v ** (-2 / 3));
  const [c0, c1, c2, c3] = polyfit(xs, E, 3);
  const e = (x) => c0 + c1 * x + c2 * x * x + c3 * x ** 3;
  const d1 = (x) => c1 + 2 * c2 * x + 3 * c3 * x * x;
  const d2 = (x) => 2 * c2 + 6 * c3 * x;
  // minimum: root of d1 with d2 > 0 inside (or near) the sampled range
  const disc = 4 * c2 * c2 - 12 * c3 * c1;
  const roots = disc < 0 ? [] : [(-2 * c2 + Math.sqrt(disc)) / (6 * c3), (-2 * c2 - Math.sqrt(disc)) / (6 * c3)];
  const x0 = roots.filter((x) => x > 0 && d2(x) > 0)
    .sort((a, b) => Math.abs(a - xs[0]) - Math.abs(b - xs[0]))[0];
  if (x0 === undefined) return null;
  const V0 = x0 ** (-3 / 2);
  const dxdV = (-2 / 3) * V0 ** (-5 / 3);
  const B0 = V0 * d2(x0) * dxdV * dxdV;
  // B' = dB/dP at V0, by finite differences of B(V) = V E''(V)
  const Epp = (v) => {
    const x = v ** (-2 / 3), dx = (-2 / 3) * v ** (-5 / 3), ddx = (10 / 9) * v ** (-8 / 3);
    return d2(x) * dx * dx + d1(x) * ddx;
  };
  const h = V0 * 1e-3;
  const dBdV = ((V0 + h) * Epp(V0 + h) - (V0 - h) * Epp(V0 - h)) / (2 * h);
  const B1 = -V0 * dBdV / B0;
  return { V0, E0: e(x0), B0: B0 * RYBOHR3_GPA, B1, curve: (v) => e(v ** (-2 / 3)) };
}

/** High-symmetry path for an fcc lattice, Cartesian coordinates in units of 2pi/a. */
export const FCC_PATH = [
  ['L', [0.5, 0.5, 0.5]], ['Γ', [0, 0, 0]], ['X', [1, 0, 0]], ['U', [1, 0.25, 0.25]],
  ['|K', [0.75, 0.75, 0]], ['Γ', [0, 0, 0]],
];

/**
 * Sample a path with ~`density` points per 2pi/a. Segments whose end label starts
 * with "|" are discontinuities (U|K): no points in between, zero length on the axis.
 * Returns {kpts: [[kx,ky,kz]], x: [...], ticks: [{x, label}]}.
 */
export function samplePath(path, density = 30) {
  const kpts = [], x = [], ticks = [];
  let xpos = 0;
  path.forEach(([label, k], i) => {
    if (i === 0) { kpts.push(k); x.push(0); ticks.push({ x: 0, label }); return; }
    const [, prev] = path[i - 1];
    if (label.startsWith('|')) {
      ticks[ticks.length - 1].label += label;
      kpts.push(k); x.push(xpos);
      return;
    }
    const len = Math.hypot(k[0] - prev[0], k[1] - prev[1], k[2] - prev[2]);
    const n = Math.max(2, Math.round(len * density));
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      kpts.push(prev.map((p, d) => p + t * (k[d] - p)));
      x.push(xpos + t * len);
    }
    xpos += len;
    ticks.push({ x: xpos, label });
  });
  return { kpts, x, ticks };
}

/**
 * Standard band-structure path for the lattices the builder produces (QE ibrav conventions),
 * Cartesian in units of 2π/a, using the same points as bz.js:highSymmetryPoints. Null if unsupported.
 */
export function pathFor(ibrav, ca = 1) {
  const s3 = Math.sqrt(3);
  switch (ibrav) {
    case 1: return [['Γ', [0, 0, 0]], ['X', [0.5, 0, 0]], ['M', [0.5, 0.5, 0]], ['Γ', [0, 0, 0]], ['R', [0.5, 0.5, 0.5]], ['X', [0.5, 0, 0]], ['|M', [0.5, 0.5, 0]], ['R', [0.5, 0.5, 0.5]]];
    case 2: return FCC_PATH;
    case 3: return [['Γ', [0, 0, 0]], ['H', [0, 0, 1]], ['N', [0.5, 0.5, 0]], ['Γ', [0, 0, 0]], ['P', [0.5, 0.5, 0.5]], ['H', [0, 0, 1]], ['|P', [0.5, 0.5, 0.5]], ['N', [0.5, 0.5, 0]]];
    case 4: return [['Γ', [0, 0, 0]], ['M', [0.5, 0.5 / s3, 0]], ['K', [1 / 3, 1 / s3, 0]], ['Γ', [0, 0, 0]], ['A', [0, 0, 0.5 / ca]]];
    default: return null;
  }
}

/**
 * Path axis from the k-points of a bands run (Cartesian, 2π/a), for paths not planned by the app (an edited or
 * hand-written band step). Ticks go where the direction changes; large jumps are discontinuities ("A|B").
 * Corners are labelled Γ at the origin, otherwise by their coordinates.
 */
export function pathFromKpoints(kpts) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len = (v) => Math.hypot(...v);
  const frac = (c) => { const q = ['', '¼', '½', '¾'][Math.round(Math.abs(c) * 4) % 4]; return Math.abs(c * 4 - Math.round(c * 4)) < 1e-4 && q && Math.abs(c) < 1 ? (c < 0 ? '-' : '') + q : String(+c.toFixed(3)); };
  const name = (k) => (len(k) < 1e-6 ? 'Γ' : `(${k.map(frac).join(',')})`);
  const steps = kpts.slice(1).map((k, i) => len(sub(k, kpts[i])));
  const typical = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)] || 1;
  const x = [0], ticks = [{ x: 0, label: name(kpts[0]) }];
  steps.forEach((d, i) => {
    const jump = d > 4 * typical;
    x.push(x[i] + (jump ? 0 : d));
    if (jump) { ticks[ticks.length - 1].label += '|' + name(kpts[i + 1]); return; }
    const next = kpts[i + 2];
    const turn = !next || len(sub(next, kpts[i + 1])) > 4 * typical || (() => {
      const u = sub(kpts[i + 1], kpts[i]), v = sub(next, kpts[i + 1]);
      return (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (len(u) * len(v) || 1) < 0.999;
    })();
    if (turn) ticks.push({ x: x[i + 1], label: name(kpts[i + 1]) });
  });
  return { kpts, x, ticks };
}
