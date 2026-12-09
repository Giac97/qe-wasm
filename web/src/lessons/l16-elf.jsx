// Electron localization function: where electrons pair up (bonds, lone pairs, shells) and where they behave like a
// uniform gas. pw.x scf → pp.x ELF (plot_num = 8) and density (plot_num = 0), both as cube files.
// ELF needs norm-conserving pseudopotentials: pp.x builds it from the kinetic-energy density of the smooth wavefunctions,
// which misses the ultrasoft augmentation charge (Si with the US file: ELF 0.73 at the nucleus instead of ~0). The lesson
// therefore swaps in the project's own Troullier–Martins files (tools/gen-lda-set.py), and starts the molecules from
// geometries relaxed with them (native pw.x, 70 Ry: H₂O 0.974 Å / 104.85°, NH₃ 1.022 Å / 107.5°, CH₄ 1.094 Å).
import { useMemo, useState } from 'preact/hooks';
import { pwInput, moleculeInput, cutoffs, aBohr, normConserving } from '../systems/index.js';
import { slicePlane } from './l1-scf.jsx';
import { linePath, atomsOnLine } from './l15-scfloop.jsx';
import { readCube, sample } from '../qe/cube.js';
import { alongLine, offBondMax, minimalImage, peak } from '../qe/elf.js';
import { symbolOfZ, elementOf } from '../qe/elements.js';
import { FieldSlice } from '../components/FieldSlice.jsx';
import { Plot, axis } from '../components/Plot.jsx';
import { Tiles } from './common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const BOHR = 0.529177210903;
const PER_A3 = 1 / BOHR ** 3;

const RELAXED = {
  H2O: [['O', 0.0384, 0.0276, 0], ['H', 1.0119, -0.0043, 0], ['H', -0.1803, 0.9767, 0]],
  NH3: [['N', 0.0031, 0, 0.0540], ['H', 0.9548, 0, -0.3183], ['H', -0.4740, 0.8242, -0.3179], ['H', -0.4740, -0.8242, -0.3179]],
  CH4: [['C', 0.0141, 0.0258, 0.0056], ['H', 0.6456, 0.6577, 0.6374], ['H', -0.6178, -0.6055, 0.6382], ['H', -0.6177, 0.6576, -0.6257], ['H', 0.6458, -0.6055, -0.6256]],
};

/** The system with the norm-conserving files (and, for molecules, the geometry relaxed with them). */
const ncSystem = (sys) => ({
  ...normConserving(sys),
  ...(sys.molecule ? { starts: { 'relaxed with these pseudopotentials': RELAXED[sys.id] } } : {}),
});

const PP = (plot, file) => `&inputpp
  plot_num = ${plot}
/
&plot
  iflag = 3, output_format = 6, fileout = '${file}'
/
`;
const PP_ELF = PP(8, 'elf.cube'), PP_RHO = PP(0, 'rho.cube');

const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const orth = (e1, v) => { const w = v.map((x, i) => x - dot(v, e1) * e1[i]); return unit(w); };

/** Numbers and geometry for the view, from the two cubes. */
function analyse(sys, elf) {
  if (!sys.molecule) {
    const a = aBohr(sys);
    const path = linePath(sys);
    const mid = sys.structure === 'rocksalt' ? [a / 4, 0, 0] : sys.structure === 'fcc' ? [a / 4, a / 4, 0] : [a / 8, a / 8, a / 8];
    const prof = alongLine(elf, path.from, path.to);
    let sum = 0;
    for (const x of elf.data) sum += x;
    return { kind: 'crystal', path, prof, mid: sample(elf, mid), peak: peak(prof), mean: sum / elf.data.length };
  }
  const [X, ...H] = elf.atoms.map((at) => at.pos);
  const bonds = H.map((h) => minimalImage(elf, h, X));
  const lp = offBondMax(elf, X, bonds, { minAngle: 70 });
  const L = 2.6 / BOHR;   // profiles and maps reach 2.6 Å from the central atom
  const out = (dir) => X.map((x, i) => x + L * dir[i]);
  const bondProf = alongLine(elf, X, out(unit(bonds[0])));
  const lpProf = alongLine(elf, X, out(lp.dir));
  const bondMid = sample(elf, X.map((x, i) => x + bonds[0][i] / 2));
  const angle = (Math.acos(dot(unit(bonds[0]), unit(bonds[1]))) * 180) / Math.PI;
  const angles = bonds.map((b) => (Math.acos(dot(unit(b), lp.dir)) * 180) / Math.PI);
  // planes through the central atom: the bonds (X and two H), and one through the lone pair(s)
  const e1 = unit(bonds[0]), e2 = orth(e1, bonds[1]);
  const n = unit(cross(bonds[0], bonds[1]));
  // water: the plane of the bisector and the normal, which holds both lone pairs (drawn symmetrically, away from the H);
  // ammonia: the 3-fold axis and one N–H bond
  const away = unit(bonds.reduce((v, b) => v.map((x, i) => x - b[i]), [0, 0, 0]));
  const lpPlane = H.length === 2 ? [n, away] : [orth(away, bonds[0]).map((x) => -x), away];
  const h = 1.7 / BOHR;   // maps: ±1.7 Å around the central atom (lone pairs sit ~0.6–0.9 Å out)
  const rect = ([u, v]) => ({ origin: X.map((x, i) => x - h * (u[i] + v[i])), u: u.map((x) => 2 * h * x), v: v.map((x) => 2 * h * x) });
  return {
    kind: 'molecule', X, nH: H.length, lp, angles, angle, bondProf, lpProf, bondMid,
    planes: { bonds: rect([e1, e2]), lone: rect(lpPlane) },
  };
}

