// Guided builder: a plain state object → pw.x input and a run plan. Pure functions (unit-tested in Node).
import bundled from '../pseudos.json' with { type: 'json' };
import { PROTOTYPES, prototypeById, EXTRA_MOLECULES } from './prototypes.js';
import { MOLECULES, SYSTEMS } from '../systems/index.js';
import { reciprocal } from '../qe/bz.js';
import { radius, elementOf } from '../qe/elements.js';
import { pathFor, samplePath } from '../qe/analysis.js';
import { setParam, setCard } from '../qe/input.js';

const BOHR = 0.529177210903;

export const DEFAULT_STATE = {
  source: 'crystal',               // crystal | molecule | import
  proto: 'diamond', species: ['Si'], a: null, ca: null, u: null, supercell: [1, 1, 1], rattle: false,
  molecule: 'H2O', start: 0,
  imported: null,                   // {name, cell (Å) | null, atoms: [{s, x, y, z}] (Å), periodic}
  task: 'scf',                      // scf | relax | vc-relax | bands | eos | ir (molecules)
  functional: 'LDA',                // LDA (bundled) | PBE (SSSP mirror)
  electrons: 'auto', smearing: 'mv', degauss: 0.02, magnetism: false,
  accuracy: 'normal',               // fast | normal | accurate
  conv: 1e-8, beta: 0.5, nbnd: null,
  viz: 'off',                       // off | density | orbital | spin: a pp.x step after scf / relax
  vizBand: null,                    // orbital: band index (null = highest occupied)
};

/** What pp.x can draw after the run (plot_num of pp.x). */
export const VIZ = {
  density: { label: 'Valence density', plot: 0, help: 'ρ(r) of the valence electrons (pp.x plot_num = 0)' },
  orbital: { label: 'Orbital |ψ|²', plot: 7, help: '|ψ|² of one band at the first k-point (pp.x plot_num = 7)' },
  spin: { label: 'Spin density', plot: 6, help: 'ρ↑ − ρ↓ (pp.x plot_num = 6); needs magnetism', magnetic: true },
};

/** pp.x input for a visualisation: the quantity on the FFT grid, written as a cube file. */
export function ppInput(viz, band) {
  const v = VIZ[viz];
  const extra = viz === 'orbital' ? `\n  kpoint = 1, kband = ${band}` : '';
  return `&inputpp\n  plot_num = ${v.plot}${extra}\n/\n&plot\n  iflag = 3, output_format = 6, fileout = 'viz.cube'\n/\n`;
}

// ------------------------------------------------------------- pseudopotentials

/** {LDA: {El: entry}, PBE: {El: entry}} from the bundled set and (optionally) the mirrored library index. */
export function catalogue(library) {
  const cat = { LDA: {}, PBE: {} };
  // bundled LDA: when an element has several files, take the cheapest — the smaller density grid (ecutrho), then the
  // smaller ecutwfc (a norm-conserving file at 30/120 Ry beats an ultrasoft one at 30/240)
  const cost = (c) => [c.normal.rho, c.normal.wfc];
  for (const p of bundled) {
    const prev = cat.LDA[p.element];
    const [r1, w1] = cost(p.cutoffs), [r0, w0] = prev ? cost(prev.cut) : [Infinity, Infinity];
    if (r1 < r0 || (r1 === r0 && w1 < w0)) cat.LDA[p.element] = { file: p.file, type: p.type, zValence: p.zValence, cut: p.cutoffs };
  }
  for (const s of library?.sets || [])
    for (const e of s.entries) {
      if (s.functional !== 'PBE') continue;
      const c = e.cutoffs, r5 = (x) => Math.round(x / 5) * 5;
      cat.PBE[e.element] = {
        file: e.file, type: e.type, zValence: e.zValence, source: e.source,
        cut: { low: { wfc: r5(0.75 * c.wfc), rho: r5(0.75 * c.rho) }, normal: { wfc: c.wfc, rho: c.rho }, high: { wfc: r5(1.25 * c.wfc), rho: r5(1.25 * c.rho) } },
      };
    }
  return cat;
}

const LEVEL = { fast: 'low', normal: 'normal', accurate: 'high' };
const KSPACING = { fast: 0.5, normal: 0.35, accurate: 0.25 };   // Å⁻¹, including 2π

// elements treated as non-metals when deciding on smearing
const NONMETALS = new Set('H He B C N O F Ne Si P S Cl Ar Ge As Se Br Kr Sb Te I Xe'.split(' '));
const MAGNETIC = new Set('Cr Mn Fe Co Ni'.split(' '));

// ----------------------------------------------------------------- structure

