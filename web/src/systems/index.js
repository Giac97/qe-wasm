// Registry of the materials the lessons can use, and a pw.x input generator for them.
// Reference values: every number carries the page it was read from (accessed 2026-10-30).
// `fromSummary` marks values taken from an automated page summary rather than read verbatim:
// re-check those before relying on them.
import pseudos from '../pseudos.json' with { type: 'json' };
import { BOHR_ANG } from '../qe/parse.js';

const pp = Object.fromEntries(pseudos.map((p) => [p.file, p]));
const W = (page) => `https://en.wikipedia.org/wiki/${page}`;

const DIAMOND = (s1, s2 = s1) => [[s1, 0, 0, 0], [s2, 0.25, 0.25, 0.25]];
const FCC = (s) => [[s, 0, 0, 0]];
const ROCKSALT = (s1, s2) => [[s1, 0, 0, 0], [s2, 0.5, 0, 0]];

/**
 * Every system lives on an fcc Bravais lattice (ibrav = 2), so one k-path and V = a³/4 serve them all.
 * ref.*: {value, unit, note, src, fromSummary?}
 */
export const SYSTEMS = {
  Si: {
    formula: 'Si', name: 'Silicon', structure: 'diamond', metal: false,
    blurb: 'covalent semiconductor, indirect gap',
    species: { Si: [28.086, 'Si.pz-n-tm_pwlab.1.0.UPF'] }, atoms: DIAMOND('Si'),
    ref: {
      a: { value: 5.431, unit: 'Å', note: '20 °C', src: W('Silicon') },
      B: { value: 97.6, unit: 'GPa', src: W('Silicon'), fromSummary: true },
      gap: { value: 1.12, unit: 'eV', note: 'indirect, 300 K', src: W('Silicon') },
    },
    about: 'The workhorse of electronics. Four sp³ bonds per atom; the conduction-band minimum lies near X.',
  },
  C: {
    formula: 'C', name: 'Diamond', structure: 'diamond', metal: false,
    blurb: 'very stiff, wide gap, hard pseudopotential',
    species: { C: [12.011, 'C.pz-tm_pwlab.1.0.UPF'] }, atoms: DIAMOND('C'),
    ref: {
      a: { value: 3.567, unit: 'Å', note: '300 K', src: W('Lattice_constant') },
      B: { value: 443, unit: 'GPa', note: '4 K (Kittel)', src: W('Bulk_modulus') },
      gap: { value: 5.5, unit: 'eV', note: 'indirect', src: W('Band_gap') },
    },
    about: 'Same structure as Si, but short, strong bonds between first-row atoms. The 2p orbitals have no node, so the pseudopotential is "hard": it needs far more plane waves.',
  },
  Ge: {
    formula: 'Ge', name: 'Germanium', structure: 'diamond', metal: false,
    blurb: 'indirect gap at L',
    species: { Ge: [72.63, 'Ge.pz-n-rrkjus_psl.1.0.0.UPF'] }, atoms: DIAMOND('Ge'),
    ref: {
      a: { value: 5.658, unit: 'Å', note: '20 °C', src: W('Germanium') },
      B: { value: 75, unit: 'GPa', src: W('Germanium') },
      gap: { value: 0.67, unit: 'eV', note: 'indirect, 300 K', src: W('Germanium') },
    },
    about: 'Below silicon in the periodic table: larger, softer, smaller gap; in experiment the conduction-band minimum sits at L. LDA pulls the Γ conduction state down so far that the computed gap closes at Γ: the band-gap problem at its most extreme.',
  },
  GaAs: {
    formula: 'GaAs', name: 'Gallium arsenide', structure: 'zincblende', metal: false,
    blurb: 'polar semiconductor, direct gap',
    species: { Ga: [69.723, 'Ga.pz-dnl-rrkjus_psl.1.0.0.UPF'], As: [74.922, 'As.pz-n-rrkjus_psl.1.0.0.UPF'] }, atoms: DIAMOND('Ga', 'As'),
    ref: {
      a: { value: 5.653, unit: 'Å', src: W('Gallium_arsenide') },
      gap: { value: 1.424, unit: 'eV', note: 'direct, at 300 K; 1.52 eV near 0 K', src: W('Gallium_arsenide') },
    },
    about: 'Isoelectronic with Ge, but the two atoms differ: the bonds are partly ionic. The gap is direct at Γ, which is why GaAs emits light efficiently.',
  },
  Al: {
    formula: 'Al', name: 'Aluminium', structure: 'fcc', metal: true,
    blurb: 'nearly free-electron metal',
    species: { Al: [26.982, 'Al.pz-n-tm_pwlab.1.0.UPF'] }, atoms: FCC('Al'),
    ref: {
      a: { value: 4.046, unit: 'Å', note: '300 K', src: W('Lattice_constant') },
      B: { value: 76, unit: 'GPa', src: W('Aluminium'), fromSummary: true },
    },
    about: 'Three valence electrons per atom in bands that look almost like free-electron parabolas, folded into the Brillouin zone.',
  },
  Cu: {
    formula: 'Cu', name: 'Copper', structure: 'fcc', metal: true,
    blurb: 'd-band metal, ultrasoft pseudopotential',
    species: { Cu: [63.546, 'Cu.pz-dn-rrkjus_psl.1.0.0.UPF'] }, atoms: FCC('Cu'),
    ref: {
      a: { value: 3.615, unit: 'Å', note: '20 °C', src: W('Copper'), fromSummary: true },
      B: { value: 140, unit: 'GPa', src: W('Copper'), fromSummary: true },
    },
    about: 'A filled, narrow 3d band below a free-electron-like s band. The localised 3d orbitals are described with an ultrasoft pseudopotential, which needs a separate, higher cutoff for the density (ecutrho).',
  },
  MgO: {
    formula: 'MgO', name: 'Magnesium oxide', structure: 'rocksalt', metal: false,
    blurb: 'ionic insulator',
    species: { Mg: [24.305, 'Mg.pz-spnl-rrkjus_psl.1.0.0.UPF'], O: [15.999, 'O.pz-n-rrkjus_psl.1.0.0.UPF'] }, atoms: ROCKSALT('Mg', 'O'),
    ref: {
      a: { value: 4.212, unit: 'Å', src: W('Magnesium_oxide') },
      gap: { value: 7.8, unit: 'eV', src: W('Magnesium_oxide') },
    },
    about: 'Mg²⁺ and O²⁻ ions: charge sits on the oxygen. Ionic systems are often harder to bring to self-consistency than covalent ones.',
  },
};
for (const [id, s] of Object.entries(SYSTEMS)) s.id = id;