function Profile({ series, atoms, rebuildKey, xLabel }) {
  const data = useMemo(() => [series[0].prof.map((p) => p.x), ...series.map((s) => s.prof.map((p) => p.v)), series[0].prof.map(() => 0.5)], [series]);
  return (
    <Plot data={data} height={240} rebuildKey={rebuildKey} name="elf-profile" options={() => ({
      scales: { x: { time: false }, y: { range: [0, 1.02] } },
      axes: [axis(xLabel), axis('ELF', { size: 44 })],
      series: [{ label: 'x' }, ...series.map((s) => ({ label: s.label, stroke: s.color, width: 2.2 })),
        { label: 'uniform electron gas', stroke: css('--faint'), width: 1, dash: [5, 4], tooltip: false }],
      hooks: { draw: [(u) => {
        const g = u.ctx;
        g.save();
        g.font = `600 ${11 * devicePixelRatio}px Inter Variable, system-ui, sans-serif`;
        g.textAlign = 'center';
        for (const a of atoms || []) {
          const X = u.valToPos(a.x, 'x', true);
          g.strokeStyle = css('--grid-strong'); g.setLineDash([3, 4]); g.lineWidth = devicePixelRatio;
          g.beginPath(); g.moveTo(X, u.bbox.top); g.lineTo(X, u.bbox.top + u.bbox.height); g.stroke();
          g.fillStyle = css('--muted'); g.fillText(a.label, X, u.bbox.top + 12 * devicePixelRatio);
        }
        g.restore();
      }] },
    })} />
  );
}

