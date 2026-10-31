// Crystal prototypes for the guided builder.
// cell(p): lattice vectors in units of a, matching QE's ibrav conventions (so pw.x finds the full symmetry).
// sites(p): [slot, x, y, z] in `coords` units (alat = Cartesian in units of a, crystal = fractional).
// aFromNN(d, p): lattice constant from the nearest-neighbour distance d (used for the starting guess).
const s3 = Math.sqrt(3);
const FCC = () => [[-0.5, 0, 0.5], [0, 0.5, 0.5], [-0.5, 0.5, 0]];
const BCC = () => [[0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, -0.5, 0.5]];
const SC = () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const HEX = (p) => [[1, 0, 0], [-0.5, s3 / 2, 0], [0, 0, p.ca]];

export const PROTOTYPES = [
  { id: 'fcc', name: 'fcc', group: 'Elements', slots: ['X'], ibrav: 2, cell: FCC, coords: 'alat',
    sites: () => [['X', 0, 0, 0]], aFromNN: (d) => d * Math.SQRT2, example: ['Al'] },
  { id: 'bcc', name: 'bcc', group: 'Elements', slots: ['X'], ibrav: 3, cell: BCC, coords: 'alat',
    sites: () => [['X', 0, 0, 0]], aFromNN: (d) => (2 * d) / s3, example: ['Fe'] },
  { id: 'sc', name: 'simple cubic', group: 'Elements', slots: ['X'], ibrav: 1, cell: SC, coords: 'alat',
    sites: () => [['X', 0, 0, 0]], aFromNN: (d) => d, example: ['Al'] },
  { id: 'hcp', name: 'hcp', group: 'Elements', slots: ['X'], ibrav: 4, cell: HEX, coords: 'crystal', params: { ca: 1.633 },
    sites: () => [['X', 1 / 3, 2 / 3, 0.25], ['X', 2 / 3, 1 / 3, 0.75]], aFromNN: (d) => d, example: ['Mg'] },
  { id: 'diamond', name: 'diamond', group: 'Elements', slots: ['X'], ibrav: 2, cell: FCC, coords: 'alat',
    sites: () => [['X', 0, 0, 0], ['X', 0.25, 0.25, 0.25]], aFromNN: (d) => (4 * d) / s3, example: ['Si'] },
  { id: 'zincblende', name: 'zincblende', group: 'Binary', slots: ['A', 'B'], ibrav: 2, cell: FCC, coords: 'alat',
    sites: () => [['A', 0, 0, 0], ['B', 0.25, 0.25, 0.25]], aFromNN: (d) => (4 * d) / s3, example: ['Ga', 'As'] },
  { id: 'rocksalt', name: 'rocksalt', group: 'Binary', slots: ['A', 'B'], ibrav: 2, cell: FCC, coords: 'alat',
    sites: () => [['A', 0, 0, 0], ['B', 0.5, 0, 0]], aFromNN: (d) => 2 * d, example: ['Mg', 'O'] },
  { id: 'cscl', name: 'CsCl', group: 'Binary', slots: ['A', 'B'], ibrav: 1, cell: SC, coords: 'alat',
    sites: () => [['A', 0, 0, 0], ['B', 0.5, 0.5, 0.5]], aFromNN: (d) => (2 * d) / s3, example: ['Cs', 'Cl'] },
  { id: 'wurtzite', name: 'wurtzite', group: 'Binary', slots: ['A', 'B'], ibrav: 4, cell: HEX, coords: 'crystal', params: { ca: 1.633, u: 0.375 },
    sites: (p) => [['A', 1 / 3, 2 / 3, 0], ['A', 2 / 3, 1 / 3, 0.5], ['B', 1 / 3, 2 / 3, p.u], ['B', 2 / 3, 1 / 3, 0.5 + p.u]],
    aFromNN: (d, p) => d / (p.u * p.ca), example: ['Ga', 'N'] },
  { id: 'perovskite', name: 'cubic perovskite', group: 'Ternary', slots: ['A', 'B', 'X'], ibrav: 1, cell: SC, coords: 'alat',
    sites: () => [['A', 0.5, 0.5, 0.5], ['B', 0, 0, 0], ['X', 0.5, 0, 0], ['X', 0, 0.5, 0], ['X', 0, 0, 0.5]],
    aFromNN: (d) => 2 * d, nnPair: ['B', 'X'], example: ['Sr', 'Ti', 'O'] },
  // 2D: a honeycomb layer with ~15 Å of vacuum along z; k-grid n×n×1
  { id: 'honeycomb', name: 'honeycomb layer', group: '2D', slots: ['A', 'B'], ibrav: 4, cell: HEX, coords: 'crystal', twoD: true,
    params: { vacuum: 15 }, sites: () => [['A', 1 / 3, 2 / 3, 0], ['B', 2 / 3, 1 / 3, 0]], aFromNN: (d) => d * s3, example: ['C', 'C'] },
];

export const prototypeById = (id) => PROTOTYPES.find((p) => p.id === id);

/** Molecules for the builder: the lesson molecules (with named starts) plus a few small ones (starting geometries only). */
export const EXTRA_MOLECULES = {
  H2: { formula: 'H₂', name: 'Hydrogen', atoms: [['H', 0, 0, 0], ['H', 0.74, 0, 0]] },
  N2: { formula: 'N₂', name: 'Nitrogen', atoms: [['N', 0, 0, 0], ['N', 1.10, 0, 0]] },
  O2: { formula: 'O₂', name: 'Oxygen', atoms: [['O', 0, 0, 0], ['O', 1.21, 0, 0]], magnetic: true },
  CO: { formula: 'CO', name: 'Carbon monoxide', atoms: [['C', 0, 0, 0], ['O', 1.13, 0, 0]] },
  CO2: { formula: 'CO₂', name: 'Carbon dioxide', atoms: [['C', 0, 0, 0], ['O', 1.16, 0, 0], ['O', -1.16, 0, 0]] },
};
