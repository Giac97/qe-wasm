// pw.x input decks for the systems in systems/extra.js (non-fcc crystals, 2D layers, molecules).
// Masses are written as 0.0: pw.x then uses its internal standard atomic weights.
const BOHR = 0.529177210903;

const block = (lines) => lines.filter(Boolean).join('\n  ');

/**
 * Crystal from sys.lattice ({ibrav, a (Å)}) and sys.atoms (crystal coordinates for ibrav 4, alat otherwise).
 * o: {ecut, ecutrho, k: n | [n1,n2,n3], shift, calc, control: [], system: [], electrons: [], vacuum (Å, ibrav 4),
 *     positions: [{s, x, y, z}] in Å (overrides sys.atoms)}
 */
export function crystalDeck(sys, o) {
  const { ibrav, a } = sys.lattice;
  const k = Array.isArray(o.k) ? o.k : [o.k, o.k, ibrav === 4 ? 1 : o.k];
  const shift = o.shift ?? 0;
  const species = Object.entries(sys.species);
  const system = [
    `ibrav = ${ibrav}, celldm(1) = ${(a / BOHR).toFixed(4)}` + (ibrav === 4 ? `, celldm(3) = ${((o.vacuum ?? 12) / a).toFixed(4)}` : ''),
    `nat = ${(o.positions || sys.atoms).length}, ntyp = ${species.length}`,
    `ecutwfc = ${o.ecut}` + (o.ecutrho ? `, ecutrho = ${o.ecutrho}` : ''),
    ...(o.system || []),
  ];
  const pos = o.positions
    ? 'ATOMIC_POSITIONS (angstrom)\n' + o.positions.map((p) => `  ${p.s.padEnd(2)}  ${[p.x, p.y, p.z].map((x) => x.toFixed(6).padStart(11)).join('  ')}`).join('\n')
    : `ATOMIC_POSITIONS (${ibrav === 4 ? 'crystal' : 'alat'})\n` + sys.atoms.map(([s, ...c]) => `  ${s.padEnd(2)}  ${c.map((x) => x.toFixed(6).padStart(10)).join('  ')}`).join('\n');
  return `&control
  ${block([`calculation = '${o.calc || 'scf'}'`, ...(o.control || [])])}
/
&system
  ${block(system)}
/
&electrons
  ${block([`conv_thr = ${o.conv || '1.0d-8'}`, ...(o.electrons || [])])}
/
ATOMIC_SPECIES
${species.map(([s, f]) => `  ${s.padEnd(2)}  0.0  ${Array.isArray(f) ? f[1] : f}`).join('\n')}
${pos}
${o.kcard || `K_POINTS automatic\n  ${k.join(' ')}  ${shift} ${shift} ${ibrav === 4 ? 0 : shift}`}
`;
}

/**
 * Molecule in a cubic box (Martyna–Tuckerman unless o.isolated says otherwise), Γ only. atoms: [[s, x, y, z]] or [{s, x, y, z}] in Å.
 * o: {ecut, box (bohr), isolated, calc, control: [], system: [], electrons: [], ions: [], conv}
 */
export function moleculeDeck(mol, atoms, o = {}) {
  const ecut = o.ecut ?? 25;
  const species = Object.entries(mol.species);
  const at = atoms.map((a) => (Array.isArray(a) ? a : [a.s, a.x, a.y, a.z]));
  const needsIons = ['relax', 'md', 'vc-relax'].includes(o.calc);
  return `&control
  ${block([`calculation = '${o.calc || 'scf'}'`, 'tprnfor = .true.', ...(o.control || [])])}
/
&system
  ${block([`ibrav = 1, celldm(1) = ${(o.box ?? 12).toFixed(1)}`, `nat = ${at.length}, ntyp = ${species.length}`,
    `ecutwfc = ${ecut}, ecutrho = ${ecut * 8}`, `assume_isolated = '${o.isolated ?? 'mt'}'`, ...(o.system || [])])}
/
&electrons
  ${block([`conv_thr = ${o.conv || '1.0d-8'}`, ...(o.electrons || [])])}
/
${needsIons ? `&ions\n  ${block(o.ions || [])}\n/\n` : ''}ATOMIC_SPECIES
${species.map(([s, f]) => `  ${s.padEnd(2)}  0.0  ${Array.isArray(f) ? f[1] : f}`).join('\n')}
ATOMIC_POSITIONS (angstrom)
${at.map(([s, ...p]) => `  ${s.padEnd(2)}  ${p.map((c) => c.toFixed(6).padStart(11)).join('  ')}`).join('\n')}
K_POINTS gamma
`;
}