const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const toCart = (f, cell) => [0, 1, 2].map((d) => f[0] * cell[0][d] + f[1] * cell[1][d] + f[2] * cell[2][d]);

/** Experimental lattice constant from the lesson registry when the same material and structure is known. */
function knownA(proto, species) {
  for (const s of Object.values(SYSTEMS)) {
    // only experimental references count (systems/extra.js gives lattice constants as inputs, without ref.a)
    if (s.molecule || s.structure !== proto.id || !s.ref?.a) continue;
    const el = s.atoms.map(([x]) => x);
    if (proto.sites({}).map(([slot]) => species[proto.slots.indexOf(slot)]).join() === el.join()) return { a: s.ref.a.value, src: s.name };
  }
  return null;
}

/** Atoms (Cartesian Å), cell (Å or null), and how to write them for pw.x. */
export function buildStructure(st) {
  if (st.source === 'molecule') {
    const m = MOLECULES[st.molecule] || EXTRA_MOLECULES[st.molecule];
    const atoms = (m.starts ? Object.values(m.starts)[st.start] || Object.values(m.starts)[0] : m.atoms).map(([s, x, y, z]) => ({ s, x, y, z }));
    return molecule(atoms, m.name);
  }
  if (st.source === 'import') {
    const im = st.imported;
    if (!im) return null;
    return im.periodic ? { kind: 'cell', ibrav: 0, cell: im.cell, atoms: im.atoms, name: im.name, periodic: true } : molecule(im.atoms, im.name);
  }
  const proto = prototypeById(st.proto);
  const p = { ...(proto.params || {}), ...(st.ca ? { ca: st.ca } : {}), ...(st.u != null ? { u: st.u } : {}) };
  const species = proto.slots.map((_, i) => st.species[i] || st.species[0]);
  // lattice constant: user value, else experimental (when known), else a guess from covalent radii
  let a = st.a, aNote = 'set by you';
  if (!a) {
    const k = knownA(proto, species);
    if (k) { a = k.a; aNote = `experimental (${k.src})`; }
    else {
      const [i, j] = proto.nnPair ? proto.nnPair.map((s) => proto.slots.indexOf(s)) : [0, proto.slots.length - 1];
      a = +proto.aFromNN(radius(species[i]) + radius(species[j]), p).toFixed(3);
      aNote = 'estimated from covalent radii — consider vc-relax';
    }
  }
  if (proto.twoD) p.ca = p.vacuum / a;
  const unit = proto.cell(p);
  const cell = unit.map((v) => v.map((x) => x * a));
  const sites = proto.sites(p).map(([slot, ...f]) => ({ s: species[proto.slots.indexOf(slot)], f }));
  let atoms = sites.map(({ s, f }) => {
    const c = proto.coords === 'crystal' ? toCart(f, unit) : f;
    return { s, x: c[0] * a, y: c[1] * a, z: c[2] * a };
  });
  const sc = st.supercell || [1, 1, 1];
  const plain = sc.every((n) => n === 1) && !st.rattle;
  if (plain) return { kind: 'proto', proto, p, a, aNote, cell, unit, sites, atoms, periodic: true, twoD: !!proto.twoD };
  // supercell / rattled: explicit cell (ibrav = 0)
  const big = cell.map((v, i) => v.map((x) => x * sc[i]));
  const out = [];
  for (let i = 0; i < sc[0]; i++) for (let j = 0; j < sc[1]; j++) for (let k = 0; k < sc[2]; k++)
    for (const at of atoms) {
      const sh = [0, 1, 2].map((d) => i * cell[0][d] + j * cell[1][d] + k * cell[2][d]);
      out.push({ s: at.s, x: at.x + sh[0], y: at.y + sh[1], z: at.z + sh[2] });
    }
  if (st.rattle) {
    let seed = 12345;   // deterministic, so the same state always gives the same input
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
    for (const at of out) { at.x += 0.1 * rnd(); at.y += 0.1 * rnd(); at.z += 0.1 * rnd(); }
  }
  return { kind: 'cell', ibrav: 0, cell: big, atoms: out, aNote, a, periodic: true, twoD: !!proto.twoD, name: `${proto.name} ${sc.join('×')}` };
}

