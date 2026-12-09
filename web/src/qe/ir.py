#!/usr/bin/env python3
"""Infrared spectrum of a molecule from finite differences, as Plane-Wave Lab computes it (web/src/qe/ir.js).

Reads the displaced pw.x runs of this calculation: inputs/NN_*.in (positions) and DIR/NN_*.out (forces, Makov-Payne
dipole, masses). Each pair of consecutive scf inputs is one displacement +delta / -delta of one atom along one axis.
Force constants and Born effective charges by central differences; the atom left out follows from the sum rules,
the z displacements of a linear molecule along x from its y ones (90 degree rotation). Then the normal modes and their
IR intensities. If DIR/dfpt/dynmat.stdout exists (relaxation at a higher cutoff, ph.x + dynmat.x, written by run.sh),
its modes are listed alongside, with the charge sum rule of ph.x's Born charges (sum over atoms, should be 0) as a check.

usage: python3 ir.py [DIR]     DIR = native (default, written by run.sh) or outputs (what the app printed)
needs numpy. Writes DIR/ir-modes.csv and DIR/ir-spectrum.csv (Lorentzian, FWHM 20 cm-1).
"""
import csv
import glob
import math
import os
import re
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
BOHR = 0.529177210903            # Angstrom
DEBYE_EBOHR = 0.393430307        # 1 D in e*bohr
E_DA = 4.80320471                # 1 e = 4.8032 D/Angstrom
RY_J, BOHR_M, AMU_KG, C_CM = 2.1798723611035e-18, 5.29177210903e-11, 1.66053906660e-27, 2.99792458e10
NA, EPS0, C, DEBYE, AMU = 6.02214076e23, 8.8541878128e-12, 299792458.0, 3.33564095e-30, 1.66053906660e-27
KM_MOL = NA / (12 * EPS0 * C ** 2) * (DEBYE / 1e-10) ** 2 / AMU / 1000   # (D/A)^2/amu -> km/mol, ~42.26


def read_input(path):
    text = open(path).read()
    calc = re.search(r"calculation\s*=\s*'(\w+)'", text)
    m = re.search(r'ATOMIC_POSITIONS\s*\(?\s*(\w+)\s*\)?\s*\n(.*?)(?:\n\s*\n|\nK_POINTS|\Z)', text, re.S | re.I)
    if not m or m.group(1).lower() != 'angstrom':
        raise SystemExit(f'{path}: expected ATOMIC_POSITIONS (angstrom)')
    rows = [l.split() for l in m.group(2).splitlines() if l.strip() and not l.strip().startswith('!')]
    return (calc.group(1) if calc else 'scf'), [r[0] for r in rows], np.array([[float(x) for x in r[1:4]] for r in rows])


def read_output(path):
    text = open(path).read()
    blocks = re.findall(r'Forces acting on atoms.*?\n\n(.*?)\n\n', text, re.S)
    if not blocks:
        raise SystemExit(f'{path}: no forces (did the run finish?)')
    forces = np.array([[float(x) for x in l.split('=')[1].split()] for l in blocks[-1].splitlines() if 'force =' in l])
    dip = re.findall(r'Total\s+\S+\s+\S+\s+\S+ au \(Ha\),\s+(\S+)\s+(\S+)\s+(\S+) Debye', text)
    if not dip:
        raise SystemExit(f"{path}: no dipole moment (needs assume_isolated = 'makov-payne')")
    masses = dict(re.findall(r'^\s+(\S+)\s+\d+\.\d+\s+(\d+\.\d+)\s+\S+\s*\(\s*\d+\.\d+\)\s*$', text, re.M))
    return forces, np.array([float(x) for x in dip[-1]]), {k: float(v) for k, v in masses.items()}


def analyse(outdir):
    steps = sorted(glob.glob(os.path.join(HERE, 'inputs', '[0-9]*.in')))
    scf = [(p, *read_input(p)) for p in steps]
    scf = [s for s in scf if s[1] == 'scf']
    if len(scf) < 2 or len(scf) % 2:
        raise SystemExit('expected pairs of displaced scf inputs after the relaxation')
    disps, masses, labels = [], {}, None
    for (pp, _, lab, xp), (pm, _, _, xm) in zip(scf[0::2], scf[1::2]):
        d = xp - xm
        atom, axis = np.unravel_index(np.argmax(np.abs(d)), d.shape)
        delta = abs(d[atom, axis]) / 2
        sign = 1 if d[atom, axis] > 0 else -1
        for path, s in ((pp, sign), (pm, -sign)):
            f, mu, ms = read_output(os.path.join(outdir, os.path.basename(path)[:-3] + '.out'))
            disps.append(dict(atom=atom, axis=axis, sign=s, delta=delta, forces=f, dipole=mu))
            masses.update(ms)
        labels, eq = lab, (xp + xm) / 2
    n = len(labels)
    linear_x = np.all(np.abs(eq[:, 1:] - eq[0, 1:]) < 1e-4)
    if linear_x and n > 2 and not any(x['axis'] == 2 for x in disps):
        rot = lambda v: np.stack([v[..., 0], -v[..., 2], v[..., 1]], axis=-1)   # (x, y, z) -> (x, -z, y)
        disps += [dict(x, axis=2, forces=rot(x['forces']), dipole=rot(x['dipole'])) for x in disps if x['axis'] == 1]

    N = 3 * n
    H, Z, done = np.zeros((N, N)), np.zeros((3, N)), set()
    for p in [x for x in disps if x['sign'] > 0]:
        m = next(x for x in disps if x['sign'] < 0 and x['atom'] == p['atom'] and x['axis'] == p['axis'])
        col, db = 3 * p['atom'] + p['axis'], p['delta'] / BOHR
        H[:, col] = -(p['forces'].ravel() - m['forces'].ravel()) / (2 * db)
        Z[:, col] = (p['dipole'] - m['dipole']) * DEBYE_EBOHR / (2 * db)
        done.add(col)
    for c in range(3):   # sum rules: a rigid shift gives no force and no dipole change
        missing = [b for b in range(n) if 3 * b + c not in done]
        if len(missing) == 1:
            others = [3 * b + c for b in range(n) if b != missing[0]]
            H[:, 3 * missing[0] + c] = -H[:, others].sum(axis=1)
            Z[:, 3 * missing[0] + c] = -Z[:, others].sum(axis=1)

    mvec = np.repeat([masses[s] for s in labels], 3)
    D = 0.5 * (H + H.T) / np.sqrt(np.outer(mvec, mvec))
    lam, vec = np.linalg.eigh(D)
    cm = np.sign(lam) * np.sqrt(np.abs(lam) * RY_J / (BOHR_M ** 2 * AMU_KG)) / (2 * math.pi * C_CM)
    ir = np.array([np.sum((Z @ (vec[:, k] / np.sqrt(mvec))) ** 2) * E_DA ** 2 for k in range(N)])
    rigid = 5 if linear_x else 6
    return labels, eq, delta, cm[rigid:], ir[rigid:]


