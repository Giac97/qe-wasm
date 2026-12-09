// Reader for pwlab-scf-<iter>.dat: what pw.x used and produced in one SCF iteration, written by the Plane-Wave Lab patch
// to PW/src/electrons.f90 (pwlab_scf_dump) when PWLAB_SCF_DUMP is set. Fortran unformatted sequential records,
// little-endian, 4-byte record markers. Grids are QE's dense FFT grid; fields come back in the layout of qe/cube.js
// (data[(i * n1 + j) * n2 + k], lengths in bohr), so sample() and the slice views work on them unchanged.

const RY_EV = 13.605693122994;

function records(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = [];
  for (let p = 0; p + 4 <= dv.byteLength;) {
    const n = dv.getInt32(p, true);
    if (n < 0 || p + 8 + n > dv.byteLength || dv.getInt32(p + 4 + n, true) !== n) throw new Error('scf dump: bad record marker');
    out.push(new DataView(buf.buffer, buf.byteOffset + p + 4, n));
    p += 8 + n;
  }
  return out;
}

const ints = (dv) => Array.from({ length: dv.byteLength / 4 }, (_, i) => dv.getInt32(4 * i, true));
const f64 = (dv) => Float64Array.from({ length: dv.byteLength / 8 }, (_, i) => dv.getFloat64(8 * i, true));

/**
 * @param {Uint8Array} bytes
 * @returns {{iter, nspin, nks, nbnd, metal, alat, cell, omega, nelec, ef, energies, xk, wk, et, wg, rhoIn, rhoOut, vH, vHxc, vLoc}}
 *   energies in Ry (eband, deband, ehart, etxc, etxcc, ewld, demet, ehartIn), ef/et in eV, xk in 2π/alat;
 *   rhoIn/rhoOut in e/bohr³, potentials in Ry, as cube-like fields {n, origin, axes, cell, data}
 */
export function readScfDump(bytes) {
  const r = records(bytes);
  const [version, iter, nr1, nr2, nr3, nr1x, nr2x, nnr, nspin, nks, nbnd, lgauss] = ints(r[0]);
  if (version !== 1) throw new Error(`scf dump: unknown version ${version}`);
  const d = f64(r[1]);
  const alat = d[0];
  const at = [0, 1, 2].map((i) => [d[1 + 3 * i], d[2 + 3 * i], d[3 + 3 * i]]);   // at(:,i) in units of alat
  const [omega, nelec, ef, eband, deband, ehart, etxc, etxcc, ewld, demet, ehartIn] = d.slice(10);
  const kw = f64(r[2]);
  const xk = Array.from({ length: nks }, (_, k) => [kw[3 * k], kw[3 * k + 1], kw[3 * k + 2]]);
  const wk = Array.from(kw.slice(3 * nks, 4 * nks));
  const ew = f64(r[3]);
  const et = Array.from({ length: nks }, (_, k) => Array.from(ew.slice(k * nbnd, (k + 1) * nbnd), (e) => e * RY_EV));
  const wg = Array.from({ length: nks }, (_, k) => Array.from(ew.slice((nks + k) * nbnd, (nks + k + 1) * nbnd)));

  const cell = at.map((v) => v.map((x) => x * alat));
  const n = [nr1, nr2, nr3];
  const field = (dv) => {
    if (dv.byteLength !== 4 * nnr) throw new Error('scf dump: field size');
    const data = new Float32Array(nr1 * nr2 * nr3);
    for (let k = 0; k < nr3; k++) for (let j = 0; j < nr2; j++) for (let i = 0; i < nr1; i++) {
      data[(i * nr2 + j) * nr3 + k] = dv.getFloat32(4 * (i + j * nr1x + k * nr1x * nr2x), true);
    }
    return { n, origin: [0, 0, 0], axes: cell.map((v, a) => v.map((x) => x / n[a])), cell, data };
  };
  const [rhoIn, rhoOut, vH, vHxc, vLoc] = r.slice(4, 9).map(field);
  return {
    iter, nspin, nks, nbnd, metal: !!lgauss, alat, cell, omega, nelec, ef: ef * RY_EV,
    energies: { eband, deband, ehart, etxc, etxcc, ewld, demet, ehartIn },
    xk, wk, et, wg, rhoIn, rhoOut, vH, vHxc, vLoc,
  };
}

/** a − b on the same grid (a new field). */
export function diffField(a, b) {
  const data = new Float32Array(a.data.length);
  for (let i = 0; i < data.length; i++) data[i] = a.data[i] - b.data[i];
  return { ...a, data };
}

/** √(Ω⁻¹ ∫ f² dV): root-mean-square of a field over the cell (same units as the field). */
export function rms(f) {
  let s = 0;
  for (const x of f.data) s += x * x;
  return Math.sqrt(s / f.data.length);
}

export { RY_EV };