/** Lattice constant in bohr from the experimental value. */
export const aBohr = (sys) => +(sys.ref.a.value / BOHR_ANG).toFixed(4);

/** Number of valence electrons per cell (from the pseudopotential headers). */
export const nelec = (sys) => sys.atoms.reduce((n, [s]) => n + pp[sys.species[s][1]].zValence, 0);

/** Highest occupied band index for an insulator. */
export const nocc = (sys) => Math.round(nelec(sys) / 2);

/** Cutoffs at a given accuracy level: maximum over the species. `rho` only if it differs from 4 × wfc. */
export function cutoffs(sys, level = 'normal') {
  const list = Object.values(sys.species).map(([, f]) => pp[f]);
  const wfc = Math.max(...list.map((p) => p.cutoffs[level].wfc));
  const ultrasoft = list.some((p) => p.type !== 'NC');
  const rho = ultrasoft ? Math.max(...list.map((p) => p.cutoffs[level].rho), 8 * wfc) : null;
  return { wfc, rho, ultrasoft };
}

/** Plane-wave cutoff for the density that goes with `ecut` for this system (null for norm-conserving). */
export const ecutrhoFor = (sys, ecut) => (cutoffs(sys).ultrasoft ? 8 * ecut : null);

/**
 * pw.x input for a system.
 * opts: calc, ecut, ecutrho, k, a (bohr), beta, nbnd, conv, stress, forces, verbosity, degauss, smearing, kcard
 */
