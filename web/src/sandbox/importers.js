// Structure importers for the guided builder: XYZ, POSCAR/CONTCAR (VASP 5) and CIF.
// Result: {name, periodic, cell: [[ax,ay,az],[bx..],[cx..]] (Å) | null, atoms: [{s, x, y, z}] (Cartesian Å)}.
import { elementOf } from '../qe/elements.js';

const num = (s) => parseFloat(String(s).replace(/\(\d+\)$/, ''));   // CIF uncertainties: 5.431(2)
const frac2cart = (f, cell) => [0, 1, 2].map((d) => f[0] * cell[0][d] + f[1] * cell[1][d] + f[2] * cell[2][d]);

export function detectFormat(text, filename = '') {
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'cif' || /^\s*(data_|_cell_length_a)/m.test(text)) return 'cif';
  if (ext === 'xyz' || /^\s*\d+\s*\n.*\n\s*[A-Z][a-z]?\s+-?\d/.test(text)) return 'xyz';
  if (/poscar|contcar|vasp/i.test(filename) || ext === 'vasp') return 'poscar';
  return /^\s*[-\d.]+\s*$/m.test(text.split('\n')[1] || '') ? 'poscar' : null;
}

export function importStructure(text, filename = '') {
  const fmt = detectFormat(text, filename);
  filename ||= 'pasted structure';
  if (fmt === 'xyz') return parseXYZ(text, filename);
  if (fmt === 'poscar') return parsePOSCAR(text, filename);
  if (fmt === 'cif') return parseCIF(text, filename);
  throw new Error('Unrecognised format: use .xyz, POSCAR/CONTCAR or .cif');
}

// ------------------------------------------------------------------- XYZ

export function parseXYZ(text, filename = 'molecule') {
  const lines = text.split(/\r?\n/);
  const n = parseInt(lines[0], 10);
  if (!(n > 0)) throw new Error('XYZ: first line must be the number of atoms');
  const atoms = lines.slice(2, 2 + n).map((l, i) => {
    const f = l.trim().split(/\s+/);
    if (f.length < 4) throw new Error(`XYZ: line ${i + 3} needs "element x y z"`);
    return { s: elementOf(f[0]), x: num(f[1]), y: num(f[2]), z: num(f[3]) };
  });
  return { name: lines[1]?.trim() || filename, periodic: false, cell: null, atoms };
}

// ------------------------------------------------------------- POSCAR

export function parsePOSCAR(text, filename = 'POSCAR') {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let scale = num(lines[1]);
  let cell = [2, 3, 4].map((i) => lines[i].split(/\s+/).slice(0, 3).map(num));
  if (scale < 0) {   // negative scale = target volume
    const v = Math.abs(det(cell));
    scale = Math.cbrt(-scale / v);
  }
  cell = cell.map((r) => r.map((x) => x * scale));
  let i = 5;
  if (/^\d/.test(lines[i])) throw new Error('POSCAR: element names are missing (VASP 4 format); add them on line 6');
  const names = lines[i++].split(/\s+/);
  const counts = lines[i++].split(/\s+/).map(Number);
  if (/^s/i.test(lines[i])) i++;                                  // Selective dynamics
  const cartesian = /^[ck]/i.test(lines[i++]);                    // Cartesian / Kartesian vs Direct
  const atoms = [];
  names.forEach((name, t) => {
    for (let k = 0; k < counts[t]; k++) {
      const p = lines[i++].split(/\s+/).slice(0, 3).map(num);
      const c = cartesian ? p.map((x) => x * scale) : frac2cart(p, cell);
      atoms.push({ s: elementOf(name), x: c[0], y: c[1], z: c[2] });
    }
  });
  return { name: lines[0] || filename, periodic: true, cell, atoms };
}

// ------------------------------------------------------------------- CIF

/** Cell vectors from lengths (Å) and angles (degrees): a along x, b in the xy plane. */
export function cellFromParameters(a, b, c, alpha, beta, gamma) {
  const r = Math.PI / 180;
  const [ca, cb, cg, sg] = [Math.cos(alpha * r), Math.cos(beta * r), Math.cos(gamma * r), Math.sin(gamma * r)];
  const cx = c * cb, cy = (c * (ca - cb * cg)) / sg;
  return [[a, 0, 0], [b * cg, b * sg, 0], [cx, cy, Math.sqrt(Math.max(c * c - cx * cx - cy * cy, 0))]];
}

