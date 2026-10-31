// Acceptance windows for e2e/run-lessons.mjs: slot -> { tile label: [min, max] }, plus `secs` (wall-clock budget).
// Windows bracket the expected LDA physics with some slack; they are regression checks, not
// statements about experiment (see web/src/systems/index.js for the reference values).
const budget = { secs: [0, 30] };
// scf → nscf → projwfc.x → bands → projwfc.x (first use also downloads projwfc.wasm)
const bandsBudget = { secs: [0, 40] };

export const EXPECT = {
  'scf/Si': { ...budget, 'SCF iterations': [3, 12] },
  'scf/C': { ...budget, 'SCF iterations': [3, 12] },
  'scf/Al': { ...budget, 'SCF iterations': [3, 12], 'Fermi energy': [6, 10] },
  'scf/MgO': { ...budget, 'SCF iterations': [5, 30] },

  'cutoff/Si': { ...budget, 'Energy converged at': [20, 32] },
  'cutoff/C': { ...budget, 'Energy converged at': [80, 100] },
  'cutoff/Al': { ...budget, 'Energy converged at': [16, 24] },
  'cutoff/Cu': { ...budget, 'Energy converged at': [20, 30] },

  'eos/Si': { ...budget, 'Lattice constant a₀': [5.36, 5.44], 'Bulk modulus B₀': [85, 115] },
  'eos/C': { ...budget, 'Lattice constant a₀': [3.50, 3.57], 'Bulk modulus B₀': [420, 500] },
  'eos/Ge': { ...budget, 'Lattice constant a₀': [5.55, 5.67], 'Bulk modulus B₀': [60, 85] },
  'eos/GaAs': { ...budget, 'Lattice constant a₀': [5.50, 5.62], 'Bulk modulus B₀': [65, 90] },
  'eos/Al': { ...budget, 'Lattice constant a₀': [3.92, 4.05], 'Bulk modulus B₀': [65, 95] },
  'eos/Cu': { ...budget, 'Lattice constant a₀': [3.50, 3.62], 'Bulk modulus B₀': [140, 200] },
  'eos/MgO': { ...budget, 'Lattice constant a₀': [4.13, 4.25], 'Bulk modulus B₀': [140, 190] },

  // LDA vs PBE with pslibrary twins; native pw.x (7 volumes ±4%): Si 5.403 / 5.470 Å, C 3.536 / 3.573 Å, Al 3.986 / 4.042 Å
  'xc/Si': { secs: [0, 60], 'a₀ LDA': [5.38, 5.42], 'a₀ PBE': [5.45, 5.49], 'B₀ LDA': [88, 104], 'B₀ PBE': [80, 96] },
  'xc/C': { secs: [0, 60], 'a₀ LDA': [3.52, 3.55], 'a₀ PBE': [3.56, 3.59], 'B₀ LDA': [440, 495], 'B₀ PBE': [405, 460] },
  'xc/Al': { secs: [0, 60], 'a₀ LDA': [3.96, 4.01], 'a₀ PBE': [4.02, 4.07], 'B₀ LDA': [70, 100], 'B₀ PBE': [65, 95] },

  // ld1.x → pw.x; native: Si 2.0/2.2 bohr → 30 Ry, C 1.3/1.4 → 80 Ry, Al 2.2/2.4 → 25 Ry (1 mRy/atom)
  'pseudo/Si': { secs: [0, 60], 'Cutoff for 1 mRy/atom': [25, 35], 'Transferability': [1, 5] },
  'pseudo/C': { secs: [0, 60], 'Cutoff for 1 mRy/atom': [60, 100], 'Transferability': [5, 15] },
  'pseudo/Al': { secs: [0, 60], 'Cutoff for 1 mRy/atom': [20, 30], 'Transferability': [0, 5] },

  // the gap label itself encodes direct vs indirect: a wrong type makes the tile missing → fail
  'bands/Si': { ...bandsBudget, 'Indirect gap': [0.40, 0.65], 'Electrons in valence bands': [7.95, 8.05] },
  'bands/Ge': { ...bandsBudget, 'Indirect gap': [0.20, 0.55], 'Electrons in valence bands': [7.95, 8.05] },
  'bands/GaAs': { ...bandsBudget, 'Direct gap': [0.70, 1.10], 'Electrons in valence bands': [7.95, 8.05] },
  'bands/C': { ...bandsBudget, 'Indirect gap': [3.80, 4.30], 'Electrons in valence bands': [7.95, 8.05] },
  // free-electron DOS at E_F for Al: 3 n / (2 E_F) ≈ 0.39 states/eV/cell
  'bands/Al': { ...bandsBudget, 'Occupied bandwidth': [10.5, 11.6], 'Electrons below E_F': [2.95, 3.05], 'DOS at E_F': [0.25, 0.55] },

  // k-points: insulators converge by 3³–4³, metals need ≥ 8³ (Al erratic, Cu slow)
  ...Object.fromEntries(['Si', 'C', 'MgO'].flatMap((i) => ['Al', 'Cu'].map((m) => [`kpoints/${i}+${m}`, {
    secs: [0, 60], [`${i}: 1 mRy/atom at`]: [2, 4], [`${m}: 1 mRy/atom at`]: m === 'Al' ? [8, 16] : [10, 16],
  }]))),

  'relax/H2O': { ...budget, 'O–H bond': [0.95, 1.00], 'H–O–H angle': [102, 108] },
  'relax/NH3': { ...budget, 'N–H bond': [1.00, 1.06], 'H–N–H angle': [105, 110] },
  'relax/CH4': { ...budget, 'C–H bond': [1.08, 1.13], 'H–C–H angle': [109.3, 109.6] },
  sandbox: { secs: [0, 10] },

  // M6 lessons (LDA; windows from the feasibility runs in scratch/m6)
  'magnetism/Fe': { secs: [0, 60], 'Magnetic moment': [2.0, 2.6], 'E(FM) − E(non-magnetic)': [-700, -300] },
  'magnetism/Ni': { secs: [0, 60], 'Magnetic moment': [0.5, 0.9], 'E(FM) − E(non-magnetic)': [-150, -20] },
  'magnetism/O2': { ...budget, 'E(singlet) − E(triplet)': [0.6, 1.2] },
  'md/H2O': { secs: [0, 40], 'Conserved-energy drift': [0, 30] },
  'md/CO': { secs: [0, 40], 'Conserved-energy drift': [0, 30], 'Frequency from MD': [1700, 2600] },
  'vibrations/H2O': { secs: [0, 60], Vibrations: [1350, 1650], 'Highest frequency': [100, 120] },
  'vibrations/CO': { ...budget, Vibrations: [1950, 2350] },
  'vibrations/Si': { ...budget, 'Optical phonon at Γ': [450, 560] },
  'vibrations/C': { secs: [0, 45], 'Optical phonon at Γ': [1150, 1400] },   // 6 runs at the converged 90 Ry
  'twod/graphene': { secs: [0, 60], 'Gap at K': [0, 0.05], 'Fermi velocity': [0.7, 1.1] },
  'twod/hBN': { secs: [0, 60], 'Gap at K': [4.2, 5.2] },
};
