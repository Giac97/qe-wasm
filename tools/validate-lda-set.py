"""Compare candidate pseudopotentials (build/lda-set) with the bundled files they replace, natively.

The old files are the QE-library set that was bundled up to commit 72e249c (`git show 72e249c:web/public/pseudo/<file>`);
restore them into web/public/pseudo to repeat the comparison, otherwise only the new set is measured.

For each test system and each file set: total-energy convergence with the cutoff (first cutoff within 1 mRy/atom of the
highest one), then a 7-point equation of state at that cutoff + 10 Ry (a0, B0), and for Fe/Ni the magnetic moment.

usage: python3 -I tools/validate-lda-set.py NATIVE_BIN_DIR [system ...]
"""
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OLD = os.path.join(HERE, 'web/public/pseudo')
NEW = os.path.join(HERE, 'build/lda-set')
BOHR = 0.529177210903
RYB3_GPA = 14710.507848260711

# name: (ibrav, a_exp (Å), atoms [(species, x, y, z) alat], metal, spin, old files, new files)
D = lambda a, b: [(a, 0, 0, 0), (b, 0.25, 0.25, 0.25)]
SYSTEMS = {
    'Si': (2, 5.431, D('Si', 'Si'), False, False, {'Si': 'Si.pz-vbc.UPF'}, {'Si': 'Si.pz-n-tm_pwlab.1.0.UPF'}),
    'C (NC)': (2, 3.567, D('C', 'C'), False, False, {'C': 'C.pz-vbc.UPF'}, {'C': 'C.pz-tm_pwlab.1.0.UPF'}),
    'C (US)': (2, 3.567, D('C', 'C'), False, False, {'C': 'C.pz-rrkjus.UPF'}, {'C': 'C.pz-n-rrkjus_psl.1.0.0.UPF'}),
    'Ge': (2, 5.658, D('Ge', 'Ge'), False, False, {'Ge': 'Ge.pz-bhs.UPF'}, {'Ge': 'Ge.pz-n-rrkjus_psl.1.0.0.UPF'}),
    'GaAs': (2, 5.653, D('Ga', 'As'), False, False, {'Ga': 'Ga.pz-bhs.UPF', 'As': 'As.pz-bhs.UPF'},
             {'Ga': 'Ga.pz-dnl-rrkjus_psl.1.0.0.UPF', 'As': 'As.pz-n-rrkjus_psl.1.0.0.UPF'}),
    'Al': (2, 4.046, [('Al', 0, 0, 0)], True, False, {'Al': 'Al.pz-vbc.UPF'}, {'Al': 'Al.pz-n-tm_pwlab.1.0.UPF'}),
    'Cu': (2, 3.615, [('Cu', 0, 0, 0)], True, False, {'Cu': 'Cu.pz-d-rrkjus.UPF'}, {'Cu': 'Cu.pz-dn-rrkjus_psl.1.0.0.UPF'}),
    'MgO': (2, 4.212, [('Mg', 0, 0, 0), ('O', 0.5, 0, 0)], False, False, {'Mg': 'Mg.pz-n-vbc.UPF', 'O': 'O.pz-rrkjus.UPF'},
            {'Mg': 'Mg.pz-n-tm_pwlab.1.0.UPF', 'O': 'O.pz-n-rrkjus_psl.1.0.0.UPF'}),
    'Fe': (3, 2.868, [('Fe', 0, 0, 0)], True, True, {'Fe': 'Fe.pz-nd-rrkjus.UPF'}, {'Fe': 'Fe.pz-n-rrkjus_psl.1.0.0.UPF'}),
    'Ni': (2, 3.524, [('Ni', 0, 0, 0)], True, True, {'Ni': 'Ni.pz-nd-rrkjus.UPF'}, {'Ni': 'Ni.pz-n-rrkjus_psl.1.0.0.UPF'}),
}
CUTS = [15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 100, 120]