/** Tokenise a CIF, keeping quoted strings together. */
function tokens(line) {
  return [...line.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

function parseLoops(text) {
  const lines = text.split(/\r?\n/);
  const values = {}, loops = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^loop_/i.test(t)) {
      const keys = [];
      while (++i < lines.length && /^_/.test(lines[i].trim())) keys.push(lines[i].trim().split(/\s+/)[0].toLowerCase());
      const rows = [];
      let row = [];
      for (; i < lines.length; i++) {
        const u = lines[i].trim();
        if (!u || u.startsWith('#')) { if (row.length === 0 && rows.length) break; continue; }
        if (/^(loop_|_|data_)/i.test(u)) { i--; break; }
        row.push(...tokens(u));
        while (row.length >= keys.length) { rows.push(row.slice(0, keys.length)); row = row.slice(keys.length); }
      }
      loops.push({ keys, rows });
    } else if (/^_/.test(t)) {
      const [k, ...v] = tokens(t);
      values[k.toLowerCase()] = v.join(' ');
    }
  }
  return { values, loops };
}

/** Parse one symmetry operation such as "-y+1/2, x+1/2, z+1/2" into a function on fractional coordinates. */
export function symop(op) {
  const parts = op.toLowerCase().replace(/\s/g, '').split(',');
  if (parts.length !== 3) throw new Error(`CIF: bad symmetry operation "${op}"`);
  const terms = parts.map((p) => {
    const t = { x: 0, y: 0, z: 0, c: 0 };
    for (const m of p.matchAll(/([+-]?)(\d*\.?\d*(?:\/\d+)?)\*?([xyz]?)/g)) {
      if (!m[0]) continue;
      const sign = m[1] === '-' ? -1 : 1;
      if (m[3]) t[m[3]] += sign * (m[2] ? evalFrac(m[2]) : 1);
      else if (m[2]) t.c += sign * evalFrac(m[2]);
    }
    return t;
  });
  return ([x, y, z]) => terms.map((t) => t.x * x + t.y * y + t.z * z + t.c);
}
const evalFrac = (s) => (s.includes('/') ? s.split('/').map(Number).reduce((a, b) => a / b) : Number(s));

export function parseCIF(text, filename = 'structure.cif') {
  const { values, loops } = parseLoops(text);
  const need = ['_cell_length_a', '_cell_length_b', '_cell_length_c', '_cell_angle_alpha', '_cell_angle_beta', '_cell_angle_gamma'];
  for (const k of need) if (!(k in values)) throw new Error(`CIF: ${k} is missing`);
  const cell = cellFromParameters(...need.map((k) => num(values[k])));
  const site = loops.find((l) => l.keys.includes('_atom_site_fract_x'));
  if (!site) throw new Error('CIF: no _atom_site_fract_x loop (only fractional coordinates are supported)');
  const col = (k) => site.keys.indexOf(k);
  const [ix, iy, iz] = ['_atom_site_fract_x', '_atom_site_fract_y', '_atom_site_fract_z'].map(col);
  const itype = col('_atom_site_type_symbol') >= 0 ? col('_atom_site_type_symbol') : col('_atom_site_label');
  const ops = loops.find((l) => l.keys.some((k) => /_symmetry_equiv_pos_as_xyz|_space_group_symop_operation_xyz/.test(k)));
  const opCol = ops ? ops.keys.findIndex((k) => /as_xyz|operation_xyz/.test(k)) : -1;
  const fns = ops ? ops.rows.map((r) => symop(r[opCol])) : [symop('x,y,z')];

  // apply every operation, wrap into [0, 1), drop duplicates (periodic distance < 1e-3 in fractional units)
  const out = [];
  const wrap = (v) => v.map((x) => ((x % 1) + 1) % 1);
  for (const r of site.rows) {
    const s = elementOf(r[itype].replace(/[^A-Za-z].*$/, ''));
    const f0 = [num(r[ix]), num(r[iy]), num(r[iz])];
    for (const fn of fns) {
      const f = wrap(fn(f0));
      const dup = out.some((o) => o.s === s && o.f.every((x, d) => { const dx = Math.abs(x - f[d]); return Math.min(dx, 1 - dx) < 1e-3; }));
      if (!dup) out.push({ s, f });
    }
  }
  const atoms = out.map(({ s, f }) => { const c = frac2cart(f, cell); return { s, x: c[0], y: c[1], z: c[2] }; });
  return { name: values._chemical_formula_sum || values._chemical_name_systematic || filename, periodic: true, cell, atoms };
}

function det(m) {
  return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
}
