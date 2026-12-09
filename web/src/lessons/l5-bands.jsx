import { useMemo, useState } from 'preact/hooks';
import { Plot, axis } from '../components/Plot.jsx';
import { DosPanel } from '../components/DosPanel.jsx';
import { readOutputXml } from '../qe/xml.js';
import { gaussianDos, at } from '../qe/dos.js';
import { setParam, setCard } from '../qe/input.js';
import { FCC_PATH, samplePath, pathFromKpoints } from '../qe/analysis.js';
import { RY_EV } from '../qe/parse.js';
import { readProjections, channels } from '../qe/projwfc.js';
import { pwInput, nocc, nelec, aBohr } from '../systems/index.js';
import { ecutControl } from './l1-scf.jsx';
import { Tiles, fmt, Ref } from './common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/** Free-electron Fermi energy (eV) for nelec electrons in an fcc cell of lattice constant a (bohr). */
const freeElectronFermi = (n, a) => (3 * Math.PI ** 2 * (n / (a ** 3 / 4))) ** (2 / 3) * RY_EV;

/** Band edges along the path; positions are path indices. */
export function analyse({ bands, nocc: no, metal, fermi }) {
  const e = bands.e;
  if (metal) {
    const bottom = Math.min(...e.map((x) => x[0]));
    const crossing = [...Array(Math.min(...e.map((x) => x.length))).keys()]
      .filter((b) => Math.min(...e.map((x) => x[b])) < fermi && Math.max(...e.map((x) => x[b])) > fermi).length;
    return { metal, zero: fermi, bandwidth: fermi - bottom, crossing };
  }
  const vbmK = e.reduce((b, x, i) => (x[no - 1] > e[b][no - 1] ? i : b), 0);
  const cbmK = e.reduce((b, x, i) => (x[no] < e[b][no] ? i : b), 0);
  const vbm = e[vbmK][no - 1], cbm = e[cbmK][no];
  const directAt = e.reduce((b, x, i) => (x[no] - x[no - 1] < e[b][no] - e[b][no - 1] ? i : b), 0);
  return {
    metal, zero: vbm, vbmK, cbmK, gap: cbm - vbm, direct: vbmK === cbmK,
    directGap: e[directAt][no] - e[directAt][no - 1], directAt,
  };
}

/** Axis labels; a label closer than 6% of the axis to the previous shown one is hidden (its tick line stays). */
function tickLabels(path) {
  const total = path.x[path.x.length - 1] || 1;
  let last = -Infinity;
  return path.ticks.map((t) => (t.x - last < 0.06 * total ? '' : ((last = t.x), t.label)));
}

function pathLabel(path, i) {
  const t = path.ticks.find((t) => Math.abs(t.x - path.x[i]) < 1e-6);
  if (t) return t.label;
  const seg = path.ticks.findIndex((t) => t.x > path.x[i]);
  const a = path.ticks[seg - 1], b = path.ticks[seg];
  return `${Math.round(((path.x[i] - a.x) / (b.x - a.x)) * 100)}% ${a.label.replace(/.*\|/, '')}→${b.label}`;
}

