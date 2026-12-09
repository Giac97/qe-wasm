"""Generate the bundled LDA pseudopotential set with a native ld1.x (replaces the QE-library files of unclear licence).

Two sources, both with a clear licence:
  * pslibrary 1.0.0 recipes (A. Dal Corso, GPL-2.0-or-later) for the ultrasoft files: H, B, C, N, O, Mg, Fe, Ni, Cu, Ga,
    Ge, As;
  * Plane-Wave Lab's own norm-conserving Troullier–Martins recipes (below; part of this GPL-3.0-or-later project) for the
    cheap norm-conserving files the lessons rely on: Al, Si, C. Same method as lesson 12, validated with
    tools/validate-lda-set.py (transferability, ghosts, cutoffs, lattice constants vs the files they replace).

usage: python3 -I tools/gen-lda-set.py --ld1 /path/to/native/ld1.x [--out DIR] [--test]
  default DIR: build/lda-set (copy into web/public/pseudo once validated); --test also runs the transferability tests
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import importlib.util

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('gen', os.path.join(HERE, 'tools/gen-pslibrary.py'))
psl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(psl)

# pslibrary 1.0.0 recipes (job file, name); "low" variants where pslibrary has one (fewer projectors, lower cutoffs)
PSLIBRARY = [
    ('us_ps_high.job', 'H.$fct-rrkjus_psl.1.0.0'),
    ('us_ps_high.job', 'B.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_high.job', 'C.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_high.job', 'N.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_high.job', 'O.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'Fe.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'Ni.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'Cu.$fct-dn-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'Mg.$fct-spnl-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'Ga.$fct-dnl-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'Ge.$fct-n-rrkjus_psl.1.0.0'),
    ('us_ps_low.job', 'As.$fct-n-rrkjus_psl.1.0.0'),
]

# Own norm-conserving recipes: Troullier–Martins, scalar-relativistic, LDA (PZ), one projector per non-local channel.
# Al, Si: s and p projectors, local d (an unbound 3d reference at 0.1 Ry) and a nonlinear core correction; C: an s
# projector and local p. A local p channel was tried for all of them first: it puts the lattice constants of Si, Al and
# MgO 1–4 % off (the d electrons then scatter off the p potential); see docs/PSEUDO-LICENSES.md for the numbers.
# Ga, Ge, As: single-projector recipes with the 3d in the core were unstable (failed crystal SCF), so they come from
# pslibrary above, and so does Mg: our NC Mg put MgO at −1.6 % (pslibrary's semicore Mg −1.1 %, all-electron LDA ≈ −1 %).
# element: (Z, configuration, [(state, n, l, occupation, reference energy, r_c)], lloc, r_core or None, test configs)
SPD = lambda rs, rp, rd, occ_s, occ_p: [('3S', 1, 0, occ_s, 0.0, rs), ('3P', 2, 1, occ_p, 0.0, rp), ('3D', 3, 2, 0.0, 0.1, rd)]
OWN = {
    'Al': (13, '[Ne] 3s2 3p1 3d-1', SPD(2.0, 2.2, 2.2, 2.0, 1.0), 2, 1.0, ['3s2 3p1', '3s1 3p2', '3s2 3p0', '3s1 3p1']),
    'Si': (14, '[Ne] 3s2 3p2 3d-1', SPD(2.0, 2.2, 2.2, 2.0, 2.0), 2, 1.0, ['3s2 3p2', '3s1 3p3', '3s2 3p1', '3s2 3p0']),
    'C': (6, '[He] 2s2 2p2', [('2S', 1, 0, 2.0, 0.0, 1.3), ('2P', 2, 1, 2.0, 0.0, 1.4)], 1, None, ['2s2 2p2', '2s1 2p3', '2s2 2p1', '2s2 2p0']),
    # norm-conserving H, N, O, Mg (2026-12) for the ELF lesson: pp.x's ELF uses the kinetic-energy density of the smooth
    # wavefunctions, which lacks the ultrasoft augmentation charge (Si with US: ELF 0.73 at the nucleus instead of ~0).
    # Checked natively: H2O 0.974 Å / 104.85°, NH3 1.022 Å / 107.5°, CH4 1.094 Å at 70 Ry; MgO 1 mRy/atom at 70 Ry.
    'H': (1, '1s1', [('1S', 1, 0, 1.0, 0.0, 0.9)], 0, None, ['1s1', '1s0.5', '1s0.75', '1s0.25']),
    'N': (7, '[He] 2s2 2p3', [('2S', 1, 0, 2.0, 0.0, 1.3), ('2P', 2, 1, 3.0, 0.0, 1.4)], 1, None, ['2s2 2p3', '2s1 2p4', '2s2 2p2', '2s2 2p1']),
    'O': (8, '[He] 2s2 2p4', [('2S', 1, 0, 2.0, 0.0, 1.3), ('2P', 2, 1, 4.0, 0.0, 1.4)], 1, None, ['2s2 2p4', '2s1 2p5', '2s2 2p3', '2s2 2p2']),
    'Mg': (12, '[Ne] 3s2 3p0 3d-1', SPD(2.4, 2.6, 2.6, 2.0, 0.0), 2, 1.5, ['3s2 3p0', '3s1 3p1', '3s1 3p0', '3s0.5 3p0']),
}
OWN_TAG = 'tm_pwlab.1.0'


def own_name(el):
    return f"{el}.pz-{'n-' if OWN[el][4] else ''}{OWN_TAG}.UPF"


def own_input(el):
    z, config, states, lloc, rcore, _ = OWN[el]
    cards = '\n'.join(f'{s}  {n}  {l}  {occ:.2f}  {e:.2f}  {rc:.2f}  {rc:.2f}  0.0' for s, n, l, occ, e, rc in states)
    nlcc = f",\n   nlcc = .true., new_core_ps = .true., rcore = {rcore}" if rcore else ''
    return f""" &input
   title = '{el}', zed = {z:.1f}, rel = 1, config = '{config}', iswitch = 3, dft = 'PZ', prefix = '{el}',
   rlderiv = {max(rc for *_, rc in states) + 0.6:.2f}, eminld = -3.0, emaxld = 2.0, deld = 0.005, nld = 3
 /
 &inputp
   pseudotype = 1, tm = .true., lloc = {lloc}, file_pseudopw = '{own_name(el)}',
   author = 'Plane-Wave Lab (GPL-3.0-or-later)'{nlcc}
 /
{len(states)}
{cards}
"""


def own_test(el, upf):
    z, config, _, _, _, tests = OWN[el]
    config = config.replace(' 3d-1', '')
    cfg = ', '.join(f"configts({i + 1}) = '{c}'" for i, c in enumerate(tests))
    return f""" &input
   title = '{el}', zed = {z:.1f}, rel = 1, config = '{config}', iswitch = 2, dft = 'PZ', prefix = '{el}t'
 /
 &test
   file_pseudo = '{upf}', nconf = {len(tests)}, {cfg},
 /
