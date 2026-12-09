import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { infrared, readDipole, irSpectrum, irPlan, irRuns, mirrorZ, displacedInput, dfptInputs } from '../src/qe/ir.js';
import { newRun, feed } from '../src/qe/parse.js';

// H₂O, LDA (bundled set), 45 Ry, 22 bohr box, Makov–Payne dipoles, ±0.02 Å on every coordinate (native pw.x).
// Reference: native ph.x (epsil, trans) + dynmat.x at the same geometry, asr = 'no': 1534.6 / 3699.6 / 3814.5 cm⁻¹,
// IR 1.8037 / 0.0906 / 1.7074 (D/Å)²/amu. (The DFPT Born charges break the charge sum rule by ~0.04 e; asr = 'crystal'
// redistributes that and gives ~10 % lower intensities, 1.623 / 0.064 / 1.570; asr = 'zero-dim' doubles the asymmetric
// stretch, 3.09, which is not supported by the Born charges themselves.)
const fd = JSON.parse(readFileSync(new URL('./fixtures/ir-h2o-fd.json', import.meta.url), 'utf8'));
const REF = [[1534.60, 1.8037], [3699.59, 0.0906], [3814.49, 1.7074]];
const masses = fd.equilibrium.map(([s]) => fd.masses[s]);
const disps = fd.displacements.map((d) => ({ atom: d.atom, axis: d.axis, sign: d.sign, forces: d.forces_ry_bohr, dipole: d.dipole_debye }));

test('finite differences reproduce the DFPT frequencies and IR intensities of water', () => {
  const { modes } = infrared({ disps, delta: fd.delta_A, masses });
  const vib = modes.slice(-3);
  vib.forEach((md, k) => {
    assert.ok(Math.abs(md.cm / REF[k][0] - 1) < 0.01, `mode ${k}: ${md.cm.toFixed(1)} vs ${REF[k][0]} cm⁻¹`);
    assert.ok(Math.abs(md.ir - REF[k][1]) < 0.04 * REF[k][1] + 0.005, `mode ${k}: IR ${md.ir.toFixed(3)} vs ${REF[k][1]}`);
  });
  // the symmetric stretch is much weaker than the asymmetric one
  assert.ok(vib[1].ir < 0.1 * vib[2].ir);
});

test('the sum rules replace the last atom (in-plane displacements only, as in the lesson)', () => {
  const sub = disps.filter((d) => d.atom < 2 && d.axis < 2);
  const { modes } = infrared({ disps: sub, delta: fd.delta_A, masses });
  const vib = modes.slice(-3);
  vib.forEach((md, k) => {
    assert.ok(Math.abs(md.cm / REF[k][0] - 1) < 0.015, `mode ${k}: ${md.cm.toFixed(1)}`);
    assert.ok(Math.abs(md.ir - REF[k][1]) < 0.08 * REF[k][1] + 0.03, `mode ${k}: IR ${md.ir.toFixed(3)} vs ${REF[k][1]}`);
  });
});

test('readDipole and the broadened spectrum', () => {
  const out = '     Total   0.4500   0.5868  -0.0000 au (Ha),   1.1439   1.4915  -0.0000 Debye\n';
  assert.deepEqual(readDipole(out), [1.1439, 1.4915, -0]);
  const s = irSpectrum([{ cm: 1500, ir: 2 }], { fwhm: 20, from: 1400, to: 1600, step: 1 });
  const area = s.y.reduce((a, b) => a + b, 0);   // ≈ intensity (Lorentzian, most of it inside ±100 cm⁻¹)
  assert.ok(area > 1.8 && area < 2.0, `area ${area}`);
});

test('irPlan: displacements by geometry', () => {
  const at = (...xyz) => xyz.map(([x, y, z]) => ({ x, y, z }));
  assert.deepEqual(irPlan(at([0, 0, 0], [1.13, 0, 0])), { disps: [[0, 0]], mirror: false });                       // diatomic on x
  assert.deepEqual(irPlan(at([5, 5, 5], [6.16, 5, 5], [3.84, 5, 5])).mirror, true);                                // CO₂ on x
  assert.equal(irPlan(at([5, 5, 5], [6.16, 5, 5], [3.84, 5, 5])).disps.length, 4);
  assert.equal(irPlan(at([0, 0, 0], [0.97, 0, 0], [-0.26, 0.94, 0])).disps.length, 4);                            // planar triatomic
  assert.equal(irPlan(at([0, 0, 0], [1, 0, -0.3], [-0.5, 0.9, -0.3], [-0.5, -0.9, -0.3])).disps.length, 9);       // NH₃: all axes
  assert.equal(irRuns(at([0, 0, 0], [0.97, 0, 0], [-0.26, 0.94, 0])), 9);
});