export default {
  id: 'bands',
  title: 'Band structure',
  short: 'Direct, indirect, metallic',
  view3d: 'bz',
  level: 'Properties',
  systems: ['Si', 'Ge', 'GaAs', 'C', 'Al'],
  controls: (sys) => [
    ecutControl(sys),
    { id: 'nbnd', label: 'Bands to compute', min: nocc(sys) + 1, max: nocc(sys) + 12, step: 1, value: Math.max(8, nocc(sys) + 4) },
    { id: 'density', label: 'Path resolution', min: 8, max: 40, step: 4, value: 20, unit: 'pts / (2π/a)' },
  ],
  template: (v, sys) => pwInput(sys, { ecut: v.ecut, k: sys.metal ? 8 : 6 }),
  Guide: () => (
    <>
      <p>
        A band structure is a <b>two-step</b> calculation. First an SCF run on a uniform k-grid determines the
        self-consistent density. Then a <code>calculation = 'bands'</code> run keeps that density (and hence the potential) fixed and
        solves the Kohn–Sham equations at many k-points along lines between high-symmetry points of the Brillouin zone.
      </p>
      <p>
        The second run reads the charge density written by the first one — here the files in <code>outdir</code> are handed
        from one WebAssembly instance to the next. The editor shows the SCF input; the bands input is generated from it.
      </p>
      <p>
        A third run on a dense <b>uniform</b> k-grid (<code>calculation = 'nscf'</code>) samples the whole Brillouin zone and gives the
        <b> density of states</b> next to the bands: DOS(E) = Σ<sub>nk</sub> w<sub>k</sub> δ(E − ε<sub>nk</sub>), with each δ broadened into a
        Gaussian. Drag the broadening slider: too narrow and the finite k-grid shows up as spikes, too wide and the features wash out.
      </p>
      <p>
        All five systems share the fcc Brillouin zone and the same path, so their bands can be compared directly: where are the
        band edges, is the gap direct or indirect — or is there no gap at all? <b>Pin</b> one result and run another system to overlay them.
      </p>
    </>
  ),
  questions: [
    'Where are the valence-band maximum and the conduction-band minimum in Si, Ge and GaAs? Which gaps are direct?',
    'Ge and GaAs have nearly the same lattice constant and the same number of electrons. What makes their conduction bands so different?',
    'Compare each computed gap with experiment. The underestimate is the "band-gap problem" of LDA/GGA — what is missing from the Kohn–Sham eigenvalues?',
    'For Al, compare the occupied bandwidth with the free-electron Fermi energy. How "free" are the electrons in aluminium?',
    'Flat stretches of a band (e.g. near X and L) produce peaks in the DOS (van Hove singularities). Find a few and match them to the bands.',
    'Al: the DOS near the bottom of the band grows like √E. Which model predicts that? Where does aluminium deviate from it?',
    'The bands calculation does not iterate to self-consistency. Why is that legitimate?',
  ],
  steps: (values, sys, input) => plan(values, sys, input).steps,
  async execute(ctx) {
    const sys = ctx.system;
    const p = plan(ctx.values, sys, ctx.input);
    const steps = p.steps.map((st, k) => (k ? { ...st, input: ctx.stepInput(st.label, st.input) } : st));
    ctx.progress(0, 5, `SCF, then DOS on a ${p.nk}³ grid, then bands along the path (+ projections on atomic orbitals)`);
    const [scf, dosRun, pdosRun, bnd, fatRun] = await ctx.run(steps);
    const x = readOutputXml(dosRun.xml);
    const dosSource = { eigs: x.eigenvalues, weights: x.weights, spinFactor: x.spinFactor, grid: `${p.nk}³ grid`, nelec: x.nelec };
    // an edited band step may use other k-points than planned: then derive the axis from what pw.x used
    const path = bnd.bands.k.length === p.path.kpts.length ? p.path : pathFromKpoints(bnd.bands.k);
    // metals: E_F from the dense nscf grid (more accurate than the SCF one) is the zero for bands and DOS
    const d = { path, bands: bnd.bands, nocc: Math.round(scf.nelec / 2), metal: sys.metal, fermi: x.fermi ?? scf.fermi, dosSource,
      pdos: projectionsOf(pdosRun, x.eigenvalues.length), fat: projectionsOf(fatRun, bnd.bands.k.length) };
    ctx.set({ ...d, result: analyse(d) });
  },
  pin: (data, values, sys) => `${sys.formula} · ${values.ecut} Ry`,
  compare: [
    { label: 'Gap (eV)', get: (d) => (d.result ? (d.result.metal ? 'metal' : fmt(d.result.gap, 2)) : null) },
    { label: 'Type', get: (d) => (d.result && !d.result.metal ? (d.result.direct ? 'direct' : 'indirect') : null) },
    { label: 'VBM → CBM', get: (d) => (d.result && !d.result.metal ? `${pathLabel(d.path, d.result.vbmK)} → ${pathLabel(d.path, d.result.cbmK)}` : null) },
    { label: 'Experiment', get: (d, s) => (s.ref.gap ? `${s.ref.gap.value} eV` : null) },
  ],
  View: BandsView,
};

