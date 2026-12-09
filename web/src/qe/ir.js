// Infrared spectra of molecules by finite differences: force constants from the forces, Born effective charges from the
// dipole moment (pw.x prints it with assume_isolated = 'makov-payne'), IR intensities of the normal modes.
import { harmonicModes } from './linalg.js';
import { setCard, setParam } from './input.js';

const BOHR = 0.529177210903;       // Å
const DEBYE_EBOHR = 0.393430307;   // 1 D in e·bohr
const E_DA = 4.80320471;           // 1 e = 4.8032 D/Å (dipole derivative units)
// integrated absorption A = N_A/(12 ε₀ c²)·|dμ/dQ|² (SI): 1 (D/Å)²/amu ≈ 42.26 km/mol
const SI = { NA: 6.02214076e23, eps0: 8.8541878128e-12, c: 299792458, D: 3.33564095e-30, amu: 1.66053906660e-27 };
export const KM_MOL = (SI.NA / (12 * SI.eps0 * SI.c ** 2)) * ((SI.D / 1e-10) ** 2 / SI.amu) / 1000;

/** Total dipole moment (Debye) from the Makov–Payne block of pw.x output, or null. */
export function readDipole(text) {
  const m = [...text.matchAll(/Total\s+\S+\s+\S+\s+\S+ au \(Ha\),\s+(\S+)\s+(\S+)\s+(\S+) Debye/g)].pop();
  return m ? [+m[1], +m[2], +m[3]] : null;
}

/**
 * disps: [{atom, axis, sign (±1), forces: [[Fx,Fy,Fz] per atom] (Ry/bohr), dipole: [μx,μy,μz] (Debye)}], delta (Å),
 * masses (amu per atom). Coordinates not displaced are filled from the sum rules (translational for the force constants,
 * charge neutrality for the Born charges), as long as at most one atom per axis is missing.
 * Returns {modes: [...harmonicModes, ir ((D/Å)²/amu)], H (Ry/bohr²), Z (3×3N, e)}.
 */
export function infrared({ disps, delta, masses }) {
  const n = masses.length, N = 3 * n, d = delta / BOHR;
  const H = Array.from({ length: N }, () => Array(N).fill(0));
  const Z = Array.from({ length: 3 }, () => Array(N).fill(0));
  const done = new Set();
  for (const p of disps.filter((x) => x.sign > 0)) {
    const m = disps.find((x) => x.sign < 0 && x.atom === p.atom && x.axis === p.axis);
    if (!m) continue;
    const col = 3 * p.atom + p.axis;
    const fp = p.forces.flat(), fm = m.forces.flat();
    for (let i = 0; i < N; i++) H[i][col] = -(fp[i] - fm[i]) / (2 * d);
    for (let a = 0; a < 3; a++) Z[a][col] = ((p.dipole[a] - m.dipole[a]) * DEBYE_EBOHR) / (2 * d);
    done.add(col);
  }
  for (let c = 0; c < 3; c++) {
    const missing = [...Array(n).keys()].filter((b) => !done.has(3 * b + c));
    if (missing.length !== 1 || missing.length === n) continue;
    const col = 3 * missing[0] + c;
    for (let i = 0; i < N; i++) H[i][col] = -[...Array(n).keys()].reduce((s, b) => (b === missing[0] ? s : s + H[i][3 * b + c]), 0);
    for (let a = 0; a < 3; a++) Z[a][col] = -[...Array(n).keys()].reduce((s, b) => (b === missing[0] ? s : s + Z[a][3 * b + c]), 0);
  }
  const modes = harmonicModes(H, masses).map((md) => {
    // dμ/dQ for the mass-weighted normal coordinate Q = Σ √m u·e
    const dmu = Z.map((row) => row.reduce((s, z, j) => s + (z * md.vector[j]) / Math.sqrt(masses[Math.floor(j / 3)]), 0));
    return { ...md, ir: dmu.reduce((s, x) => s + x * x, 0) * E_DA * E_DA };
  });
  return { modes, H, Z };
}

const TOL = 1e-4;   // Å
const flat = (atoms, axis) => atoms.every((a) => Math.abs(a[axis] - atoms[0][axis]) < TOL);

/**
 * Which displacements to compute for atoms [{x, y, z}] (Å): every atom but the last along every axis (the last atom
 * follows from the sum rules), fewer when the geometry allows it. A diatomic along x needs x only; a triatomic flat
 * in z needs no z (its out-of-plane coordinates are rigid motions only); a linear molecule along x gets its z
 * displacements from the y ones by a 90° rotation about the axis (`mirror`).
 * Returns {disps: [[atom, axis]], mirror}.
 */
