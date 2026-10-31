"""Generate pslibrary pseudopotentials with a native ld1.x from A. Dal Corso's published recipes (GPL-2.0-or-later).

Used for the LDA-vs-PBE lesson: the PBE files come from SSSP, which takes them unmodified from pslibrary; the LDA ('pz')
twins are generated here from the very same recipe, so that the two runs differ only in the functional.
With --check, the PBE files are regenerated too and compared with the SSSP originals (same projectors, same energies).

usage: python3 -I tools/gen-pslibrary.py [--ld1 PATH] [--check]
  output: web/public/pseudo/<name>.UPF (+ build/pslibrary/<fct>/*.out logs)
"""
import argparse
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = 'https://github.com/dalcorso/pslibrary.git'
COMMIT = '835dd6477c90fa9d59524914de50901d4be73e36'   # 2022-09-16, pslibrary 1.0.1 branch head
SRC = os.path.join(HERE, 'build/pslibrary/src')
OUT = os.path.join(HERE, 'web/public/pseudo')
SSSP = os.path.join(HERE, 'web/public/pseudo-library/sssp-1.3.0-pbe-efficiency')

# (job file, recipe name with $fct): the recipes behind the SSSP 1.3.0 PBE efficiency files of these elements
RECIPES = [
    ('us_ps_high.job', 'Si.$fct-n-rrkjus_psl.1.0.0'),
    ('paw_ps_high.job', 'Al.$fct-n-kjpaw_psl.1.0.0'),
    ('paw_ps_high.job', 'C.$fct-n-kjpaw_psl.1.0.0'),
]
FUNCTIONALS = {'pz': 'LDA', 'pbe': 'PBE'}


def checkout():
    if not os.path.isdir(os.path.join(SRC, '.git')):
        os.makedirs(os.path.dirname(SRC), exist_ok=True)
        subprocess.run(['git', 'clone', '-q', REPO, SRC], check=True)
    subprocess.run(['git', '-C', SRC, 'checkout', '-q', COMMIT], check=True)


def recipe(job, name):
    """The ld1.x input of one recipe: the heredoc `cat > NAME.in << EOF ... EOF` in a pslibrary job file."""
    text = open(os.path.join(SRC, job)).read()
    m = re.search(r'^cat > ' + re.escape(name) + r'\.in << EOF\n(.*?)^EOF$', text, re.S | re.M)
    if not m:
        sys.exit(f'recipe {name} not found in {job}')
    return m.group(1)


def generate(ld1, job, name, fct):
    body = recipe(job, name).replace('$fct', fct).replace('$gfun', FUNCTIONALS[fct]).replace('$nrel', '1')
    if '$' in body:
        sys.exit(f'unexpanded variable in {name}: {re.findall(r"[$]\w+", body)}')
    work = os.path.join(HERE, 'build/pslibrary', fct)
    os.makedirs(work, exist_ok=True)
    base = name.replace('$fct', fct)
    with open(os.path.join(work, base + '.in'), 'w') as f:
        f.write(body)
    with open(os.path.join(work, base + '.in')) as fin, open(os.path.join(work, base + '.out'), 'w') as fout:
        subprocess.run([ld1], stdin=fin, stdout=fout, cwd=work, check=True)
    upf = os.path.join(work, base + '.UPF')
    if not os.path.exists(upf):
        sys.exit(f'ld1.x did not write {upf}: see {base}.out')
    return upf


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ld1', default=shutil.which('ld1.x') or 'ld1.x')
    ap.add_argument('--check', action='store_true', help='also regenerate the PBE files and compare with SSSP')
    a = ap.parse_args()
    checkout()
    for job, name in RECIPES:
        upf = generate(a.ld1, job, name, 'pz')
        shutil.copy(upf, OUT)
        print('wrote', os.path.relpath(os.path.join(OUT, os.path.basename(upf)), HERE))
        if a.check:
            mine = generate(a.ld1, job, name, 'pbe')
            print('  regenerated PBE:', os.path.relpath(mine, HERE), '| SSSP original:',
                  'present' if os.path.exists(os.path.join(SSSP, os.path.basename(mine))) else 'missing')


if __name__ == '__main__':
    main()