"""


def run_ld1(ld1, text, cwd):
    with open(os.path.join(cwd, 'in'), 'w') as f:
        f.write(text)
    with open(os.path.join(cwd, 'in')) as fin:
        out = subprocess.run([ld1], stdin=fin, capture_output=True, text=True, cwd=cwd).stdout
    if re.search(r'Error in routine|BEWARE', out):
        k = re.search(r'Error in routine|BEWARE', out).start()
        sys.exit(out[k - 100:k + 300])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ld1', default=shutil.which('ld1.x') or 'ld1.x')
    ap.add_argument('--out', default=os.path.join(HERE, 'build/lda-set'))
    ap.add_argument('--test', action='store_true')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    work = os.path.join(HERE, 'build/lda-set-work')
    os.makedirs(work, exist_ok=True)
    psl.checkout()
    for job, name in PSLIBRARY:
        upf = psl.generate(a.ld1, job, name, 'pz')
        shutil.copy(upf, a.out)
        print('pslibrary', os.path.basename(upf))
    for el in OWN:
        run_ld1(a.ld1, own_input(el), work)
        shutil.copy(os.path.join(work, own_name(el)), a.out)
        line = f'own       {own_name(el)}'
        # ghost check: the pseudo log-derivatives must not have more poles than the all-electron ones (ψ'/ψ jumps −∞ → +∞)
        def poles(f):
            rows = [list(map(float, l.split())) for l in open(os.path.join(work, f)) if l.strip() and not l.startswith('#')]
            return [sum(1 for i in range(1, len(rows)) if rows[i][j] - rows[i - 1][j] > 5) for j in range(1, len(rows[0]))]
        ae, ps = poles(f'{el}.dlog'), poles(f'{el}ps.dlog')
        line += f'   poles AE {ae} PS {ps}' + ('  GHOST?' if any(p > q for p, q in zip(ps, ae)) else '')
        if a.test:
            run_ld1(a.ld1, own_test(el, own_name(el)), work)
            d = [float(x) * 1000 for x in re.findall(r'Delta E=\s+(\S+)', open(os.path.join(work, f'{el}t.test')).read())]
            line += '   transferability ΔE (mRy): ' + ', '.join(f'{x:+.2f}' for x in d)
        print(line)


if __name__ == '__main__':
    main()