test('mirrorZ: a linear molecule from y displacements equals the full sweep', () => {
  // toy CO₂ along x: bond springs, a bending spring and fixed charges; forces by central differences of E
  const q = [0.8, -0.4, -0.4], b = 2.2;   // bohr
  const E = (r) => {
    const d1 = r[1].map((x, i) => x - r[0][i]), d2 = r[2].map((x, i) => x - r[0][i]);
    const s = d1.map((x, i) => x + d2[i]);
    return 0.5 * 0.9 * ((Math.hypot(...d1) - b) ** 2 + (Math.hypot(...d2) - b) ** 2) + 0.5 * 0.05 * (s[0] ** 2 + s[1] ** 2 + s[2] ** 2)
      + 0.1 * (Math.hypot(...d1) - b) * (Math.hypot(...d2) - b);
  };
  const forces = (r) => r.map((_, a) => [0, 1, 2].map((c) => {
    const h = 1e-5, p = r.map((x) => [...x]), m = r.map((x) => [...x]);
    p[a][c] += h; m[a][c] -= h;
    return -(E(p) - E(m)) / (2 * h);
  }));
  const BOHR = 0.529177210903, EBOHR_D = 1 / 0.393430307;
  const eq = [[0, 0, 0], [b, 0, 0], [-b, 0, 0]], delta = 0.02, d = delta / BOHR;
  const run = (atom, axis, sign) => {
    const r = eq.map((x) => [...x]);
    r[atom][axis] += sign * d;
    return { atom, axis, sign, forces: forces(r), dipole: [0, 1, 2].map((c) => r.reduce((t, x, i) => t + q[i] * x[c], 0) * EBOHR_D) };
  };
  const masses = [12.011, 15.999, 15.999];
  const full = [];
  for (const atom of [0, 1]) for (const axis of [0, 1, 2]) for (const sign of [1, -1]) full.push(run(atom, axis, sign));
  const plan = irPlan(eq.map(([x, y, z]) => ({ x: x * BOHR, y: y * BOHR, z: z * BOHR })));
  const part = plan.disps.flatMap(([atom, axis]) => [run(atom, axis, 1), run(atom, axis, -1)]);
  const a = infrared({ disps: full, delta, masses }).modes, m = infrared({ disps: [...part, ...mirrorZ(part)], delta, masses }).modes;
  a.forEach((md, k) => {
    assert.ok(Math.abs(md.cm - m[k].cm) < 0.5, `mode ${k}: ${md.cm} vs ${m[k].cm}`);
    assert.ok(Math.abs(md.ir - m[k].ir) < 1e-6 + 1e-4 * md.ir, `IR ${k}: ${md.ir} vs ${m[k].ir}`);
  });
  // the two bends are degenerate and IR-active, the symmetric stretch is silent
  const vib = m.slice(5);
  assert.ok(Math.abs(vib[0].cm - vib[1].cm) < 0.5 && vib[0].ir > 1e-3);
  assert.ok(vib[2].ir < 1e-8 && vib[3].ir > 1e-3);
});

test('displacedInput: an scf run at new positions, without &ions', () => {
  const relax = "&control\n  calculation = 'relax'\n/\n&system\n  nat = 1\n/\n&electrons\n/\n&ions\n/\nATOMIC_SPECIES\n  H 0.0 H.UPF\nATOMIC_POSITIONS (angstrom)\n  H 0 0 0\nK_POINTS gamma\n";
  const out = displacedInput(relax, [{ s: 'H', x: 0.02, y: 0, z: 0 }]);
  assert.match(out, /calculation = 'scf'/);
  assert.doesNotMatch(out, /&ions/);
  assert.match(out, /ATOMIC_POSITIONS \(angstrom\)\n\s+H\s+0\.02000000/);
  assert.match(out, /K_POINTS gamma/);
});

test('dfptInputs: a relaxation at 1.5 × the cutoff, explicit Γ, no Makov–Payne, then ph.x and dynmat.x', () => {
  const relax = "&control\n  calculation = 'relax'\n/\n&system\n  ibrav = 1, celldm(1) = 12.0\n  ecutwfc = 30, ecutrho = 240\n  assume_isolated = 'makov-payne'\n/\n&electrons\n/\n&ions\n/\nATOMIC_SPECIES\n  H 0.0 H.UPF\nATOMIC_POSITIONS (angstrom)\n  H 0 0 0\nK_POINTS gamma\n";
  const d = dfptInputs(relax, [{ s: 'H', x: 0.1, y: 0, z: 0 }]);
  assert.match(d.relax, /calculation = 'relax'/);
  assert.match(d.relax, /ecutwfc = 45/);
  assert.match(d.relax, /ecutrho = 360/);
  assert.doesNotMatch(d.relax, /assume_isolated/);
  assert.match(d.relax, /K_POINTS automatic\n\s+1 1 1 0 0 0/);
  assert.match(d.relax, /ATOMIC_POSITIONS \(angstrom\)\n\s+H\s+0\.10000000/);
  assert.equal((d.relax.match(/&ions/g) || []).length, 1);
  assert.match(d.ph, /epsil = \.true\., trans = \.true\./);
  assert.match(d.dynmat, /asr = 'no'/);
  // builder inputs give ecutrho only when it is not 4 × ecutwfc; a relax input without &ions gets one
  const b = dfptInputs(relax.replace(', ecutrho = 240', '').replace('&ions\n/\n', ''), [{ s: 'H', x: 0, y: 0, z: 0 }]);
  assert.match(b.relax, /ecutrho = 180/);
  assert.match(b.relax, /&ions\n\/\nATOMIC_SPECIES/);
});

test('the pw.x parser keeps the last Makov–Payne dipole', () => {
  const r = newRun();
  for (const line of ['     Elect   0.4500   0.5868  -0.0000 au (Ha),   1.1439   1.4915  -0.0000 Debye',
    '     Total   0.4500   0.5868  -0.0000 au (Ha),   1.1439   1.4915  -0.0000 Debye']) feed(r, line);
  assert.deepEqual(r.dipole, [1.1439, 1.4915, -0]);
});