function molecule(atoms, name) {
  const ext = [0, 1, 2].map((d) => Math.max(...atoms.map((a) => [a.x, a.y, a.z][d])) - Math.min(...atoms.map((a) => [a.x, a.y, a.z][d])));
  const box = Math.max(12 * BOHR, Math.max(...ext) + 6);   // Å: at least 6 Å between periodic images
  const c = [0, 1, 2].map((d) => (Math.max(...atoms.map((a) => [a.x, a.y, a.z][d])) + Math.min(...atoms.map((a) => [a.x, a.y, a.z][d]))) / 2);
  const centred = atoms.map((a) => ({ s: a.s, x: a.x - c[0] + box / 2, y: a.y - c[1] + box / 2, z: a.z - c[2] + box / 2 }));
  return { kind: 'molecule', box, atoms: centred, cell: [[box, 0, 0], [0, box, 0], [0, 0, box]], periodic: false, name };
}

// ------------------------------------------------------------------- input

/** Monkhorst–Pack grid from a k-spacing (Å⁻¹, 2π included). */
export function kgrid(cell, spacing, { metal = false, twoD = false } = {}) {
  const b = reciprocal(cell).map((v) => 2 * Math.PI * Math.hypot(...v));
  return b.map((len, i) => (twoD && i === 2 ? 1 : Math.max(1, Math.ceil((len / spacing) * (metal ? 1.5 : 1)))));
}

/**
 * Generate the plan for a builder state.
 * Returns {input, task, meta: {...}, errors: [], warnings: [], structure}. `input` is null when errors prevent it.
 */
