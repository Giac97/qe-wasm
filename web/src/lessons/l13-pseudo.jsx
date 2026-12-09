import uPlot from 'uplot';
import { useState } from 'preact/hooks';
import { Plot, axis, palette, logValues } from '../components/Plot.jsx';
import { setParam, setSpeciesFile } from '../qe/input.js';
import { elementOf } from '../qe/elements.js';
import { readPsWfc, readLogder, poles, readTest, readLevels } from '../qe/ld1.js';
import { pwInput } from '../systems/index.js';
import { userPseudos } from '../engine/engine.js';
import { Tiles, fmt } from './common.jsx';
import { convergedAt } from './l2-cutoff.jsx';
import { PseudoViews } from '../components/PseudoViews.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/**
 * Atoms and their recipes: valence states (label, n for ld1's pseudo-wavefunction numbering, l, occupation), default
 * matching radii, the slider range, transferability test configurations, and the crystal cutoff grid (Ry).
 * Defaults and trends checked with native ld1.x + pw.x (1 mRy/atom: Si 2.0/2.2 bohr → 30 Ry, 1.5/1.6 → 50, 2.6/2.8 → 20).
 */
const ATOMS = {
  Si: { zed: 14, config: '[Ne] 3s2 3p2', states: [['3S', 1, 0, 2], ['3P', 2, 1, 2]], rc: [2.0, 2.2], range: [1.3, 3.2], rmax: 6,
    tests: ['3s2 3p2', '3s1 3p3', '3s2 3p1', '3s2 3p0'], grid: [10, 15, 20, 25, 30, 40, 50, 60] },
  C: { zed: 6, config: '[He] 2s2 2p2', states: [['2S', 1, 0, 2], ['2P', 2, 1, 2]], rc: [1.3, 1.4], range: [0.9, 2.3], rmax: 4,
    tests: ['2s2 2p2', '2s1 2p3', '2s2 2p1', '2s2 2p0'], grid: [20, 30, 40, 50, 60, 80, 100] },
  Al: { zed: 13, config: '[Ne] 3s2 3p1', states: [['3S', 1, 0, 2], ['3P', 2, 1, 1]], rc: [2.2, 2.4], range: [1.5, 3.2], rmax: 6,
    tests: ['3s2 3p1', '3s1 3p2', '3s2 3p0', '3s1 3p1'], grid: [10, 15, 20, 25, 30, 40, 50, 60] },
};
// local-channel choice (select index) → ld1's lloc
const LOCAL = [{ name: 'p', lloc: 1 }, { name: 's', lloc: 0 }];
const upfName = (sys) => `${sys.id}.lab.UPF`;

function generation(v, sys) {
  const at = ATOMS[sys.id];
  const cards = at.states.map(([l, n, ll, occ], i) => {
    const rc = (i === 0 ? v.rcs : v.rcp).toFixed(2);
    return `${l}  ${n}  ${ll}  ${occ.toFixed(2)}  0.00  ${rc}  ${rc}  0.0`;
  });
  return ` &input
   title = '${sys.id}', zed = ${at.zed.toFixed(1)}, rel = 1, config = '${at.config}', iswitch = 3, dft = 'PZ', prefix = 'ae',
   rlderiv = ${(at.rmax / 2).toFixed(1)}, eminld = -2.0, emaxld = 1.0, deld = 0.01, nld = 3,
 /
 &inputp
   pseudotype = 1, tm = .true., lloc = ${LOCAL[v.local].lloc}, file_pseudopw = '${upfName(sys)}', author = 'Plane-Wave Lab student',
 /
${cards.length}
${cards.join('\n')}
 &test
   nconf = 1, ecutmin = 10, ecutmax = 60, decut = 10,
 /
${cards.length}
${cards.join('\n')}
`;
}

/** The three inputs: generate (ld1.x), test (ld1.x), the crystal with the new file (pw.x, repeated at every cutoff). */
function plan(v, sys, input) {
  const at = ATOMS[sys.id];
  const test = ` &input
   title = '${sys.id}', zed = ${at.zed.toFixed(1)}, rel = 1, config = '${at.config}', iswitch = 2, dft = 'PZ', prefix = 'ts',
 /
 &test
   file_pseudo = '${upfName(sys)}', nconf = ${at.tests.length},
   ${at.tests.map((c, i) => `configts(${i + 1}) = '${c}'`).join(', ')},
 /
`;
  const crystal = setSpeciesFile(pwInput(sys, { ecut: at.grid[0], k: 4, stress: false, forces: false }), elementOf(sys.id), upfName(sys), elementOf);
  return [{ label: 'generate', program: 'ld1', input }, { label: 'test', program: 'ld1', input: test },
    { label: 'crystal (cutoff scan)', input: crystal }];
}

export default {
  id: 'pseudo',
  title: 'Build a pseudopotential',
  short: 'ld1.x: from the atom to plane waves',
  level: 'Under the hood',
  systems: ['Si', 'C', 'Al'],
  controls: (sys) => {
    const at = ATOMS[sys.id];
    return [
      { id: 'rcs', label: `Matching radius r_c (${at.states[0][0].toLowerCase()})`, min: at.range[0], max: at.range[1], step: 0.05, value: at.rc[0], unit: 'bohr' },
      { id: 'rcp', label: `Matching radius r_c (${at.states[1][0].toLowerCase()})`, min: at.range[0], max: at.range[1], step: 0.05, value: at.rc[1], unit: 'bohr' },
      { type: 'select', id: 'local', label: 'Local channel', options: ['p (s has a projector)', 's (p has a projector)'], value: 0 },
    ];
  },
  template: (v, sys) => generation(v, sys),
  structureInput: (v, sys) => pwInput(sys, { ecut: ATOMS[sys.id].grid[0], k: 4 }),
  Guide: ({ system }) => (
    <>
      <p>
        Every other lesson uses pseudopotentials made by someone else. Here you make one. <code>ld1.x</code> first solves the
        <b> all-electron</b> atom ({ATOMS[system.id].config}): core and valence orbitals in the full Coulomb potential of the nucleus.
        The valence orbitals oscillate near the nucleus (they must be orthogonal to the core states), and those wiggles are what
        needs so many plane waves.
      </p>
      <p>
        <b>Pseudisation:</b> inside a matching radius r<sub>c</sub>, each valence orbital is replaced by a smooth, node-free
        function (Troullier–Martins). Outside r<sub>c</sub> it is identical to the true one, and it holds the same charge
        (<b>norm conservation</b>). Inverting the radial Schrödinger equation for these functions gives one potential per
        angular momentum; one of them is used as the <i>local</i> part, the others enter as projectors.
      </p>
      <div class="eq">ψ<sub>PS</sub>(r) = ψ<sub>AE</sub>(r) for r ≥ r<sub>c</sub> &nbsp;&nbsp; ∫<sub>0</sub><sup>r<sub>c</sub></sup> |ψ<sub>PS</sub>|² r² dr = ∫<sub>0</sub><sup>r<sub>c</sub></sup> |ψ<sub>AE</sub>|² r² dr</div>
      <p>
        <b>Run</b> generates the file, tests it on the free atom, then uses it at once for the {system.name.toLowerCase()} crystal at
        increasing cutoffs. The trade-off to explore: a <b>larger r<sub>c</sub></b> gives a smoother potential (fewer plane waves),
        but the pseudo-atom is a worse copy of the real one when its electrons are rearranged (<b>transferability</b>).
      </p>
      <p>
        Two checks come with every pseudopotential. The <b>logarithmic derivatives</b> ψ′/ψ at a radius outside r<sub>c</sub>{' '}
        should follow the all-electron ones over the energies of interest; an extra pole in the pseudo curve is a
        <b> ghost state</b>, a spurious bound state that ruins any solid. The <b>transferability test</b> compares excitation energies
        of the atom (moving electrons from s to p, or removing them) between the all-electron and the pseudo atom.
      </p>
      <p>
        Below the results, the <b>plane-wave content</b> of each orbital shows directly why r<sub>c</sub> sets the cutoff: the share of
        the orbital that plane waves above an energy E would have to carry, for the true and the pseudo orbital. The potentials,
        projectors, charges and atomic levels show what was replaced and what was kept.
      </p>
    </>
  ),
  questions: [
    'Increase r_c in steps of 0.2 bohr and pin each result. How does the cutoff needed for 1 mRy/atom change, and what happens to the transferability error?',
    'Why must the pseudo-wavefunction be node-free inside r_c? What would a node imply for the pseudo-potential obtained by inversion?',
    'Carbon needs much higher cutoffs than silicon at similar r_c relative to its size. Look at the all-electron 2p orbital: where is its maximum, and why does it have no node?',
    'Make r_c very small. The transferability gets better, but what does it cost? Is there a lower limit (look at the core orbitals)?',
    'Switch the local channel from p to s. Does a ghost appear? Which test configuration gets worse, and why?',
    'The tests only change the atom. What, in a crystal, is not tested this way (think of bond lengths, pressure)?',
    'In the plane-wave plot, why does the all-electron 2s of carbon need far more plane waves than the 2p, while the pseudo-orbitals need similar amounts?',
  ],
  steps: (values, sys, input) => plan(values, sys, input),
  async execute(ctx) {
    const sys = ctx.system, at = ATOMS[sys.id];
    const [gen, test, crystal] = plan(ctx.values, sys, ctx.input).map((st, k) => (k ? { ...st, input: ctx.stepInput(st.label, st.input) } : st));
    const scan = at.grid.map((ec) => ({ label: `crystal ${ec} Ry`, input: setParam(crystal.input, 'system', 'ecutwfc', ec) }));
    ctx.progress(0, 2 + scan.length, 'ld1.x: generate and test, then pw.x at every cutoff');
    const runs = await ctx.run([gen, test, ...scan]);
    const out = runs[0].outputs || {}, log = (runs[0].stdout || []).join('\n');
    const nat = sys.atoms.length;
    ctx.set({
      levels: readLevels(log),
      rcut: { [at.states[0][0]]: +(log.match(/Wfc\s+\dS\s+rcut=\s*(\S+)/)?.[1] ?? ctx.values.rcs), local: +(log.match(/rcloc =\s*(\S+)/)?.[1] ?? NaN) },
      wfc: out['aeps.wfc'] ? readPsWfc(out['aeps.wfc']) : null,
      aewfc: out['ae.wfc'] || null,
      logAE: out['ae.dlog'] ? readLogder(out['ae.dlog']) : null,
      logPS: out['aeps.dlog'] ? readLogder(out['aeps.dlog']) : null,
      tests: runs[1].outputs?.['ts.test'] ? readTest(runs[1].outputs['ts.test']) : [],
      pts: runs.slice(2).map((r, i) => ({ ecut: at.grid[i], e: r.energy / nat })),
      upf: out[upfName(sys)] || null,
      rc: [ctx.values.rcs, ctx.values.rcp], local: LOCAL[ctx.values.local].name,
    });
  },
  pin: (data, values) => `r_c ${values.rcs.toFixed(2)}/${values.rcp.toFixed(2)} · ${LOCAL[values.local].name} local`,
  compare: [
    { label: 'r_c (bohr)', get: (d) => (d.rc ? d.rc.map((x) => x.toFixed(2)).join(' / ') : null) },
    { label: '1 mRy/atom at', get: (d) => (d.pts ? `${convergedAt(d.pts, 'e', 1, 1000) ?? '>' + d.pts[d.pts.length - 1].ecut} Ry` : null) },
    { label: 'Worst test error', get: (d) => (d.tests?.length ? `${fmt(worstTest(d.tests), 2)} mRy` : null) },
    { label: 'Ghost', get: (d) => (d.logAE ? ghosts(d).join(', ') || 'none' : null) },
  ],
  View: PseudoView,
};

/** Largest |ΔE_AE − ΔE_PS| over the test configurations (mRy). */
const worstTest = (tests) => Math.max(...tests.filter((t) => t.dEae != null).map((t) => Math.abs(t.dEae - t.dEps) * 1000));
/** Channels whose pseudo log-derivative has more poles than the all-electron one in the energy window. */
const ghosts = ({ logAE, logPS }) => logAE.l.map((ys, l) => (poles(logPS.l[l]) > poles(ys) ? `l = ${l}` : null)).filter(Boolean);

function PseudoView({ data, system, pins = [] }) {
  const at = ATOMS[system.id];
  const [c1, c2, c3] = palette();
  const ok = data.wfc && data.logAE;
  const conv = data.pts?.length ? convergedAt(data.pts, 'e', 1, 1000) : null;
  const g = data.logAE ? ghosts(data) : [];
  const download = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data.upf], { type: 'text/plain' })), download: upfName(system) });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const [added, setAdded] = useState(false);

  // wavefunctions: AE solid, PS dashed, up to rmax
  let wTable = [[]], wSeries = [];
  if (data.wfc) {
    const idx = data.wfc.r.map((r, i) => (r <= at.rmax ? i : -1)).filter((i) => i >= 0);
    const labels = Object.keys(data.wfc.ps);
    wTable = [idx.map((i) => data.wfc.r[i]), ...labels.flatMap((k) => [idx.map((i) => data.wfc.ae[k][i]), idx.map((i) => data.wfc.ps[k][i])])];
    wSeries = [{ label: 'r' }, ...labels.flatMap((k, j) => [
      { label: `AE ${k}`, stroke: [c1, c2][j], width: 2, points: { show: false } },
      { label: `PS ${k}`, stroke: [c1, c2][j], width: 2, dash: [6, 4], points: { show: false } },
    ])];
  }
  // logarithmic derivatives, cut at the poles
  let lTable = [[]], lSeries = [];
  if (data.logAE) {
    const clip = (ys) => ys.map((y) => (Math.abs(y) > 6 ? null : y));
    lTable = [data.logAE.e, ...data.logAE.l.flatMap((ys, l) => [clip(ys), clip(data.logPS.l[l])])];
    lSeries = [{ label: 'E' }, ...data.logAE.l.flatMap((_, l) => [
      { label: `AE l=${l}`, stroke: [c1, c2, c3][l], width: 2, points: { show: false } },
      { label: `PS l=${l}`, stroke: [c1, c2, c3][l], width: 2, dash: [6, 4], points: { show: false } },
    ])];
  }
  // cutoff convergence of the crystal, with pinned recipes
  const errs = (pts) => { const ref = pts[pts.length - 1].e; return pts.map((p) => Math.max(Math.abs(p.e - ref) * 1000, 1e-3)); };
  const pinned = pins.filter((p) => p.data.pts?.length > 1);
  const cTable = data.pts?.length ? uPlot.join([[data.pts.map((p) => p.ecut), errs(data.pts), data.pts.map(() => 1)], ...pinned.map((p) => [p.data.pts.map((q) => q.ecut), errs(p.data.pts)])]) : [[]];
  const rcLines = (u) => {
    const gg = u.ctx;
    gg.save();
    gg.setLineDash([4, 4]);
    gg.strokeStyle = css('--muted');
    for (const rc of data.rc || []) {
      const x = u.valToPos(rc, 'x', true);
      gg.beginPath(); gg.moveTo(x, u.bbox.top); gg.lineTo(x, u.bbox.top + u.bbox.height); gg.stroke();
    }
    gg.restore();
  };

  return (
    <>
      <Tiles items={[
        { label: 'Cutoff for 1 mRy/atom', value: conv ?? (data.pts?.length ? `> ${data.pts[data.pts.length - 1].ecut}` : '—'), unit: ' Ry', accent: true, sub: `${system.name.toLowerCase()} crystal, total energy` },
        { label: 'Transferability', value: data.tests?.length ? fmt(worstTest(data.tests), 2) : '—', unit: ' mRy', accent: true, sub: 'worst excitation-energy error, PS vs AE atom' },
        { label: 'Ghost states', value: data.logAE ? (g.length ? g.join(', ') : 'none') : '—', unit: '', sub: 'extra poles in the pseudo log-derivatives' },
        data.levels?.length > 0 && { label: 'Valence levels (AE)', value: data.levels.slice(-2).map((l) => `${l.label} ${fmt(l.e, 3)}`).join(' · '), unit: '', sub: `Ry; ${data.levels.length - 2} core states removed`, wide: true },
      ]} />
      <div class="card">
        <div class="card-head"><h3>Radial wavefunctions r·R(r)</h3><span class="hint">solid: all-electron · dashed: pseudo · dotted lines: r_c</span></div>
        <Plot data={wTable} rebuildKey={`pw-wfc-${system.id}-${ok}`} empty="Run to generate the pseudopotential" options={() => ({
          scales: { x: { time: false } },
          axes: [axis('r (bohr)'), axis('r·R(r)', { size: 56 })],
          series: wSeries,
          hooks: { drawClear: [rcLines] },
        })} />
      </div>
      <div class="card">
        <div class="card-head"><h3>Logarithmic derivatives at r = {(at.rmax / 2).toFixed(1)} bohr</h3><span class="hint">solid: all-electron · dashed: pseudo · l = 0, 1, 2</span></div>
        <Plot data={lTable} rebuildKey={`pw-log-${system.id}-${ok}`} height={220} options={() => ({
          scales: { x: { time: false } },
          axes: [axis('E (Ry)'), axis('ψ′/ψ', { size: 56 })],
          series: lSeries,
        })} />
      </div>
      <div class="row">
        <div class="card">
          <div class="card-head"><h3>Transferability</h3><span class="hint">excitation energies of the free atom (Ry)</span></div>
          {data.tests?.length ? (
            <table class="compare">
              <thead><tr><th>Configuration</th><th>ΔE all-electron</th><th>ΔE pseudo</th><th>error (mRy)</th></tr></thead>
              <tbody>{data.tests.map((t, i) => (
                <tr><td>{at.tests[i]}</td><td>{t.dEae == null ? 'reference' : fmt(t.dEae, 4)}</td><td>{t.dEps == null ? '' : fmt(t.dEps, 4)}</td>
                  <td>{t.dEae == null ? '' : fmt((t.dEps - t.dEae) * 1000, 2)}</td></tr>
              ))}</tbody>
            </table>
          ) : <p class="hint">Run to test the pseudopotential on other electronic configurations.</p>}
          {data.upf && (
            <div class="input-note" style={{ border: 0, padding: '10px 0 0' }}>
              <button class="ghost small" onClick={download}>Download {upfName(system)}</button>
              <button class="ghost small" disabled={added} onClick={() => { userPseudos.set(upfName(system), new TextEncoder().encode(data.upf)); setAdded(true); }}>
                {added ? 'Added to the sandbox' : 'Use it in the sandbox'}
              </button>
            </div>
          )}
        </div>
        <div class="card">
          <div class="card-head"><h3>Cutoff convergence in the crystal</h3><span class="hint">|E − E({data.pts?.length ? data.pts[data.pts.length - 1].ecut : '…'} Ry)| per atom · dashed: pinned recipes</span></div>
          <Plot data={cTable} height={220} rebuildKey={`pw-conv-${system.id}-${pinned.map((p) => p.key).join()}`} options={() => ({
            scales: { x: { time: false }, y: { distr: 3 } },
            axes: [axis('ecutwfc (Ry)'), axis('error (mRy/atom)', { size: 60, values: logValues })],
            series: [{ label: 'ecut' }, { label: 'this recipe', stroke: c1, width: 2, points: { size: 6, fill: c1 } },
              { label: '1 mRy/atom', stroke: css('--muted'), width: 1, dash: [3, 3], points: { show: false } },
              ...pinned.map((p) => ({ label: p.label, stroke: css(p.color), width: 1.6, dash: [5, 4], points: { size: 5, fill: css(p.color) }, spanGaps: true }))],
          })} />
        </div>
      </div>
      <PseudoViews upf={data.upf} ps={data.wfc} aeWfc={data.aewfc} levels={data.levels} zed={at.zed}
        ecut={conv} ecutLabel="the crystal's 1 mRy/atom cutoff" />
    </>
  );
}
