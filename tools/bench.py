"""Time pw.x builds on five reference inputs (tools/bench/*.in), best of N runs, and check the results agree.

usage: python3 -I tools/bench.py [--repeat 3] [--label NAME] PW [PW ...]
  PW: a Node build (path ending in .js, run with node) or a native pw.x. Times are pw.x's own "PWSCF ... WALL"
  of the timed step (prerequisite steps such as the scf before an nscf run are not timed). Results are appended
  to build/bench.jsonl.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INPUTS = os.path.join(HERE, 'tools/bench')
PSEUDO = os.path.join(HERE, 'web/public/pseudo')
# case: (untimed prerequisite steps, timed step)
CASES = {
    'Si scf': ([], 'si-scf.in'),
    'Si nscf 16³': (['si-scf.in'], 'si-nscf.in'),
    'GaAs bands': (['gaas-scf.in'], 'gaas-bands.in'),
    'Cu scf (US)': ([], 'cu-scf.in'),
    'H₂O relax (Γ)': ([], 'h2o-relax.in'),
}


def run(pw, inp, cwd):
    cmd = ['node', pw] if pw.endswith('.js') else [pw]
    env = {**os.environ, 'OMP_NUM_THREADS': '1', 'ESPRESSO_PSEUDO': PSEUDO, 'ESPRESSO_TMPDIR': os.path.join(cwd, 'tmp')}
    r = subprocess.run(cmd + ['-i', os.path.join(INPUTS, inp)], cwd=cwd, capture_output=True, text=True, env=env, timeout=600)
    out = r.stdout
    wall = re.findall(r'PWSCF\s+:.*?([\d.]+)s WALL', out)
    m = re.findall(r'(\d+)m\s*([\d.]+)s WALL', out.split('PWSCF        :')[-1]) if 'PWSCF' in out else []
    if r.returncode or not wall and not m:
        raise SystemExit(f'{pw} failed on {inp}:\n{out[-1500:]}{r.stderr[-1500:]}')
    secs = float(wall[-1]) if wall else 60 * float(m[0][0]) + float(m[0][1])
    energy = re.findall(r'^!\s+total energy\s+=\s+(\S+)', out, re.M)
    bands = re.findall(r'highest occupied level \(ev\):\s+(\S+)', out)
    return secs, (energy[-1] if energy else bands[-1] if bands else '?')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pw', nargs='+')
    ap.add_argument('--repeat', type=int, default=3)
    ap.add_argument('--label', default='')
    a = ap.parse_args()
    a.pw = [os.path.abspath(p) for p in a.pw]
    # interleaved (round 1: every build, round 2: every build, ...) so that slow drifts of the machine (other load,
    # power management) affect all builds alike; each build keeps its best time
    results = {pw: {} for pw in a.pw}
    for _ in range(a.repeat):
        for name, (pre, timed) in CASES.items():
            for pw in a.pw:
                d = tempfile.mkdtemp(prefix='bench-', dir=os.path.join(HERE, 'build'))
                for p in pre:
                    run(pw, p, d)
                secs, value = run(pw, timed, d)
                shutil.rmtree(d)
                best = results[pw].get(name, (secs, value))[0]
                results[pw][name] = (min(best, secs), value)
    names = list(CASES)
    print(f"{'build':42s}" + ''.join(f'{n:>16s}' for n in names))
    base = results[a.pw[0]]
    for pw, row in results.items():
        cells = ''.join(f'{row[n][0]:9.2f}s' + (f' {row[n][0] / base[n][0]:4.2f}×' if pw != a.pw[0] else '      ') for n in names)
        print(f'{os.path.relpath(pw, HERE)[-42:]:42s}{cells}')
    for pw, row in results.items():
        diff = [n for n in names if row[n][1] != base[n][1]]
        print(f'  {os.path.relpath(pw, HERE)}: results ' + ('identical to the first build' if not diff else 'differ in ' + ', '.join(f'{n} ({base[n][1]} vs {row[n][1]})' for n in diff)))
    with open(os.path.join(HERE, 'build/bench.jsonl'), 'a') as f:
        for pw, row in results.items():
            f.write(json.dumps({'label': a.label, 'pw': pw, 'times': {n: row[n][0] for n in names}, 'values': {n: row[n][1] for n in names}}) + '\n')


if __name__ == '__main__':
    main()