def dfpt(outdir, nvib):
    path = os.path.join(outdir, 'dfpt', 'dynmat.stdout')
    if not os.path.exists(path):
        return None, None
    rows = [l.split() for l in open(path) if re.match(r'^\s+\d+\s+-?\d+\.\d+\s+-?\d+\.\d+\s+\d+\.\d+\s*$', l)]
    rows = [(float(r[1]), float(r[3])) for r in rows][-nvib:]   # the highest 3N-6 (3N-5) modes: the vibrations
    if not rows:
        return None, None
    # Born charges as ph.x prints them before any sum rule: largest |sum over atoms| of a tensor component (e)
    ph = open(os.path.join(outdir, 'dfpt', 'ph.out')).read()
    block = ph.split('without acoustic sum rule applied')[1].split('\n\n')[1] if 'without acoustic sum rule applied' in ph else ''
    rows3 = [[float(x) for x in re.findall(r'-?\d+\.\d+', l)] for l in block.splitlines() if re.match(r'\s+E[xyz]\s+\(', l)]
    asr = float(np.abs(np.array(rows3).reshape(-1, 3, 3).sum(axis=0)).max()) if rows3 else None
    return rows, asr


def main():
    outdir = os.path.join(HERE, sys.argv[1] if len(sys.argv) > 1 else 'native')
    labels, eq, delta, cm, ir = analyse(outdir)
    ref, asr = dfpt(outdir, len(cm))
    km = ir * KM_MOL
    top = max(km.max(), 1e-12)
    print(f"{' '.join(labels)}: {len(cm)} vibrations, finite differences +-{delta:.4f} A ({os.path.relpath(outdir, HERE)}/)")
    head = f"{'#':>3} {'cm-1':>9} {'km/mol':>9} {'(D/A)^2/amu':>12} {'rel':>5}  IR"
    if ref:
        head += f"      | DFPT {'cm-1':>9} {'(D/A)^2/amu':>12}"
    print(head)
    for k, (w, i, a) in enumerate(zip(cm, km, ir)):
        line = f"{k + 1:>3} {w:9.1f} {i:9.2f} {a:12.4f} {100 * i / top:4.0f}%  {'active  ' if i > 0.02 * top else 'inactive'}"
        if ref:
            line += f"| {ref[k][0]:14.1f} {ref[k][1]:12.4f}"
        print(line)
    with open(os.path.join(outdir, 'ir-modes.csv'), 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['mode', 'wavenumber_cm-1', 'intensity_km/mol', 'intensity_(D/A)^2/amu'] + (['dfpt_cm-1', 'dfpt_(D/A)^2/amu'] if ref else []))
        for k in range(len(cm)):
            w.writerow([k + 1, f'{cm[k]:.2f}', f'{km[k]:.4f}', f'{ir[k]:.6f}'] + (list(ref[k]) if ref else []))
    grid = np.arange(0, 4200.1, 2.0)
    g = 10.0   # half width (cm-1)
    spec = sum(i * g / (math.pi * ((grid - w) ** 2 + g * g)) for w, i in zip(cm, km) if w > 50)
    np.savetxt(os.path.join(outdir, 'ir-spectrum.csv'), np.column_stack([grid, spec]), delimiter=',', fmt='%.6g',
               header='wavenumber_cm-1,absorption_km/mol_per_cm-1 (Lorentzian, FWHM 20 cm-1)', comments='')
    if ref:
        ecut = re.search(r'ecutwfc\s*=\s*([\d.]+)', open(os.path.join(HERE, 'inputs', 'dfpt', '1_relax.in')).read())
        # 0 for a converged response; water with the bundled files: 0.50 e at 30 Ry (intensities 22 % low), 0.03 e at 45 Ry
        print(f"DFPT: own relaxation at {ecut.group(1) if ecut else '?'} Ry, so frequencies differ by the cutoff (a few %);"
              f" Born-charge sum rule broken by {asr:.3f} e"
              + (' -- large: raise ecutwfc/ecutrho in inputs/dfpt/1_relax.in' if asr is not None and asr > 0.3 else ''))
    print(f'written: {os.path.relpath(outdir, HERE)}/ir-modes.csv, ir-spectrum.csv')


if __name__ == '__main__':
    main()
