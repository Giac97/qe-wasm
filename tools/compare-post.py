"""Compare the wasm builds of projwfc.x, pp.x and ld1.x with native ones on the same inputs.

projwfc/pp: scf -> post-processing, natively and in wasm (Node builds); ld1: pseudopotential generation -> test run
(inputs in web/test/fixtures/ld1-si). Every number in the written files (PDOS tables, cube, UPF, logarithmic
derivatives, tests) and the projections in stdout are compared.

usage: python3 -I tools/compare-post.py NATIVE_BIN_DIR
"""
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PSEUDO = os.path.join(HERE, 'web/public/pseudo')
NUM = re.compile(r'[-+]?(?:\d+\.\d*|\.\d+)(?:[eEdD][-+]?\d+)?')   # flang writes '0.' and '4.'

SCF = """&control
  calculation = 'scf', prefix = 'si', outdir = './tmp', pseudo_dir = '{pseudo}'
/
&system
  ibrav = 2, celldm(1) = 10.26, nat = 2, ntyp = 1, ecutwfc = 20, nbnd = 8
/
&electrons
  conv_thr = 1e-10
/
ATOMIC_SPECIES
  Si 28.086 Si.pz-n-tm_pwlab.1.0.UPF
ATOMIC_POSITIONS alat
  Si 0.00 0.00 0.00
  Si 0.25 0.25 0.25
K_POINTS automatic
  4 4 4 1 1 1
"""
CASES = {
    'projwfc': """&projwfc
  prefix = 'si', outdir = './tmp', filpdos = 'si', degauss = 0.02, DeltaE = 0.05
/
""",
    'pp': """&inputpp
  prefix = 'si', outdir = './tmp', filplot = 'si.rho', plot_num = 0
/
&plot
  iflag = 3, output_format = 6, fileout = 'si.cube'
/
""",
}


def run(cmd, inp, cwd):
    with open(os.path.join(cwd, 'x.in'), 'w') as f:
        f.write(inp)
    r = subprocess.run(cmd + ['-i', 'x.in'], cwd=cwd, capture_output=True, text=True,
                       env={**os.environ, 'OMP_NUM_THREADS': '1', 'ESPRESSO_TMPDIR': os.path.join(cwd, 'tmp')})
    if r.returncode:
        sys.exit(f'{cmd[-1]} failed in {cwd}:\n{r.stdout[-2000:]}{r.stderr[-2000:]}')
    return r.stdout


def numbers(text):
    return [float(x.replace('d', 'e').replace('D', 'e')) for x in NUM.findall(text)]


def compare(a, b, what, signless=False):
    na, nb = numbers(a), numbers(b)
    if signless:
        na, nb = [abs(x) for x in na], [abs(x) for x in nb]
    if len(na) != len(nb):
        return f'{what}: {len(na)} vs {len(nb)} numbers'
    worst = max((abs(x - y) / max(1.0, abs(x)) for x, y in zip(na, nb)), default=0.0)
    return f'{what}: {len(na)} numbers, max rel. difference {worst:.1e}'


def compare_ld1(native):
    fx = os.path.join(HERE, 'web/test/fixtures/ld1-si')
    files = {}
    for tag, cmd in (('native', [os.path.join(native, 'ld1.x')]), ('wasm', ['node', os.path.join(HERE, 'build/node/ld1.x.js')])):
        os.makedirs(os.path.join(HERE, 'build/compare-post'), exist_ok=True)
        d = tempfile.mkdtemp(prefix=f'ld1-{tag}-', dir=os.path.join(HERE, 'build/compare-post'))
        for step in ('gen.in', 'test.in'):
            run(cmd, open(os.path.join(fx, step)).read(), d)
        files[tag] = {f: open(os.path.join(d, f)).read() for f in sorted(os.listdir(d)) if not f.endswith('.in') and f != 'tmp'}
    n, w = files['native'], files['wasm']
    print(f'== ld1: files {sorted(n)}' + ('' if sorted(n) == sorted(w) else f' | wasm wrote {sorted(w)}'))
    for f in sorted(set(n) & set(w)):
        # the UPF header holds the generation date
        strip = (lambda t: re.sub(r'(?s)<PP_INFO>.*?</PP_INFO>', '', t)) if f.endswith('.UPF') else (lambda t: t)
        # orbitals are defined up to a sign
        print('  ' + compare(strip(n[f]), strip(w[f]), f + (' (|ψ|)' if f.endswith('.wfc') else ''), signless=f.endswith('.wfc')))


def main():
    native = sys.argv[1]
    compare_ld1(native)
    for prog, post in CASES.items():
        out = {}
        for tag, pw, pp in (('native', [os.path.join(native, 'pw.x')], [os.path.join(native, prog + '.x')]),
                            ('wasm', ['node', os.path.join(HERE, 'build/node/pw.x.js')], ['node', os.path.join(HERE, f'build/node/{prog}.x.js')])):
            os.makedirs(os.path.join(HERE, 'build/compare-post'), exist_ok=True)
            d = tempfile.mkdtemp(prefix=f'{prog}-{tag}-', dir=os.path.join(HERE, 'build/compare-post'))
            run(pw, SCF.format(pseudo=PSEUDO), d)
            stdout = run(pp, post, d)
            files = {f: open(os.path.join(d, f)).read() for f in sorted(os.listdir(d)) if f.startswith('si.') and not f.endswith('.rho')}
            out[tag] = (stdout, files)
        (so_n, f_n), (so_w, f_w) = out['native'], out['wasm']
        print(f'== {prog}: files {sorted(f_n)}' + ('' if sorted(f_n) == sorted(f_w) else f' | wasm wrote {sorted(f_w)}'))
        for f in sorted(set(f_n) & set(f_w)):
            print('  ' + compare(f_n[f], f_w[f], f))
        if prog == 'projwfc':
            proj = lambda s: '\n'.join(l for l in s.splitlines() if re.match(r'\s*(psi|\|psi\|\^2|state #|Lowdin|Spilling)', l))
            print('  ' + compare(proj(so_n), proj(so_w), 'stdout projections'))


if __name__ == '__main__':
    main()