export function generate(st, cat) {
  const errors = [], warnings = [];
  const S = buildStructure(st);
  if (!S || !S.atoms.length) return { input: null, errors: ['No structure yet: choose a prototype, a molecule or import a file.'], warnings, task: st.task };
  const elements = [...new Set(S.atoms.map((a) => elementOf(a.s)))];
  const table = cat[st.functional];
  const missing = elements.filter((e) => !table[e]);
  if (missing.length) errors.push(`No ${st.functional} pseudopotential for ${missing.join(', ')}${st.functional === 'LDA' ? ': switch to PBE (SSSP)' : ''}.`);

  // atoms too close?
  const cellForDist = S.periodic ? S.cell : null;
  for (let i = 0; i < S.atoms.length; i++)
    for (let j = i + 1; j < S.atoms.length; j++) {
      let d = dist([S.atoms[i].x, S.atoms[i].y, S.atoms[i].z], [S.atoms[j].x, S.atoms[j].y, S.atoms[j].z]);
      if (cellForDist && S.atoms.length < 60) {
        for (const n of [-1, 0, 1]) for (const m of [-1, 0, 1]) for (const l of [-1, 0, 1]) {
          const sh = [0, 1, 2].map((q) => n * cellForDist[0][q] + m * cellForDist[1][q] + l * cellForDist[2][q]);
          d = Math.min(d, dist([S.atoms[i].x, S.atoms[i].y, S.atoms[i].z], [S.atoms[j].x + sh[0], S.atoms[j].y + sh[1], S.atoms[j].z + sh[2]]));
        }
      }
      const min = 0.5 * (radius(S.atoms[i].s) + radius(S.atoms[j].s));
      if (d < min) { errors.push(`Atoms ${i + 1} (${S.atoms[i].s}) and ${j + 1} (${S.atoms[j].s}) are only ${d.toFixed(2)} Å apart.`); i = S.atoms.length; break; }
    }
  if (missing.length) return { input: null, errors, warnings, task: st.task, structure: S };

  // electrons
  const nelec = S.atoms.reduce((n, a) => n + table[elementOf(a.s)].zValence, 0);
  // guess: odd electron count → metal; otherwise only all-metal compositions (elements, intermetallics) are metals,
  // while compounds with a non-metal (oxides, nitrides, halides, III–V…) are treated as insulators
  const autoMetal = Math.round(nelec) % 2 === 1 || elements.every((e) => !NONMETALS.has(e));
  const metal = st.electrons === 'metal' || (st.electrons === 'auto' && autoMetal && S.periodic);
  const magnetic = st.magnetism || (st.source === 'molecule' && EXTRA_MOLECULES[st.molecule]?.magnetic && st.magnetism !== false);
  if (Math.round(nelec) % 2 === 1 && !metal && !magnetic) warnings.push('Odd number of electrons: treat it as a metal or enable magnetism.');

  // cutoffs: the largest recommended value among the species
  const lvl = LEVEL[st.accuracy];
  const wfc = Math.max(...elements.map((e) => table[e].cut[lvl].wfc));
  const rho = Math.max(...elements.map((e) => table[e].cut[lvl].rho), 4 * wfc);

  // k-points
  const kpts = S.periodic ? kgrid(S.cell, KSPACING[st.accuracy], { metal, twoD: S.twoD }) : null;
  const hexagonal = S.kind === 'proto' && S.proto.ibrav === 4;
  const shift = S.periodic && !metal && !hexagonal ? 1 : 0;

  // task availability
  let task = st.task;
  const bandsPath = S.kind === 'proto' ? pathFor(S.proto.ibrav, S.p.ca) : null;
  if (!S.periodic && ['vc-relax', 'bands', 'eos'].includes(task)) { warnings.push(`"${task}" needs a crystal; running scf instead.`); task = 'scf'; }
  if (S.periodic && task === 'ir') { warnings.push('The IR spectrum is computed for molecules; running scf instead.'); task = 'scf'; }
  if (task === 'bands' && !bandsPath) { warnings.push('Band paths are available for the built-in prototypes without supercells; running scf instead.'); task = 'scf'; }

  // species: one per element, mass 0 → pw.x uses its internal standard atomic weight
  const speciesLines = elements.map((e) => `  ${e.padEnd(2)}  0.0  ${table[e].file}`);
  // the IR spectrum starts with a relaxation; its displaced runs are made from that input (lessons/l14-ir.jsx)
  const control = [`calculation = '${task === 'bands' || task === 'eos' ? 'scf' : task === 'ir' ? 'relax' : task}'`, 'tstress = .true.', 'tprnfor = .true.'];
  if (task === 'relax' || task === 'vc-relax') control.push('forc_conv_thr = 1.0d-3');
  const system = [];
  let cellCard = '', posCard;
  if (S.kind === 'proto') {
    system.push(`ibrav = ${S.proto.ibrav}, celldm(1) = ${(S.a / BOHR).toFixed(4)}`);
    if (S.proto.ibrav === 4) system.push(`celldm(3) = ${S.p.ca.toFixed(4)}`);
    posCard = `ATOMIC_POSITIONS (${S.proto.coords})\n` + S.sites.map(({ s, f }) => `  ${s.padEnd(2)}  ${f.map((x) => x.toFixed(6).padStart(10)).join('  ')}`).join('\n');
  } else {
    system.push(S.kind === 'molecule' ? `ibrav = 1, celldm(1) = ${(S.box / BOHR).toFixed(4)}` : 'ibrav = 0');
    if (S.kind === 'cell') cellCard = 'CELL_PARAMETERS (angstrom)\n' + S.cell.map((v) => '  ' + v.map((x) => x.toFixed(6).padStart(12)).join('  ')).join('\n') + '\n';
    posCard = 'ATOMIC_POSITIONS (angstrom)\n' + S.atoms.map((a) => `  ${a.s.padEnd(2)}  ${[a.x, a.y, a.z].map((x) => x.toFixed(6).padStart(11)).join('  ')}`).join('\n');
  }
  system.push(`nat = ${S.atoms.length}, ntyp = ${elements.length}`);
  system.push(`ecutwfc = ${wfc}` + (rho > 4 * wfc ? `, ecutrho = ${rho}` : ''));
  // an orbital above the highest occupied band needs that many bands in the run
  const nocc = Math.round(nelec / 2);
  const vizBand = st.viz === 'orbital' ? Math.max(1, st.vizBand || nocc) : null;
  const nbnd = Math.max(st.nbnd || 0, vizBand && vizBand > nocc ? vizBand + 1 : 0) || null;
  if (nbnd) system.push(`nbnd = ${nbnd}`);
  if (st.viz === 'spin' && !magnetic) warnings.push('The spin density needs magnetism: switch it on in 3 · Electrons.');
  if (metal || magnetic) system.push(`occupations = 'smearing', smearing = '${st.smearing}', degauss = ${metal ? st.degauss : 0.01}`);
  if (magnetic) {
    system.push('nspin = 2');
    elements.forEach((e, i) => system.push(`starting_magnetization(${i + 1}) = ${MAGNETIC.has(e) || e === 'O' ? 0.5 : 0.2}`));
  }
  // Makov–Payne prints the dipole moment that the IR intensities need; forces need a tight SCF for finite differences
  if (!S.periodic) system.push(`assume_isolated = '${task === 'ir' ? 'makov-payne' : 'mt'}'`);
  const conv = task === 'ir' ? Math.min(st.conv, 1e-10) : st.conv;
  const electrons = [`conv_thr = ${conv.toExponential(0).replace('e', 'd')}`, `mixing_beta = ${st.beta}`];
  const body = `&control
  ${control.join('\n  ')}
/
&system
  ${system.join('\n  ')}
/
&electrons
  ${electrons.join('\n  ')}
/
${task === 'relax' || task === 'vc-relax' || task === 'ir' ? '&ions\n/\n' : ''}${task === 'vc-relax' ? '&cell\n/\n' : ''}ATOMIC_SPECIES
${speciesLines.join('\n')}
${cellCard}${posCard}
${S.periodic ? `K_POINTS automatic\n  ${kpts.join(' ')}  ${shift} ${shift} ${S.twoD ? 0 : shift}` : 'K_POINTS gamma'}
`;
  const nbndAuto = Math.round(nelec / 2) + 4;
  return {
    input: withHeader(body, st), task, errors, warnings, structure: S, state: st,
    meta: { nelec, nocc, vizBand, metal, magnetic, wfc, rho, kpts, nat: S.atoms.length, elements, aNote: S.aNote, a: S.a, bandsPath, nbndAuto, ibrav: S.kind === 'proto' ? S.proto.ibrav : 0,
      nAug: S.atoms.filter((a) => table[elementOf(a.s)].type !== 'NC').length, gga: st.functional === 'PBE' },
  };
}

