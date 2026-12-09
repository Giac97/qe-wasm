// Electron localization function (pp.x plot_num = 8) on a cube grid: profiles along lines and the off-bond maximum
// that marks a lone pair. Lengths in bohr unless a name says Å.
import { sample } from './cube.js';

const BOHR = 0.529177210903;   // Å

/** Values along the segment from → to (bohr): [{x (Å from `from`), v}]. */
export function alongLine(cube, from, to, n = 161) {
  const d = [0, 1, 2].map((i) => to[i] - from[i]), L = Math.hypot(...d);
  return Array.from({ length: n }, (_, k) => {
    const t = k / (n - 1);
    return { x: t * L * BOHR, v: sample(cube, from.map((f, i) => f + t * d[i])) };
  });
}

/** Grid points of the cube as Cartesian positions (bohr), with their value. */
function* points(cube) {
  const { n, axes, origin, data } = cube;
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    yield [[0, 1, 2].map((c) => origin[c] + i * axes[0][c] + j * axes[1][c] + k * axes[2][c]), data[(i * n[1] + j) * n[2] + k]];
  }
}

/** Shortest periodic image of r − c (bohr). */
export function minimalImage(cube, r, c) {
  const [a, b, cc] = cube.cell;
  let best = null, bd = Infinity;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const d = [0, 1, 2].map((x) => r[x] - c[x] + i * a[x] + j * b[x] + k * cc[x]);
    const l = Math.hypot(...d);
    if (l < bd) { bd = l; best = d; }
  }
  return best;
}

/**
 * Largest ELF value in the shell rmin..rmax (bohr) around `center` that is at least `minAngle` (degrees) away from every
 * bond direction: the lone-pair basin of a molecule (H₂O, NH₃), or nothing of note when every pair is bonding (CH₄).
 * @returns {{value, distÅ, dir}} dir: unit vector from the centre
 */
export function offBondMax(cube, center, bonds, { rmin = 0.5, rmax = 2.4, minAngle = 60 } = {}) {
  const cos = Math.cos((minAngle * Math.PI) / 180);
  const units = bonds.map((b) => { const l = Math.hypot(...b); return b.map((x) => x / l); });
  let best = { value: -1, distÅ: null, dir: null };
  for (const [r, v] of points(cube)) {
    if (v <= best.value) continue;
    const d = minimalImage(cube, r, center), l = Math.hypot(...d);
    if (l < rmin || l > rmax) continue;
    if (units.some((u) => (u[0] * d[0] + u[1] * d[1] + u[2] * d[2]) / l > cos)) continue;
    best = { value: v, distÅ: l * BOHR, dir: d.map((x) => x / l) };
  }
  return best;
}

/** Maximum of the profile and where it is (Å along the line). */
export const peak = (prof) => prof.reduce((m, p) => (p.v > m.v ? p : m), { v: -Infinity, x: null });