export function pwInput(sys, opts = {}) {
  const c = cutoffs(sys);
  const o = {
    calc: 'scf', ecut: c.wfc, k: sys.metal ? 8 : 4, a: aBohr(sys), conv: '1.0d-8',
    stress: true, forces: true, degauss: 0.02, smearing: 'mv', ...opts,
  };
  const rho = o.ecutrho !== undefined ? o.ecutrho : ecutrhoFor(sys, o.ecut);
  const species = Object.entries(sys.species);
  const control = [`calculation = '${o.calc}'`];
  if (o.stress) control.push('tstress = .true.');
  if (o.forces) control.push('tprnfor = .true.');
  if (o.verbosity) control.push(`verbosity = '${o.verbosity}'`);
  const system = [`ibrav = 2, celldm(1) = ${o.a}`, `nat = ${sys.atoms.length}, ntyp = ${species.length}`,
    `ecutwfc = ${o.ecut}` + (rho ? `, ecutrho = ${rho}` : '')];
  if (o.nbnd) system.push(`nbnd = ${o.nbnd}`);
  if (sys.metal) system.push(`occupations = 'smearing', smearing = '${o.smearing}', degauss = ${o.degauss}`);
  const electrons = [`conv_thr = ${o.conv}`];
  if (o.beta != null) electrons.push(`mixing_beta = ${o.beta}`);
  const shift = sys.metal ? 0 : 1;
  const kcard = o.kcard || `K_POINTS automatic\n  ${o.k} ${o.k} ${o.k}  ${shift} ${shift} ${shift}`;
  return `&control
  ${control.join('\n  ')}
/
&system
  ${system.join('\n  ')}
/
&electrons
  ${electrons.join('\n  ')}
/
ATOMIC_SPECIES
${species.map(([s, [m, f]]) => `  ${s.padEnd(2)}  ${m}  ${f}`).join('\n')}
ATOMIC_POSITIONS (alat)
${sys.atoms.map(([s, x, y, z]) => `  ${s.padEnd(2)}  ${x.toFixed(2)}  ${y.toFixed(2)}  ${z.toFixed(2)}`).join('\n')}
${kcard}
`;
}

export const systemList = (ids) => ids.map((id) => SYSTEMS[id]);

/**
 * The project's norm-conserving files (tools/gen-lda-set.py): valence only, no augmentation charge. Lessons that look at
 * the density itself (lesson 1's maps, ELF) use them: ultrasoft files hide part of the charge in augmentation terms,
 * and the pslibrary Mg keeps its 2s2p semicore shells, which would dominate any density picture of MgO.
 */
export const NC_FILES = { H: 'H.pz-tm_pwlab.1.0.UPF', C: 'C.pz-tm_pwlab.1.0.UPF', N: 'N.pz-tm_pwlab.1.0.UPF', O: 'O.pz-tm_pwlab.1.0.UPF',
  Mg: 'Mg.pz-n-tm_pwlab.1.0.UPF', Al: 'Al.pz-n-tm_pwlab.1.0.UPF', Si: 'Si.pz-n-tm_pwlab.1.0.UPF' };
export const normConserving = (sys) => ({
  ...sys,
  species: Object.fromEntries(Object.entries(sys.species).map(([s, [mass, file]]) => [s, [mass, NC_FILES[s.replace(/\d+$/, '')] || file]])),
});

/**
 * Look up a system id. Composite ids ("Si+Al", used by lessons with several pickers) resolve to
 * { id, parts: [system, ...], formula, name, blurb }.
 */
export function getSystem(id) {
  if (!id) return null;
  if (!id.includes('+')) return SYSTEMS[id];
  const parts = id.split('+').map((x) => SYSTEMS[x]);
  return {
    id, parts,
    formula: parts.map((p) => p.formula).join(' + '),
    name: parts.map((p) => p.name).join(' vs. '),
    blurb: parts.map((p) => p.blurb).join(' · '),
    structure: parts.map((p) => p.structure).join(' / '),
  };
}

/** All composite ids for a list of pickers: [{systems: [...]}, ...] → ['Si+Al', 'Si+Cu', ...]. */
export const combinations = (pickers) => pickers.reduce((acc, p) => acc.flatMap((a) => p.systems.map((s) => (a ? `${a}+${s}` : s))), ['']);

// ------------------------------------------------------------------ molecules
// Isolated molecules in a cubic box (ibrav = 1), Γ point only. `starts` are named starting geometries (Å),
// central atom first. Only the experimental bond angles have verified sources; bond lengths are left out
// until a citable value is available (see docs/PLAN.md).
const molecule = (m) => ({ ...m, molecule: true, structure: 'molecule' });

