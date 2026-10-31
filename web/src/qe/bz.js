// First Brillouin zone (Wigner–Seitz cell of the reciprocal lattice) and high-symmetry points.
// Units: reciprocal vectors in 2π/a when the cell is given in units of a.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => a.map((x) => x * s);
const norm = (a) => Math.hypot(...a);

/** Reciprocal vectors b_i with a_i · b_j = δ_ij (i.e. in units of 2π). */
export function reciprocal(cell) {
  const [a1, a2, a3] = cell;
  const v = dot(a1, cross(a2, a3));
  return [scale(cross(a2, a3), 1 / v), scale(cross(a3, a1), 1 / v), scale(cross(a1, a2), 1 / v)];
}

function solve3(rows, rhs) {
  const [r0, r1, r2] = rows;
  const det = dot(r0, cross(r1, r2));
  if (Math.abs(det) < 1e-10) return null;
  // Cramer's rule via cross products
  return scale([
    dot(rhs, [cross(r1, r2)[0], cross(r2, r0)[0], cross(r0, r1)[0]]),
    dot(rhs, [cross(r1, r2)[1], cross(r2, r0)[1], cross(r0, r1)[1]]),
    dot(rhs, [cross(r1, r2)[2], cross(r2, r0)[2], cross(r0, r1)[2]]),
  ], 1 / det);
}

/**
 * Wigner–Seitz cell of the lattice spanned by `b` (rows).
 * Returns {vertices: [[x,y,z]], faces: [[vertex indices, ordered around the face]], normals}.
 */
export function wignerSeitz(b) {
  const Gs = [];
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++)
      for (let k = -2; k <= 2; k++)
        if (i || j || k) Gs.push([0, 1, 2].map((d) => i * b[0][d] + j * b[1][d] + k * b[2][d]));
  Gs.sort((p, q) => norm(p) - norm(q));
  const planes = Gs.slice(0, 40).map((G) => ({ n: G, d: dot(G, G) / 2 }));
  const scaleLen = norm(Gs[0]);
  const eps = 1e-7 * scaleLen * scaleLen;
  const inside = (k) => Gs.every((G) => dot(G, k) <= dot(G, G) / 2 + eps);

  const vertices = [];
  for (let i = 0; i < planes.length; i++)
    for (let j = i + 1; j < planes.length; j++)
      for (let l = j + 1; l < planes.length; l++) {
        const p = solve3([planes[i].n, planes[j].n, planes[l].n], [planes[i].d, planes[j].d, planes[l].d]);
        if (!p || !inside(p)) continue;
        if (!vertices.some((v) => norm(sub(v, p)) < 1e-6 * scaleLen)) vertices.push(p);
      }

  const faces = [], normals = [];
  for (const { n, d } of planes) {
    const on = vertices.map((v, i) => [v, i]).filter(([v]) => Math.abs(dot(n, v) - d) < 1e-6 * scaleLen * scaleLen);
    if (on.length < 3) continue;
    const c = scale(on.reduce((s, [v]) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]), 1 / on.length);
    const u = sub(on[0][0], c);
    const w = cross(n, u);
    on.sort(([p], [q]) => Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u)) - Math.atan2(dot(sub(q, c), w), dot(sub(q, c), u)));
    faces.push(on.map(([, i]) => i));
    normals.push(scale(n, 1 / norm(n)));
  }
  return { vertices, faces, normals };
}

/** Map k (Cartesian) into the first Brillouin zone by subtracting the reciprocal-lattice vector closest to it. */
export function foldToBZ(k, b) {
  let best = k, bestLen = norm(k);
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++)
      for (let l = -2; l <= 2; l++) {
        const q = [0, 1, 2].map((d) => k[d] - (i * b[0][d] + j * b[1][d] + l * b[2][d]));
        const n = norm(q);
        if (n < bestLen - 1e-9) { best = q; bestLen = n; }
      }
  return best;
}

/** Unique edges [i, j] of a face list. */
export function edgesOf(faces) {
  const seen = new Set(), out = [];
  for (const f of faces)
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!seen.has(key)) { seen.add(key); out.push([a, b]); }
    });
  return out;
}

/**
 * Conventional high-symmetry points (Cartesian, units of 2π/a) for the Bravais lattices the app uses.
 * `ca` = c/a for hexagonal lattices.
 */
export function highSymmetryPoints(ibrav, ca = 1) {
  const s3 = Math.sqrt(3);
  switch (ibrav) {
    case 1: return { Γ: [0, 0, 0], X: [0.5, 0, 0], M: [0.5, 0.5, 0], R: [0.5, 0.5, 0.5] };
    case 2: return { Γ: [0, 0, 0], X: [1, 0, 0], L: [0.5, 0.5, 0.5], K: [0.75, 0.75, 0], W: [1, 0.5, 0], U: [1, 0.25, 0.25] };
    case 3: case -3: return { Γ: [0, 0, 0], H: [0, 0, 1], N: [0.5, 0.5, 0], P: [0.5, 0.5, 0.5] };
    case 4: return { Γ: [0, 0, 0], M: [0.5, 0.5 / s3, 0], K: [1 / 3, 1 / s3, 0], A: [0, 0, 0.5 / ca] };
    default: return { Γ: [0, 0, 0] };
  }
}
