import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importStructure, detectFormat, symop } from '../src/sandbox/importers.js';

const XYZ = `3
water
O   0.000  0.000  0.000
H   0.757  0.586  0.000
H  -0.757  0.586  0.000
`;

const POSCAR = `Si diamond
5.431
  0.0 0.5 0.5
  0.5 0.0 0.5
  0.5 0.5 0.0
Si
2
Direct
  0.00 0.00 0.00
  0.25 0.25 0.25
`;

// rutile TiO2, space group P4_2/mnm: Ti on 2a, O on 4f (x, x, 0) → 2 Ti + 4 O per cell
const CIF = `data_rutile
_chemical_formula_sum 'O2 Ti'
_cell_length_a 4.594(1)
_cell_length_b 4.594
_cell_length_c 2.959
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
loop_
_symmetry_equiv_pos_as_xyz
'x, y, z'
'-x, -y, z'
'-y+1/2, x+1/2, z+1/2'
'y+1/2, -x+1/2, z+1/2'
'-x+1/2, y+1/2, -z+1/2'
'x+1/2, -y+1/2, -z+1/2'
'y, x, -z'
'-y, -x, -z'
'-x, -y, -z'
'x, y, -z'
'y+1/2, -x+1/2, -z+1/2'
'-y+1/2, x+1/2, -z+1/2'
'x+1/2, -y+1/2, z+1/2'
'-x+1/2, y+1/2, z+1/2'
'-y, -x, z'
'y, x, z'
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Ti1 Ti 0.0 0.0 0.0
O1 O 0.3048 0.3048 0.0
`;

test('format detection', () => {
  assert.equal(detectFormat(XYZ), 'xyz');
  assert.equal(detectFormat(POSCAR, 'POSCAR'), 'poscar');
  assert.equal(detectFormat(CIF), 'cif');
});

test('XYZ → isolated molecule', () => {
  const m = importStructure(XYZ, 'water.xyz');
  assert.equal(m.periodic, false);
  assert.deepEqual(m.atoms.map((a) => a.s), ['O', 'H', 'H']);
});

test('POSCAR: direct coordinates → Cartesian with the scale factor', () => {
  const s = importStructure(POSCAR, 'POSCAR');
  assert.equal(s.atoms.length, 2);
  const a = s.atoms[1];
  for (const v of [a.x, a.y, a.z]) assert.ok(Math.abs(v - 5.431 / 4) < 1e-9);
  assert.ok(Math.abs(s.cell[0][1] - 2.7155) < 1e-9);
});

test('CIF: symmetry expansion of rutile gives 2 Ti + 4 O, uncertainties stripped', () => {
  const s = importStructure(CIF, 'rutile.cif');
  const n = (el) => s.atoms.filter((a) => a.s === el).length;
  assert.equal(n('Ti'), 2);
  assert.equal(n('O'), 4);
  assert.ok(Math.abs(s.cell[0][0] - 4.594) < 1e-9);
  assert.ok(Math.abs(s.cell[2][2] - 2.959) < 1e-9);
});

test('symmetry operation parsing', () => {
  const f = symop('-y+1/2, x+1/2, z+1/2');
  assert.deepEqual(f([0.1, 0.2, 0.3]).map((x) => +x.toFixed(10)), [0.3, 0.6, 0.8]);
});