export function irPlan(atoms) {
  const n = atoms.length;
  const alongX = flat(atoms, 'y') && flat(atoms, 'z');
  let axes = [0, 1, 2], mirror = false;
  if (alongX && n === 2) axes = [0];
  else if (alongX) { axes = [0, 1]; mirror = true; }
  else if (n === 3 && flat(atoms, 'z')) axes = [0, 1];
  const disps = [];
  for (let a = 0; a < n - 1; a++) for (const ax of axes) disps.push([a, ax]);
  return { disps, mirror };
}

/** Number of pw.x runs for a starting geometry: the relaxation and two per displacement of irPlan. */
export const irRuns = (atoms) => 1 + 2 * irPlan(atoms).disps.length;

/** The z displacements of a linear molecule along x, from the y ones: rotation by 90° about x, (x, y, z) → (x, −z, y). */
export function mirrorZ(disps) {
  const rot = ([x, y, z]) => [x, -z, y];
  return disps.filter((d) => d.axis === 1).map((d) => ({ ...d, axis: 2, forces: d.forces.map(rot), dipole: rot(d.dipole) }));
}

const positionsCard = (positions) => 'ATOMIC_POSITIONS (angstrom)\n' + positions.map((p) => `  ${p.s.padEnd(2)}  ${[p.x, p.y, p.z].map((x) => x.toFixed(8).padStart(13)).join('  ')}`).join('\n');

/** Input of an scf run at the positions [{s, x, y, z}] (Å), from the relax input: same settings, new positions. */
export function displacedInput(relaxInput, positions) {
  const pos = positionsCard(positions);
  const scf = setParam(relaxInput, 'control', 'calculation', 'scf').replace(/^\s*&ions\b[\s\S]*?^\s*\/\s*$\n?/im, '');
  return setCard(scf, 'ATOMIC_POSITIONS', pos);
}

/**
 * Inputs for a linear-response (DFPT) cross-check with native QE, starting from the relaxed geometry eq [{s, x, y, z}] (Å):
 * a relaxation at `factor` × the cutoffs (ph.x's electric-field response is far less converged than the finite-difference
 * dipoles: for H₂O with the bundled ultrasoft files the Born charges break the charge sum rule by 0.5 e at 30 Ry and by
 * 0.03 e at 45 Ry), without Makov–Payne and with an explicit Γ point (ph.x cannot use the Γ-only tricks); then ph.x
 * (dielectric response + phonons at q = 0) on that ground state, and dynmat.x for the IR intensities (asr = 'no':
 * 'zero-dim' gave a spurious asymmetric-stretch intensity for water in the validation, web/test/ir.test.js).
 */
export function dfptInputs(relaxInput, eq, factor = 1.5) {
  const num = (k) => { const m = new RegExp(`${k}\\s*=\\s*([\\d.]+)`, 'i').exec(relaxInput); return m ? parseFloat(m[1]) : null; };
  const wfc = num('ecutwfc'), rho = num('ecutrho') ?? 4 * wfc;
  let relax = setParam(setParam(setParam(relaxInput, 'control', 'calculation', 'relax'), 'system', 'ecutwfc', Math.round(factor * wfc)), 'system', 'ecutrho', Math.round(factor * rho));
  relax = relax.replace(/assume_isolated\s*=\s*'[^']*'\s*,?/i, '');
  if (!/^\s*&ions\b/im.test(relax)) relax = relax.replace(/^ATOMIC_SPECIES/m, '&ions\n/\nATOMIC_SPECIES');
  relax = setCard(setCard(relax, 'ATOMIC_POSITIONS', positionsCard(eq)), 'K_POINTS', 'K_POINTS automatic\n  1 1 1 0 0 0');
  return {
    relax,
    ph: "IR cross-check\n&inputph\n  tr2_ph = 1.0d-16, epsil = .true., trans = .true., fildyn = 'ir.dyn'\n/\n0.0 0.0 0.0\n",
    dynmat: "&input\n  fildyn = 'ir.dyn', asr = 'no'\n/\n",
    ecut: Math.round(factor * wfc),
  };
}

/** Lorentzian-broadened spectrum of the modes (FWHM in cm⁻¹) on a frequency grid. */
export function irSpectrum(modes, { fwhm = 30, from = 0, to = 4200, step = 2 } = {}) {
  const x = [], y = [];
  const g = fwhm / 2;
  for (let w = from; w <= to; w += step) {
    x.push(w);
    y.push(modes.reduce((s, md) => (md.cm > 50 ? s + (md.ir * g) / (Math.PI * ((w - md.cm) ** 2 + g * g)) : s), 0));
  }
  return { x, y };
}