// ------------------------------------------------------------ run plans

/** Steps for multi-step tasks, derived from the (generated) scf input. */
export function stepsFor(gen) {
  const { input, task, meta } = gen;
  if (task === 'bands') {
    const nbnd = gen.state?.nbnd || meta.nbndAuto;
    const path = samplePath(meta.bandsPath, 20);
    const kcard = `K_POINTS tpiba\n  ${path.kpts.length}\n` + path.kpts.map((k) => '  ' + k.map((c) => c.toFixed(6)).join('  ') + '  1').join('\n');
    const withBands = (calc) => setParam(setParam(input, 'control', 'calculation', calc), 'system', 'nbnd', nbnd);
    const dense = meta.kpts.map((n, i) => (meta.ibrav === 4 && i === 2 && n === 1 ? 1 : Math.min(2 * n, 16)));
    const nscf = setCard(withBands('nscf'), 'K_POINTS', `K_POINTS automatic\n  ${dense.join(' ')}  0 0 0`);
    const bands = setCard(setParam(withBands('bands'), 'control', 'verbosity', 'high'), 'K_POINTS', kcard);
    return { steps: [{ label: 'scf', input }, { label: `nscf ${dense.join('×')} (DOS)`, input: nscf }, { label: 'bands', input: bands }], path };
  }
  if (task === 'eos') {
    const factors = [-0.04, -0.027, -0.013, 0, 0.013, 0.027, 0.04].map((x) => 1 + x);
    return {
      factors,
      jobs: factors.map((f) => {
        let t = input;
        const m = t.match(/celldm\(1\)\s*=\s*([\d.]+)/);
        if (m) t = setParam(t, 'system', 'celldm(1)', +(parseFloat(m[1]) * f).toFixed(5));
        else t = scaleCellCard(t, f);
        return { label: `a × ${f.toFixed(3)}`, input: t };
      }),
    };
  }
  const viz = gen.state?.viz;
  if (viz && viz !== 'off' && VIZ[viz] && ['scf', 'relax', 'vc-relax'].includes(task)) {
    const label = viz === 'orbital' ? `|ψ|² band ${meta.vizBand}` : VIZ[viz].label.toLowerCase();
    return { steps: [{ label: task, input }, { label, program: 'pp', input: ppInput(viz, meta.vizBand) }], viz };
  }
  return { steps: [{ label: task, input }] };
}

function scaleCellCard(input, f) {
  return input.replace(/(CELL_PARAMETERS[^\n]*\n)((?:[^\n]*\n){3})/, (_, h, rows) =>
    h + rows.split('\n').filter(Boolean).map((r) => '  ' + r.trim().split(/\s+/).map((x) => (parseFloat(x) * f).toFixed(6).padStart(12)).join('  ')).join('\n') + '\n');
}

// ------------------------------------------------- header: state ⇄ input

const HEADER = '! Plane-Wave Lab builder';
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s))));

function withHeader(body, st) {
  return `${HEADER} ${enc(st)} ${hash(body)}\n${body}`;
}

/** Input text for a builder state that cannot run yet: keeps the state, lists the reasons. */
export function placeholder(st, errors) {
  return withHeader(errors.map((e) => `! not runnable: ${e}`).join('\n') + '\n', st);
}

/** {state, intact} if the input was produced by the builder; intact = not edited since. */
export function readHeader(input) {
  const nl = input.indexOf('\n');
  const first = input.slice(0, nl);
  if (!first.startsWith(HEADER)) return null;
  const [, , , , b64, h] = first.split(' ');
  try {
    return { state: { ...DEFAULT_STATE, ...dec(b64) }, intact: hash(input.slice(nl + 1)) === h };
  } catch {
    return null;
  }
}

export { PROTOTYPES, EXTRA_MOLECULES };