def scf(native, sysname, files, pdir, ecut, a_bohr):
    ibrav, _, atoms, metal, spin, *_ = SYSTEMS[sysname]
    species = sorted({s for s, *_ in atoms})
    us = any('rrkjus' in files[s] or 'paw' in files[s] for s in species)
    sysl = [f'ibrav = {ibrav}, celldm(1) = {a_bohr:.5f}, nat = {len(atoms)}, ntyp = {len(species)}',
            f'ecutwfc = {ecut}, ecutrho = {ecut * (8 if us else 4)}']
    if metal:
        sysl.append("occupations = 'smearing', smearing = 'mv', degauss = 0.02")
    if spin:
        sysl.append('nspin = 2, ' + ', '.join(f'starting_magnetization({i + 1}) = 0.5' for i in range(len(species))))
    k = '10 10 10 0 0 0' if metal else '6 6 6 1 1 1'
    inp = (f"&control\n  calculation = 'scf', pseudo_dir = '{pdir}'\n/\n&system\n  " + ',\n  '.join(sysl) +
           "\n/\n&electrons\n  conv_thr = 1e-9, mixing_beta = 0.4\n/\nATOMIC_SPECIES\n" +
           ''.join(f'  {s} 1.0 {files[s]}\n' for s in species) + 'ATOMIC_POSITIONS alat\n' +
           ''.join(f'  {s} {x} {y} {z}\n' for s, x, y, z in atoms) + f'K_POINTS automatic\n  {k}\n')
    with tempfile.TemporaryDirectory(dir=os.path.join(HERE, 'build')) as d:
        out = subprocess.run([os.path.join(native, 'pw.x')], input=inp, capture_output=True, text=True, cwd=d,
                             env={**os.environ, 'OMP_NUM_THREADS': '1', 'ESPRESSO_TMPDIR': d}).stdout
    e = re.findall(r'^!\s+total energy\s+=\s+(\S+)', out, re.M)
    m = re.findall(r'total magnetization\s+=\s+(\S+)', out)
    if not e:
        raise RuntimeError(f'{sysname} {files} ecut {ecut}: no energy\n{out[-800:]}')
    return float(e[-1]), (float(m[-1]) if m else None)


def bm(V, E):
    x = np.array(V) ** (-2 / 3)
    c = np.polyfit(x, E, 3)
    d1, d2 = np.polyder(c), np.polyder(c, 2)
    roots = [r.real for r in np.roots(d1) if abs(r.imag) < 1e-12 and np.polyval(d2, r.real) > 0]
    x0 = min(roots, key=lambda r: abs(r - np.mean(x)))
    V0 = x0 ** -1.5
    dx = -2 / 3 * V0 ** (-5 / 3)
    return V0, V0 * np.polyval(d2, x0) * dx * dx * RYB3_GPA


def validate(native, sysname):
    ibrav, a_exp, atoms, *_ , old, new = SYSTEMS[sysname]
    nat, a0 = len(atoms), a_exp / BOHR
    vol = (lambda a: a ** 3 / 4) if ibrav == 2 else (lambda a: a ** 3 / 2)
    lines = []
    for tag, files, pdir in (('old', old, OLD), ('new', new, NEW)):
        if not all(os.path.exists(os.path.join(pdir, f)) for f in files.values()):
            lines.append(f'  {tag}: files not present, skipped')
            continue
        with ThreadPoolExecutor(12) as ex:
            Es = list(ex.map(lambda c: scf(native, sysname, files, pdir, c, a0)[0], CUTS))
        ref = Es[-1]
        conv = next(c for i, c in enumerate(CUTS) if all(abs(e - ref) / nat < 1e-3 for e in Es[i:]))
        ecut = min(conv + 10, CUTS[-1])
        aa = [a0 * (1 - 0.03 + 0.01 * i) for i in range(7)]
        with ThreadPoolExecutor(7) as ex:
            res = list(ex.map(lambda a: scf(native, sysname, files, pdir, ecut, a), aa))
        V0, B0 = bm([vol(a) for a in aa], [r[0] for r in res])
        a_fit = (4 * V0 if ibrav == 2 else 2 * V0) ** (1 / 3) * BOHR
        mag = scf(native, sysname, files, pdir, ecut, a0)[1]
        lines.append(f'  {tag}: 1 mRy/atom at {conv:3d} Ry | a0 {a_fit:.4f} Å ({100 * (a_fit / a_exp - 1):+.2f}% vs exp) | '
                     f'B0 {B0:6.1f} GPa' + (f' | M {mag:.2f} μB' if mag is not None else '') + f'   [{", ".join(files.values())}]')
    return f'{sysname}\n' + '\n'.join(lines)


if __name__ == '__main__':
    native = sys.argv[1]
    for s in (sys.argv[2:] or SYSTEMS):
        print(validate(native, s), flush=True)