function ElfView({ data, system }) {
  const [planeKey, setPlane] = useState('lone');
  const [detail, setDetail] = useState(null);   // null: automatic (molecules: 0.75–1, crystals: 0–1)
  if (!data.elf) {
    return (
      <div class="card">
        <div class="card-head"><h3>Electron localization</h3><span class="hint">ELF and density, side by side</span></div>
        <div class="plot" style={{ minHeight: 160 }}><div class="plot-empty">Press Run: pw.x, then pp.x writes the ELF and the density</div></div>
      </div>
    );
  }
  const { elf, rho, an } = data;
  const atoms = elf.atoms.map((a) => ({ s: symbolOfZ(a.Z), pos: a.pos }));
  const X = an.kind === 'molecule' ? symbolOfZ(elf.atoms[0].Z) : null;
  const hasLp = an.kind === 'molecule' && an.lp.value > 0.5;
  const pk = hasLp ? planeKey : 'bonds';
  const plane = an.kind === 'crystal' ? slicePlane(system) : {
    plane: an.planes[pk],
    title: pk === 'bonds' ? `plane of the ${X}–H bonds` : `plane through the lone pair${an.nH === 2 ? 's' : ''} (${an.nH === 2 ? 'perpendicular to the molecule' : 'along the 3-fold axis'})`,
  };
  let rmax = 0;
  for (const v of rho.data) if (v > rmax) rmax = v;
  const tiles = an.kind === 'crystal'
    ? [{ label: 'ELF halfway between neighbours', value: an.mid.toFixed(2), accent: true,
        sub: system.structure === 'rocksalt' ? 'Mg–O midpoint' : system.metal ? 'between nearest neighbours' : 'centre of the bond' },
      { label: 'Highest ELF on the line', value: an.peak.v.toFixed(2), sub: `${an.peak.x.toFixed(2)} Å along it` },
      { label: 'Cell average', value: an.mean.toFixed(2), sub: 'uniform electron gas: 0.50' }]
    : [{ label: 'Lone-pair maximum', value: an.lp.value.toFixed(2), accent: true,
        sub: hasLp ? `${an.lp.distÅ.toFixed(2)} Å from ${X}, at ${Math.round(Math.min(...an.angles))}° or more to every ${X}–H bond` : `no lone pair: the highest value away from the bonds` },
      { label: `ELF at the ${X}–H bond midpoint`, value: an.bondMid.toFixed(2) },
      { label: `H–${X}–H angle`, value: an.angle.toFixed(1), unit: '°', sub: 'geometry relaxed with these pseudopotentials' }];
  const sliceProps = { plane: plane.plane, atoms, cell: elf.cell, width: 340 };
  const fine = detail ?? an.kind === 'molecule';
  const elfRange = fine ? [0.75, 1] : [0, 1];
  const series = an.kind === 'crystal'
    ? [{ label: 'ELF', color: css('--accent'), prof: an.prof }]
    : [{ label: `along ${X}–H`, color: css('--cyan'), prof: an.bondProf }, ...(hasLp ? [{ label: 'along the lone pair', color: css('--accent'), prof: an.lpProf }] : [])];
  const onLine = an.kind === 'crystal' ? atomsOnLine(an.path, atoms, elf.cell) : [{ x: 0, label: X }];
  return (
    <>
      <Tiles items={tiles} />
      <div class="card">
        <div class="card-head"><h3>ELF and density on a plane</h3>
          <span class="hint">
            {hasLp && <span class="view-toggle" style={{ marginLeft: 8 }}>
              <button class={pk === 'lone' ? 'on' : ''} onClick={() => setPlane('lone')}>lone pairs</button>
              <button class={pk === 'bonds' ? 'on' : ''} onClick={() => setPlane('bonds')}>bonds</button></span>}
            <span class="view-toggle" style={{ marginLeft: 6 }}>
              <button class={!fine ? 'on' : ''} onClick={() => setDetail(false)} title="Colour scale over the whole range of ELF">0–1</button>
              <button class={fine ? 'on' : ''} onClick={() => setDetail(true)} title="Colour scale from 0.75 to 1: shows the maxima">0.75–1</button></span></span></div>
        <div class="slice-pair">
          <figure><figcaption>ELF</figcaption><FieldSlice field={elf} range={elfRange} unit={fine ? 'ELF (≥ 0.75 shown)' : 'ELF'} fmt={(x) => x.toFixed(2)} {...sliceProps} /></figure>
          <figure><figcaption>valence density</figcaption><FieldSlice field={rho} range={[rmax * PER_A3 * 1e-3, rmax * PER_A3]} log scale={PER_A3} unit="e/Å³ (log)" fmt={(x) => x.toPrecision(2)} {...sliceProps} /></figure>
          <p class="card-note"><b>{plane.title[0].toUpperCase() + plane.title.slice(1)}.</b> The density only falls off away from the atoms; ELF separates the regions where electrons pair up
            (near 1: bonds, lone pairs) from those where pairs overlap (near 0) and from metal-like regions (0.5).</p>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>ELF along a line</h3>
          <span class="hint">{an.kind === 'crystal' ? an.path.title : `from ${X} outwards, 2.6 Å`} · dashed: uniform electron gas</span></div>
        <Profile series={series} atoms={onLine} rebuildKey={system.id} xLabel={an.kind === 'crystal' ? 'distance along the line (Å)' : `distance from ${X} (Å)`} />
      </div>
    </>
  );
}

