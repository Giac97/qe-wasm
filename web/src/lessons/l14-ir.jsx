import { useState } from 'preact/hooks';
import { Plot, axis, palette } from '../components/Plot.jsx';
import { dfptInputs, infrared, irPlan, irRuns, irSpectrum, mirrorZ, KM_MOL } from '../qe/ir.js';
import IR_PY from '../qe/ir.py?raw';
import { moleculeDeck } from './decks.js';
import { isLinear, modeFrames } from './l10-vibrations.jsx';
import { Tiles, fmt, Ref } from './common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export const IR_DELTA = 0.02;   // Å; validated against DFPT (web/test/ir.test.js)
const START = {
  H2O: [['O', 0, 0, 0], ['H', 0.97, 0, 0], ['H', -0.26, 0.94, 0]],
  CO: [['C', 0, 0, 0], ['O', 1.13, 0, 0]],
  CO2: [['C', 0, 0, 0], ['O', 1.16, 0, 0], ['O', -1.16, 0, 0]],
};
const deckOptions = (box) => ({ ecut: 30, conv: '1.0d-10', box, isolated: 'makov-payne' });

/**
 * Relax the molecule (relaxInput must use assume_isolated = 'makov-payne', which prints the dipole moment), then run
 * ±δ displacements and compute the normal modes and their IR intensities. input(positions) builds a displaced run.
 * Returns {eq, modes, dipole (Debye), runs}.
 */
export async function runInfrared(ctx, relaxInput, input, start) {
  let total = irRuns(start), step = 0;
  ctx.progress(step++, total, 'relax to equilibrium');
  const [relax] = await ctx.run([{ label: 'relax', input: relaxInput }]);
  if (!relax.dipole) throw new Error("pw.x printed no dipole moment: the IR spectrum needs assume_isolated = 'makov-payne'");
  const last = relax.trajectory[relax.trajectory.length - 1];
  if (last && last.units !== 'angstrom') throw new Error('the IR spectrum needs ATOMIC_POSITIONS (angstrom)');
  const eq = last ? last.atoms.map((a) => ({ ...a })) : start.map((a) => ({ ...a }));
  const { disps: plan, mirror } = irPlan(eq);
  total = 1 + 2 * plan.length;
  const disps = [];
  for (const [atom, axis] of plan) {
    const c = 'xyz'[axis];
    for (const sign of [+1, -1]) {
      const pos = eq.map((p, i) => (i === atom ? { ...p, [c]: p[c] + sign * IR_DELTA } : p));
      ctx.progress(step++, total, `atom ${atom + 1} ${c} ${sign > 0 ? '+' : '−'}${IR_DELTA} Å`);
      const [r] = await ctx.run([{ label: `${eq[atom].s}${atom + 1} ${c}${sign > 0 ? '+' : '−'}`, input: input(pos) }]);
      if (!r.atomForces || !r.dipole) throw new Error('pw.x printed no forces or no dipole moment');
      disps.push({ atom, axis, sign, forces: r.atomForces, dipole: r.dipole });
    }
  }
  const masses = eq.map((p) => relax.masses[p.s]);
  const { modes } = infrared({ disps: mirror ? [...disps, ...mirrorZ(disps)] : disps, delta: IR_DELTA, masses });
  return { eq, modes, dipole: relax.dipole, runs: total };
}

/**
 * Extra files of an IR run's ⇩ .zip: the app's modes, ir.py (the same analysis for native outputs) and a linear-response
 * cross-check (pw.x scf → ph.x → dynmat.x) at the relaxed geometry, run by run.sh after the displaced runs (DFPT=0 skips it).
 */
