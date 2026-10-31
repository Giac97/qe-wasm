"""Run QE test-suite pw inputs with a native pw.x and with the wasm build, compare results.

usage: python3 -I tools/compare-native.py QE_ROOT NATIVE_PW [pattern ...]
"""
import concurrent.futures as cf
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QE, NATIVE = sys.argv[1], sys.argv[2]
PATTERNS = sys.argv[3:] or ['pw_*']
WASM = os.path.join(HERE, 'build/node/pw.x.js')
PSEUDO = os.path.join(HERE, 'pseudo')
WORK = os.path.join(HERE, 'build/compare')
NETWORK = 'https://pseudopotentials.quantum-espresso.org/upf_files/'
TIMEOUT = 600

SKIP_DIRS = ('pw_workflow', 'pw_plugins', 'pw_libxc')


def inputs():
    import fnmatch
    out = []
    ts = os.path.join(QE, 'test-suite')
    for d in sorted(os.listdir(ts)):
        if not any(fnmatch.fnmatch(d, p) for p in PATTERNS) or d.startswith(SKIP_DIRS):
            continue
        for f in sorted(os.listdir(os.path.join(ts, d))):
            if f.endswith('.in') and not f.startswith('benchmark'):
                out.append((d, f))
    return out


def pseudos(path):
    txt = open(path, errors='replace').read()
    m = re.search(r'ATOMIC_SPECIES(.*?)(ATOMIC_POSITIONS|K_POINTS|CELL_PARAMETERS|$)', txt, re.S | re.I)
    names = []
    if m:
        for line in m.group(1).splitlines():
            parts = line.split()
            if len(parts) >= 3 and not line.strip().startswith('!'):
                names.append(parts[2])
    return names


def fetch(name):
    dst = os.path.join(PSEUDO, name)
    if os.path.exists(dst):
        return True
    local = os.path.join(QE, 'pseudo', name)
    if os.path.exists(local):
        shutil.copy(local, dst)
        return True
    try:
        with urllib.request.urlopen(NETWORK + name, timeout=60) as r:
            data = r.read()
        open(dst, 'wb').write(data)
        return True
    except Exception:
        return False


def run(cmd, d, inp):
    os.makedirs(d, exist_ok=True)
    env = dict(os.environ, ESPRESSO_PSEUDO=PSEUDO, ESPRESSO_TMPDIR=os.path.join(d, 'tmp'), OMP_NUM_THREADS='1')
    t = time.time()
    try:
        with open(os.path.join(d, 'out'), 'w') as fo:
            rc = subprocess.run(cmd + ['-i', inp], cwd=d, env=env, stdout=fo, stderr=subprocess.STDOUT,
                                timeout=TIMEOUT).returncode
    except subprocess.TimeoutExpired:
        rc = 'timeout'
    return rc, time.time() - t, open(os.path.join(d, 'out'), errors='replace').read()


def summary(out):
    def all_floats(rx):
        return [float(x) for x in re.findall(rx, out)]
    return {
        'e': all_floats(r'^!\s+total energy\s+=\s+(\S+)'),
        'f': all_floats(r'Total force =\s+(\S+)'),
        'p': all_floats(r'P=\s*(\S+)'),
        'n': [int(x) for x in re.findall(r'convergence has been achieved in\s+(\d+)', out)],
        'ef': all_floats(r'the Fermi energy is\s+(\S+)'),
        'done': 'JOB DONE' in out,
    }


def one(case):
    d, f = case
    src = os.path.join(QE, 'test-suite', d)
    name = f'{d}/{f}'
    missing = [p for p in pseudos(os.path.join(src, f)) if not fetch(p)]
    if missing:
        return name, 'SKIP', f'missing pseudo {missing}', 0, 0
    res = {}
    for tag, cmd in (('native', [NATIVE]), ('wasm', ['node', WASM])):
        wd = os.path.join(WORK, d, f[:-3], tag)
        shutil.rmtree(wd, ignore_errors=True)
        shutil.copytree(src, wd, ignore=shutil.ignore_patterns('benchmark*', '*.out'))
        res[tag] = run(cmd, wd, f)
    (rn, tn, on), (rw, tw, ow) = res['native'], res['wasm']
    sn, sw = summary(on), summary(ow)
    if not sn['done']:
        return name, 'NATIVE-FAIL', f'rc={rn}', tn, tw
    if not sw['done']:
        tail = ' | '.join(l.strip() for l in ow.strip().splitlines()[-4:])
        return name, 'FAIL', f'rc={rw}: {tail[:300]}', tn, tw
    issues = []
    for k, tol in (('e', 1e-5), ('f', 1e-3), ('p', 0.1), ('ef', 1e-3)):
        a, b = sn[k], sw[k]
        if len(a) != len(b):
            issues.append(f'{k}: {len(a)} vs {len(b)} values')
        elif a and max(abs(x - y) for x, y in zip(a, b)) > tol:
            issues.append(f'{k}: max diff {max(abs(x - y) for x, y in zip(a, b)):.2e}')
    if sn['n'] != sw['n']:
        issues.append(f'iters {sn["n"][-3:]} vs {sw["n"][-3:]}')
    status = 'OK' if not issues else ('DIFF' if any(not i.startswith('iters') for i in issues) else 'OK*')
    detail = '; '.join(issues) or (f'E={sw["e"][-1]:.8f}' if sw['e'] else '')
    return name, status, detail, tn, tw


def main():
    os.makedirs(PSEUDO, exist_ok=True)
    cases = inputs()
    print(f'{len(cases)} inputs', flush=True)
    rows = []
    with cf.ThreadPoolExecutor(max_workers=int(os.environ.get('JOBS', '6'))) as ex:
        for r in ex.map(one, cases):
            rows.append(r)
            print(f'{r[1]:12s} {r[0]:45s} native {r[3]:6.1f}s  wasm {r[4]:6.1f}s  {r[2]}', flush=True)
    from collections import Counter
    print(Counter(r[1] for r in rows))


main()