/** Projections per channel (species × l) from a projwfc.x step (its `filproj` file), if they match the expected k-points. */
export function projectionsOf(run, nk) {
  const text = Object.entries(run?.outputs || {}).find(([n]) => n.endsWith('.projwfc_up'))?.[1];
  if (!text) return null;
  const p = readProjections(text);
  return p.nk === nk ? channels(p) : null;
}

/** The steps of this lesson: scf (the lesson input) → nscf on a dense grid (DOS) → projwfc → bands along the path → projwfc. */
function plan(values, sys, input) {
  const { nbnd, density } = values;
  const path = samplePath(FCC_PATH, density);
  const kcard = `K_POINTS tpiba\n  ${path.kpts.length}\n` + path.kpts.map((k) => '  ' + k.map((c) => c.toFixed(6)).join('  ') + '  1').join('\n');
  const withBands = (calc) => setParam(setParam(input, 'control', 'calculation', calc), 'system', 'nbnd', nbnd);
  const nk = sys.metal ? 24 : 12;   // metals need denser sampling for a smooth DOS (Al 24³: ~3 s)
  const nscf = setCard(withBands('nscf'), 'K_POINTS', `K_POINTS automatic\n  ${nk} ${nk} ${nk}  0 0 0`);
  const bands = setCard(setParam(withBands('bands'), 'control', 'verbosity', 'high'), 'K_POINTS', kcard);
  // projwfc.x reads the wavefunctions left in outdir: the PDOS step must follow nscf, the fat-band step the bands run
  const pdos = "&projwfc\n  filproj = 'pdos'\n  degauss = 0.01, DeltaE = 0.05\n/\n";
  const fat = "&projwfc\n  filproj = 'fat'\n  lsym = .false.   ! k-points along a path: no symmetrisation, no PDOS\n/\n";
  return {
    path, nk, steps: [{ label: 'scf', input }, { label: `nscf ${nk}³ (DOS)`, input: nscf }, { label: 'PDOS', program: 'projwfc', input: pdos },
      { label: 'bands', input: bands }, { label: 'orbital character', program: 'projwfc', input: fat }],
  };
}

/**
 * DOS relative to the bands' energy zero. It stops where the highest computed band begins
 * (min over k of the top eigenvalue): above that, states are missing and the DOS would be wrong.
 */
function dosOf(src, zero, width, proj) {
  const lo = Math.min(...src.eigs.map((x) => x[0])) - 4 * width;
  const hi = Math.min(...src.eigs.map((x) => x[x.length - 1]));
  const d = gaussianDos(src.eigs, src.weights, { width, emin: lo, emax: hi, de: 0.02, spinFactor: src.spinFactor, proj });
  return { ...d, e: d.e.map((E) => E - zero) };
}

const HEIGHT = 380;