export function irExtras(data, relaxInput) {
  if (!data.modes || !data.eq) return null;
  const d = dfptInputs(relaxInput, data.eq);
  const rows = bands(data).map((b, k) => [k + 1, b.cm.toFixed(2), b.km.toFixed(4), b.ir.toFixed(6), b.active ? 'active' : 'inactive'].join(','));
  return {
    files: [
      { name: 'results/modes.csv', data: 'mode,wavenumber_cm-1,intensity_km/mol,intensity_(D/A)^2/amu,infrared\n' + rows.join('\n') + '\n' },
      { name: 'results/equilibrium.xyz', data: `${data.eq.length}\nrelaxed geometry (Angstrom), dipole ${data.dipole.map((x) => x.toFixed(4)).join(' ')} Debye\n`
        + data.eq.map((p) => `${p.s.padEnd(2)} ${[p.x, p.y, p.z].map((x) => x.toFixed(6).padStart(12)).join(' ')}`).join('\n') + '\n' },
      { name: 'ir.py', data: IR_PY, mode: 0o755 },
      { name: 'inputs/dfpt/1_relax.in', data: d.relax },
      { name: 'inputs/dfpt/2_ph.in', data: d.ph },
      { name: 'inputs/dfpt/3_dynmat.in', data: d.dynmat },
    ],
    run: [
      'if [ "${DFPT:-1}" != 0 ]; then',
      `  echo "DFPT cross-check: relax at ${d.ecut} Ry, ph.x (epsil + phonons at q = 0), dynmat.x"`,
      '  mkdir -p dfpt/tmp',
      '  (cd dfpt && export ESPRESSO_TMPDIR="$PWD/tmp" && "${BIN}pw.x" < ../../inputs/dfpt/1_relax.in > relax.out \\',
      '    && "${BIN}ph.x" < ../../inputs/dfpt/2_ph.in > ph.out && "${BIN}dynmat.x" < ../../inputs/dfpt/3_dynmat.in > dynmat.stdout)',
      'fi',
      'cd ..',
      'if python3 -c "import numpy" 2>/dev/null; then python3 ir.py native; else echo "analysis: python3 ir.py native (needs numpy)"; fi',
    ],
    readme: [
      'Infrared spectrum: the inputs are the relaxation and the ±δ displaced runs; the analysis (force constants, Born',
      'charges from the Makov–Payne dipoles, intensities) is not a QE program, it ran in the app:',
      '  results/      the app\'s modes (frequencies, IR intensities) and the relaxed geometry',
      '  ir.py         the same analysis in Python (numpy) for any set of outputs: python3 ir.py native | outputs',
      `  inputs/dfpt/  a linear-response cross-check for native QE: pw.x relaxation at ${d.ecut} Ry (1.5 × the cutoff: ph.x's`,
      '                electric-field response needs more than the finite-difference dipoles), ph.x (dielectric response +',
      '                phonons at q = 0), dynmat.x (IR intensities). run.sh runs it after the displaced runs (skip with',
      '                DFPT=0 sh run.sh); ir.py lists both, with the Born-charge sum rule as a convergence check.',
      '                Expect frequencies within a few % and intensities within 5-25 %: the difference is mostly the cutoff,',
      '                which converges intensities more slowly than frequencies (CO2 asymmetric stretch, finite differences:',
      '                12.6 (D/A)^2/amu at 30 Ry, 14.3 at 45 Ry; DFPT 15.1 at 45 Ry). Native only: no ph.x in the browser.',
    ],
  };
}