export default {
  id: 'elf',
  title: 'Where electrons pair up',
  short: 'Bonds and lone pairs with the ELF',
  level: 'Chemical bonding',
  systems: ['Si', 'C', 'Al', 'MgO', 'H2O', 'NH3', 'CH4'],
  controls: (sys) => {
    const c = cutoffs(ncSystem(sys)).wfc;
    return [{ id: 'ecut', label: 'Plane-wave cutoff', min: Math.round(c * 0.6 / 5) * 5, max: Math.round(c * 1.3 / 5) * 5, step: 5, value: c, unit: 'Ry' }];
  },
  template: (v, sys) => {
    const s = ncSystem(sys);
    if (sys.molecule) return moleculeInput(s, { ecut: v.ecut, calc: 'scf' }).replace(/ecutrho = \d+/, `ecutrho = ${4 * v.ecut}`);
    return pwInput(s, { ecut: v.ecut, stress: false, forces: false });
  },
  steps: (values, sys, input) => [{ label: 'scf', input }, { label: 'ELF', program: 'pp', input: PP_ELF }, { label: 'density', program: 'pp', input: PP_RHO }],
  Guide: () => (
    <>
      <p>
        The electron density is smooth: it peaks at the atoms and falls off between them, and it hardly shows where the
        <b> electron pairs</b> of a chemist's picture are. The <b>electron localization function</b> (ELF, Becke and Edgecombe)
        asks a different question: how much does the kinetic energy of the electrons at a point exceed that of a single pair?
      </p>
      <div class="eq">ELF = 1 / (1 + (D/D<sub>h</sub>)²),&nbsp;&nbsp;D = τ − |∇ρ|²/8ρ,&nbsp;&nbsp;D<sub>h</sub> = (3/10)(3π²)<sup>2/3</sup> ρ<sup>5/3</sup></div>
      <p>
        τ is the kinetic-energy density of the Kohn–Sham orbitals. Where one pair of electrons is alone, as in a bond or a lone
        pair, D is small and ELF approaches <b>1</b>. In a <b>uniform electron gas</b> D = D<sub>h</sub> and ELF = <b>0.5</b>.
        Between pairs, where the Pauli principle keeps electrons apart, ELF drops towards 0.
      </p>
      <p>
        Compare covalent Si and diamond, metallic Al, ionic MgO, and the molecules H₂O, NH₃ and CH₄ with two, one and no lone pairs.
      </p>
      <p>
        Two caveats. A pseudopotential has no core electrons, so near the nuclei ELF says nothing about the real atom.
        And the ELF of pp.x needs <b>norm-conserving</b> pseudopotentials: with ultrasoft ones the kinetic-energy density misses
        the augmentation charge (silicon would show ELF 0.73 at the nucleus). This lesson therefore uses norm-conserving files
        made for it, which need higher cutoffs.
      </p>
    </>
  ),
  questions: [
    'Si and diamond: ELF ≈ 0.95 in the middle of the bond. What does a value so close to 1 say about the electrons there?',
    'Al: the cell average is almost exactly 0.5. Why is that the value of a uniform electron gas, and what does it say about metallic bonding?',
    'MgO: where is ELF high, and where is it close to zero? Is there anything you would call a Mg–O bond?',
    'H₂O, NH₃, CH₄: switch the map to the lone-pair plane. How many maxima off the bonds do you find? Compare with VSEPR.',
    'Look at the density map next to the ELF map. Could you have found the lone pairs of water from the density alone?',
    'Why is ELF close to 0 at the nuclei here, while all-electron calculations show rings of high ELF (shells) around each nucleus?',
  ],
  async execute(ctx) {
    const [run, e, r] = await ctx.run([
      { label: 'scf', input: ctx.input },
      { label: 'ELF', program: 'pp', input: ctx.stepInput('ELF', PP_ELF) },
      { label: 'density', program: 'pp', input: ctx.stepInput('density', PP_RHO) },
    ]);
    const elfText = e.outputs?.['elf.cube'], rhoText = r.outputs?.['rho.cube'];
    if (!elfText || !rhoText) throw new Error('pp.x wrote no cube file: check the ELF and density steps in the Input tab');
    const elf = readCube(elfText), rho = readCube(rhoText);
    // isosurface: 0.8 shows the bond network of a crystal; molecules need a higher value to separate bonds and lone pairs
    ctx.set({ run, elf, rho, an: analyse(ctx.system, elf), density: elf, isoStart: ctx.system.molecule ? 0.9 : 0.8, isoLabel: 'ELF' });
  },
  compare: [
    { label: 'ELF between neighbours', get: (d) => (d.an?.kind === 'crystal' ? d.an.mid.toFixed(2) : null) },
    { label: 'Lone-pair maximum', get: (d) => (d.an?.kind === 'molecule' ? d.an.lp.value.toFixed(2) : null) },
    { label: 'Cell average', get: (d) => (d.an?.kind === 'crystal' ? d.an.mean.toFixed(2) : null) },
  ],
  View: ElfView,
};