/** Bands + DOS panel. `system` (registry entry) is optional: without it, reference tiles are left out. */
export function BandsView({ data, system, pins = [] }) {
  const [width, setWidth] = useState(0.3);
  const [frame, setFrame] = useState(null);
  const [character, setCharacter] = useState('');
  const { path, bands, result: r, dosSource } = data;
  const dos = useMemo(() => (dosSource && r ? dosOf(dosSource, r.zero, width) : null), [dosSource, r, width]);
  // orbital channels avoid the accent and cyan used by the bands themselves
  const chanColors = ['--violet', '--green', '--pink', '--gold', '--cyan'].map(css);
  const pdos = useMemo(() => (dosSource && r && data.pdos ? data.pdos.map((c, i) => ({ label: c.label, color: chanColors[i % chanColors.length], dos: dosOf(dosSource, r.zero, width, c.weight) })) : []),
    [dosSource, r, width, data.pdos]);
  const fat = data.fat?.find((c) => c.label === character);
  const fatColor = chanColors[Math.max(0, data.fat?.findIndex((c) => c.label === character) ?? 0) % chanColors.length];
  const pinned = pins.filter((p) => p.data.result && p.data.dosSource);
  const pinDos = useMemo(() => pinned.map((p) => ({ label: p.label, color: css(p.color), dos: dosOf(p.data.dosSource, p.data.result.zero, width) })),
    [pinned.map((p) => p.key).join(), width]);

  if (!bands?.e.length || !r) {
    return <div class="card"><div class="card-head"><h3>Band structure & DOS</h3></div><Plot data={[[]]} height={HEIGHT} empty="Run to compute bands and density of states" /></div>;
  }
  const e = bands.e;
  const nb = Math.min(...e.map((x) => x.length));
  const xs = path.x.slice(0, e.length);
  const table = [xs, ...[...Array(nb)].map((_, b) => e.map((x) => x[b] - r.zero))];
  // pinned bands share the x grid only if the path was sampled identically
  const overlay = pinned.filter((p) => p.data.bands.e.length === e.length);
  const series = [];
  overlay.forEach((p) => {
    const pe = p.data.bands.e, pz = p.data.result.zero;
    const pn = Math.min(...pe.map((x) => x.length));
    for (let b = 0; b < pn; b++) {
      table.push(pe.map((x) => x[b] - pz));
      series.push({ label: `${p.label} ${b + 1}`, stroke: css(p.color), width: 1.2, dash: [5, 4], points: { show: false } });
    }
  });
  const accent = css('--accent'), cyan = css('--cyan');
  const occupiedBand = (b) => !r.metal && b < data.nocc;
  const nAtZero = dos ? at(dos.e, dos.idos, r.metal ? 0 : 0.5 * Math.min(r.gap ?? 1, 1)) : null;
  const tiles = r.metal ? [
    { label: 'Occupied bandwidth', value: fmt(r.bandwidth, 2), unit: ' eV', accent: true, sub: 'from band bottom to E_F' },
    system?.ref && { label: 'Free-electron E_F', value: fmt(freeElectronFermi(nelec(system), aBohr(system)), 2), unit: ' eV', sub: `${nelec(system)} electrons in the experimental cell` },
    dos && { label: 'DOS at E_F', value: fmt(at(dos.e, dos.dos, 0), 3), unit: ' /eV', sub: `states per eV per cell, ${dosSource.grid}` },
    { label: 'Bands crossing E_F', value: r.crossing, unit: '' },
  ] : [
    { label: r.direct ? 'Direct gap' : 'Indirect gap', value: fmt(r.gap, 3), unit: ' eV', accent: true, sub: system?.ref ? <Ref r={system.ref.gap} /> : 'Kohn–Sham gap along the path' },
    { label: 'Smallest direct gap', value: fmt(r.directGap, 3), unit: ' eV', sub: `at ${pathLabel(path, r.directAt)}` },
    { label: 'VBM at', value: pathLabel(path, r.vbmK), unit: '' },
    { label: 'CBM at', value: pathLabel(path, r.cbmK), unit: '' },
  ];
  if (dos) tiles.push({ label: r.metal ? 'Electrons below E_F' : 'Electrons in valence bands', value: fmt(nAtZero, 2), unit: '',
    sub: `integrated DOS; expected ${dosSource.nelec}`, help: 'N(E) = ∫ DOS up to E: a built-in sanity check' });
  return (
    <>
      <Tiles items={tiles} />
      <div class="card">
        <div class="card-head">
          <h3>Kohn–Sham bands & density of states</h3>
          <span class="sigma" title="Gaussian broadening of each state in the DOS (QE's degauss convention)">
            broadening
            <input type="range" min={0.02} max={0.4} step={0.01} value={width} onInput={(ev) => setWidth(+ev.currentTarget.value)} />
            <span class="mono">{width.toFixed(2)} eV</span>
          </span>
        </div>
        <div class="bands-dos">
          <Plot
            data={table}
            height={HEIGHT}
            onFrame={setFrame}
            rebuildKey={`bands-${nb}-${e.length}-${system?.id}-${overlay.map((p) => p.key).join()}-${character}`}
            options={() => ({
              legend: { show: false },
              cursor: { y: false },
              scales: { x: { time: false, range: [0, path.x[path.x.length - 1]] } },
              axes: [
                axis('', { splits: () => path.ticks.map((t) => t.x), values: () => tickLabels(path), grid: { stroke: css('--grid-strong'), width: 1 } }),
                axis(r.metal ? 'E − E_F (eV)' : 'E − E_VBM (eV)', { size: 56 }),
              ],
              series: [{}, ...[...Array(nb)].map((_, b) => ({ label: `band ${b + 1}`, stroke: occupiedBand(b) || r.metal ? accent : cyan, width: 2, points: { show: false } })), ...series],
              hooks: {
                drawClear: [(u) => {
                  const g = u.ctx;
                  g.save();
                  if (r.metal) {
                    const y0 = u.valToPos(0, 'y', true);
                    g.strokeStyle = css('--violet');
                    g.setLineDash([6, 4]);
                    g.beginPath(); g.moveTo(u.bbox.left, y0); g.lineTo(u.bbox.left + u.bbox.width, y0); g.stroke();
                  } else {
                    const y0 = u.valToPos(0, 'y', true), y1 = u.valToPos(r.gap, 'y', true);
                    g.fillStyle = css('--gap');
                    g.fillRect(u.bbox.left, y1, u.bbox.width, y0 - y1);
                  }
                  g.restore();
                }],
                // fat bands: a disc on every computed state, area ∝ weight of the chosen orbital channel
                draw: fat ? [(u) => {
                  const g = u.ctx;
                  g.save();
                  g.fillStyle = fatColor;
                  g.globalAlpha = 0.55;
                  for (let k = 0; k < e.length; k++) {
                    const px = u.valToPos(xs[k], 'x', true);
                    for (let b = 0; b < nb; b++) {
                      const w = fat.weight[k][b];
                      if (w < 0.02) continue;
                      g.beginPath();
                      g.arc(px, u.valToPos(e[k][b] - r.zero, 'y', true), 7 * Math.sqrt(w) * devicePixelRatio, 0, 2 * Math.PI);
                      g.fill();
                    }
                  }
                  g.restore();
                }] : [],
              },
            })}
          />
          <DosPanel dos={dos} frame={frame} overlays={pinDos} parts={pdos} height={HEIGHT} />
        </div>
        {(data.fat || pdos.length > 0) && (
          <div class="character-bar">
            <span class="hint">Orbital character (projwfc.x):</span>
            <div class="view-toggle">
              <button class={!character ? 'on' : ''} onClick={() => setCharacter('')}>off</button>
              {(data.fat || []).map((c, i) => (
                <button class={character === c.label ? 'on' : ''} onClick={() => setCharacter(c.label)}>
                  <i class="swatch" style={{ background: chanColors[i % chanColors.length] }} />{c.label}
                </button>
              ))}
            </div>
            {pdos.length > 0 && <span class="hint">coloured lines in the DOS: projected DOS per channel · shaded: above the highest computed band</span>}
          </div>
        )}
        {pinned.length > overlay.length && <div class="hint">Some pinned band structures used a different path resolution and are shown in the DOS only.</div>}
      </div>
    </>
  );
}