export default {
  id: 'ir',
  title: 'Infrared spectra',
  short: 'Which vibrations absorb light',
  level: 'Dynamics',
  systems: ['H2O', 'CO2', 'CO'],
  controls: [
    { id: 'box', label: 'Box size', min: 12, max: 20, step: 2, value: 12, unit: 'bohr' },
  ],
  // the default force threshold (1e-3 Ry/bohr) is enough: the residual force cancels in the central differences, and a
  // tighter one makes BFGS wander in the egg-box noise of the grid
  template: (v, sys) => moleculeDeck(sys, START[sys.id], { ...deckOptions(v.box), calc: 'relax' }),
  Guide: () => (
    <>
      <p>
        Infrared light couples to the <b>dipole moment</b> μ of a molecule. A vibration absorbs only if it makes the dipole
        oscillate, and the strength of the absorption is the square of that change along the normal mode Q:
      </p>
      <div class="eq">Z<sub>α,j</sub> = ∂μ<sub>α</sub> / ∂u<sub>j</sub> ≈ [μ<sub>α</sub>(+δ<sub>j</sub>) − μ<sub>α</sub>(−δ<sub>j</sub>)] / 2δ <br />
        I<sub>ν</sub> ∝ |∂μ/∂Q<sub>ν</sub>|² = | Σ<sub>j</sub> Z<sub>j</sub> e<sub>ν,j</sub> / √m<sub>j</sub> |²</div>
      <p>
        Z are the <b>Born effective charges</b>: how much dipole appears when one atom moves. The same displaced runs as in the
        vibrations lesson give the force constants (frequencies) and, with <code>assume_isolated = 'makov-payne'</code>, pw.x also
        prints the dipole moment of the box — so one finite-difference sweep gives the whole spectrum.
      </p>
      <p>
        The molecule is relaxed first, then each atom but one is displaced by ±{IR_DELTA} Å (the last follows from the sum rules:
        a rigid shift gives no force and no new dipole). Symmetry saves more: water and CO₂ need 8 displaced runs, CO only 2.
        The box is periodic, so neighbouring images interact through their dipoles — the box size slider shows how much.
      </p>
      <p>Click a mode in the table to animate it.</p>
    </>
  ),
  questions: [
    'CO₂ has four vibrations but only two peaks. Animate the symmetric stretch: why does it leave the dipole unchanged?',
    'Why is the CO₂ bend counted twice? Which two motions are they, and why do they have the same frequency?',
    'Which band of water is weakest? Compare how the dipole changes in the animations of the three modes.',
    'Change the box from 12 to 20 bohr: the frequencies barely move but the intensities do. Why are dipoles more sensitive to the periodic images than forces?',
    'CO absorbs in the infrared, N₂ and O₂ do not. Why? What does this mean for which gases of the atmosphere are greenhouse gases?',
  ],
  async execute(ctx) {
    const sys = ctx.system;
    const start = START[sys.id].map(([s, x, y, z]) => ({ s, x, y, z }));
    const box = ctx.values.box;
    ctx.set({ ...(await runInfrared(ctx, ctx.input, (pos) => moleculeDeck(sys, pos, deckOptions(box)), start)), box });
  },
  compare: [
    { label: 'Box (bohr)', get: (d) => (d.modes ? String(d.box) : null) },
    { label: 'IR bands (cm⁻¹)', get: (d) => (d.modes ? bands(d).filter((b) => b.active).map((b) => fmt(b.cm, 0)).join(', ') : null) },
    { label: 'Intensities (km/mol)', get: (d) => (d.modes ? bands(d).filter((b) => b.active).map((b) => fmt(b.km, 0)).join(', ') : null) },
  ],
  downloadExtras: (data, v, sys, input) => irExtras(data, input),
  View: IRView,
};

/** Vibrations (rigid motions left out) with intensity in km/mol and IR activity (above 2 % of the strongest: the
 *  finite differences leave ~1 % of noise on symmetry-forbidden bands, e.g. 4.8 of 533 km/mol for the CO₂ stretch). */
export function bands(data) {
  const rigid = isLinear(data.eq) ? 5 : 6;
  const vib = data.modes.map((md, i) => ({ ...md, i, km: md.ir * KM_MOL })).slice(rigid);
  const max = Math.max(...vib.map((b) => b.km), 1e-9);
  return vib.map((b) => ({ ...b, rel: b.km / max, active: b.km > 0.02 * max }));
}