export const MOLECULES = {
  H2O: molecule({
    formula: 'H₂O', name: 'Water', blurb: 'bent, two lone pairs',
    species: { O: [15.999, 'O.pz-n-rrkjus_psl.1.0.0.UPF'], H: [1.008, 'H.pz-rrkjus_psl.1.0.0.UPF'] },
    starts: {
      'stretched & bent': [['O', 0, 0, 0], ['H', 1.05, 0, 0], ['H', -0.18, 1.0, 0]],
      compressed: [['O', 0, 0, 0], ['H', 0.85, 0, 0], ['H', -0.25, 0.82, 0]],
      'almost linear': [['O', 0, 0, 0], ['H', 0.97, 0, 0], ['H', -0.96, 0.12, 0]],
      'exactly linear': [['O', 0, 0, 0], ['H', 0.97, 0, 0], ['H', -0.97, 0, 0]],
    },
    ref: { angle: { value: 104.48, unit: '°', note: 'gas phase', src: W('Properties_of_water') } },
    about: 'Four electron pairs around the oxygen: two bonds and two lone pairs. The lone pairs push the hydrogens closer than the tetrahedral 109.5°.',
  }),
  NH3: molecule({
    formula: 'NH₃', name: 'Ammonia', blurb: 'trigonal pyramid, one lone pair',
    species: { N: [14.007, 'N.pz-n-rrkjus_psl.1.0.0.UPF'], H: [1.008, 'H.pz-rrkjus_psl.1.0.0.UPF'] },
    starts: {
      'distorted pyramid': [['N', 0, 0, 0], ['H', 1.05, 0, -0.30], ['H', -0.52, 0.91, -0.30], ['H', -0.52, -0.91, -0.30]],
      flattened: [['N', 0, 0, 0], ['H', 1.00, 0, -0.10], ['H', -0.50, 0.87, -0.10], ['H', -0.50, -0.87, -0.10]],
      'exactly planar': [['N', 0, 0, 0], ['H', 1.00, 0, 0], ['H', -0.50, 0.866025, 0], ['H', -0.50, -0.866025, 0]],
    },
    ref: { angle: { value: 106.7, unit: '°', src: W('Ammonia') } },
    about: 'One lone pair on the nitrogen makes a pyramid. The planar molecule is the top of the barrier for the "umbrella" inversion that ammonia masers exploit.',
  }),
  CH4: molecule({
    formula: 'CH₄', name: 'Methane', blurb: 'tetrahedral, no lone pairs',
    species: { C: [12.011, 'C.pz-n-rrkjus_psl.1.0.0.UPF'], H: [1.008, 'H.pz-rrkjus_psl.1.0.0.UPF'] },
    starts: {
      distorted: [['C', 0, 0, 0], ['H', 0.70, 0.70, 0.70], ['H', -0.60, -0.60, 0.60], ['H', -0.65, 0.65, -0.65], ['H', 0.62, -0.62, -0.62]],
      squashed: [['C', 0, 0, 0], ['H', 0.75, 0.75, 0.62], ['H', -0.75, -0.75, 0.62], ['H', -0.75, 0.75, -0.62], ['H', 0.75, -0.75, -0.62]],
    },
    ref: { angle: { value: 109.47, unit: '°', note: 'exact for a regular tetrahedron, arccos(−1/3)' } },
    about: 'Four equivalent bonds and no lone pairs: the angle between any two C–H bonds is fixed by symmetry.',
  }),
};
for (const [id, m] of Object.entries(MOLECULES)) { m.id = id; SYSTEMS[id] = m; }

/** pw.x relax input for a molecule in a cubic box. */
export function moleculeInput(mol, { ecut = 25, start, box = 12.0, calc = 'relax' } = {}) {
  const atoms = mol.starts[start] || Object.values(mol.starts)[0];
  const species = Object.entries(mol.species);
  return `&control
  calculation = '${calc}'
  forc_conv_thr = 1.0d-3
/
&system
  ibrav = 1, celldm(1) = ${box}
  nat = ${atoms.length}, ntyp = ${species.length}
  ecutwfc = ${ecut}, ecutrho = ${ecut * 8}
  assume_isolated = 'mt'
/
&electrons
  conv_thr = 1.0d-8
/
&ions
/
ATOMIC_SPECIES
${species.map(([s, [m, f]]) => `  ${s.padEnd(2)}  ${m}  ${f}`).join('\n')}
ATOMIC_POSITIONS (angstrom)
${atoms.map(([s, ...p]) => `  ${s.padEnd(2)}  ${p.map((c) => c.toFixed(4).padStart(8)).join('  ')}`).join('\n')}
K_POINTS gamma
`;
}

/** Mean bond length to the hydrogens and mean H–X–H angle; the central atom is the first one. */
export function moleculeGeometry(st) {
  const [c, ...hs] = st.atoms.map((a) => [a.x, a.y, a.z]);
  const v = hs.map((h) => h.map((x, i) => x - c[i]));
  const len = (a) => Math.hypot(...a);
  const angles = [];
  for (let i = 0; i < v.length; i++)
    for (let j = i + 1; j < v.length; j++)
      angles.push((Math.acos(v[i].reduce((s, x, k) => s + x * v[j][k], 0) / (len(v[i]) * len(v[j]))) * 180) / Math.PI);
  return { bond: v.reduce((s, a) => s + len(a), 0) / v.length, angle: angles.reduce((a, b) => a + b, 0) / angles.length };
}