export function IRView({ data, system, update }) {
  const [fwhm, setFwhm] = useState(20);
  if (!data.modes) return <div class="card"><div class="card-head"><h3>Infrared spectrum</h3></div><div class="plot" style={{ minHeight: 120 }}><div class="plot-empty">Run to compute the vibrations and their infrared intensities</div></div></div>;
  const vib = bands(data);
  const ref = system?.ref?.modes || system?.ref?.stretch;
  const exp = ref ? [].concat(ref.value) : [];
  const top = vib.reduce((a, b) => (b.km > a.km ? b : a));
  const to = Math.max(4000, Math.ceil((vib[vib.length - 1].cm + 400) / 500) * 500);
  const spec = irSpectrum(vib, { fwhm, from: 0, to, step: 2 });
  const table = [spec.x, spec.y.map((y) => y * KM_MOL)];
  const color = palette()[0];
  const animate = (md) => update({ frames: modeFrames(data.eq, md, null, 0.18), selected: md.i });
  const mu = Math.hypot(...data.dipole);
  return (
    <>
      <Tiles items={[
        { label: 'Strongest band', value: fmt(top.cm, 0), unit: ' cm⁻¹', accent: true, sub: `${fmt(top.km, 0)} km/mol` },
        { label: 'IR-active vibrations', value: `${vib.filter((b) => b.active).length} of ${vib.length}`, sub: ref ? <Ref r={ref} /> : 'no verified experimental value in the app' },
        { label: 'Dipole moment', value: fmt(mu, 2), unit: ' D', sub: 'at equilibrium (computed)' },
      ]} />
      <div class="card">
        <div class="card-head"><h3>Infrared spectrum</h3>
          <span class="hint">▲ computed (△ IR-inactive) · dashed: experiment</span>
        </div>
        <Plot data={table} rebuildKey={`ir-${system?.id}-${to}`} options={() => ({
          scales: { x: { time: false, range: [0, to] }, y: { range: (u, lo, hi) => [0, hi * 1.08] } },
          axes: [axis('wavenumber (cm⁻¹)'), axis('absorption (km mol⁻¹ per cm⁻¹)', { size: 56 })],
          series: [{}, { label: 'computed', stroke: color, fill: color + '22', width: 2, points: { show: false } }],
          legend: { show: false },
          hooks: {
            drawClear: [(u) => {
              const g = u.ctx;
              g.save();
              g.strokeStyle = css('--muted'); g.fillStyle = css('--muted');
              g.setLineDash([6, 4]);
              g.font = `${10 * devicePixelRatio}px var(--mono)`;
              exp.forEach((w, i) => {
                const x = u.valToPos(w, 'x', true);
                g.beginPath(); g.moveTo(x, u.bbox.top); g.lineTo(x, u.bbox.top + u.bbox.height); g.stroke();
                // labels of close lines (water's two stretches) on alternate rows
                const close = i > 0 && w - exp[i - 1] < 300 && i % 2;
                g.fillText(String(w), x + 3 * devicePixelRatio, u.bbox.top + (close ? 24 : 12) * devicePixelRatio);
              });
              g.restore();
            }],
            draw: [(u) => {
              // a small triangle under the axis for every computed vibration, also the silent ones
              const g = u.ctx, y0 = u.bbox.top + u.bbox.height, r = 5 * devicePixelRatio;
              g.save();
              g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 1.5 * devicePixelRatio;
              for (const b of vib) {
                const x = u.valToPos(b.cm, 'x', true);
                g.beginPath(); g.moveTo(x, y0 - 1.6 * r); g.lineTo(x - r, y0); g.lineTo(x + r, y0); g.closePath();
                if (b.active) g.fill(); else g.stroke();
              }
              g.restore();
            }],
          },
        })} />
        <label class="hint ir-width">line width {fwhm} cm⁻¹ <input type="range" min="4" max="80" step="2" value={fwhm} onInput={(e) => setFwhm(+e.currentTarget.value)} /></label>
      </div>
      <div class="card">
        <div class="card-head"><h3>Vibrations</h3><span class="hint">click a mode to animate it · {isLinear(data.eq) ? 5 : 6} rigid motions not shown</span></div>
        <div class="table-wrap"><table class="compare modes">
          <thead><tr><th>#</th><th>Frequency (cm⁻¹)</th><th>Intensity (km/mol)</th><th>Relative</th><th>Infrared</th></tr></thead>
          <tbody>
            {vib.map((b, k) => (
              <tr class={b.i === data.selected ? 'current' : ''} onClick={() => animate(b)} style={{ cursor: 'pointer' }}>
                <td>{k + 1}</td><td>{b.cm < 0 ? `${fmt(-b.cm, 0)}i` : fmt(b.cm, 0)}</td><td>{fmt(b.km, 1)}</td><td>{fmt(100 * b.rel, 0)}%</td>
                <td>{b.active ? 'active' : 'inactive — dipole unchanged'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}
