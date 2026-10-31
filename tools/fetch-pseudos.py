"""Mirror curated pseudopotential sets into web/public/pseudo-library (build time, not in the browser).

For each set in tools/pseudo-sets.json: download the archive + metadata + licence file (cached in downloads/),
keep the selected elements, verify every file's md5 against the set's metadata (files must be unmodified),
and write web/public/pseudo-library/index.json with per-file cutoffs, licence and attribution.

usage: python3 -I tools/fetch-pseudos.py [--validate]
  --validate  run each mirrored pseudopotential through the wasm pw.x (isolated atom, a few SCF steps)
"""
import concurrent.futures as cf
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from upf_header import header  # noqa: E402

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONF = json.load(open(os.path.join(HERE, 'tools/pseudo-sets.json')))
DL = os.path.join(HERE, 'downloads', 'pseudo-sets')
OUT = os.path.join(HERE, 'web/public/pseudo-library')
PW = os.path.join(HERE, 'build/node/pw.x.js')

ELEMENTS = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr '
            'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu '
            'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr').split()
Z = {e: i + 1 for i, e in enumerate(ELEMENTS)}


def fetch(url, dest):
    if os.path.exists(dest):
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + '.part'
    with urllib.request.urlopen(url, timeout=120) as r, open(tmp, 'wb') as f:
        shutil.copyfileobj(r, f)
    os.replace(tmp, dest)
    return dest


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def mirror(s):
    base = s['files_api']
    get = lambda name: fetch(f'{base}/{name}/content', os.path.join(DL, s['id'], name))
    meta = json.load(open(get(s['metadata'])))
    tarball = get(s['tarball'])
    lic = get(s['license_file'])

    selected = {el: m for el, m in meta.items()
                if Z.get(el, 999) <= s['max_z'] and m['pseudopotential'] not in s['exclude_families']}
    unknown = {m['pseudopotential'] for m in selected.values()} - set(s['families'])
    if unknown:
        raise SystemExit(f"{s['id']}: families without a licence mapping in pseudo-sets.json: {sorted(unknown)}")

    dest = os.path.join(OUT, s['id'])
    shutil.rmtree(dest, ignore_errors=True)
    os.makedirs(dest)
    wanted = {m['filename']: el for el, m in selected.items()}
    with tarfile.open(tarball) as tar:
        for member in tar.getmembers():
            name = os.path.basename(member.name)
            if member.isfile() and name in wanted:
                with tar.extractfile(member) as src, open(os.path.join(dest, name), 'wb') as f:
                    shutil.copyfileobj(src, f)
    shutil.copy(lic, os.path.join(dest, 'LICENSE.txt'))

    entries = []
    for el, m in sorted(selected.items(), key=lambda kv: Z[kv[0]]):
        path = os.path.join(dest, m['filename'])
        if not os.path.exists(path):
            raise SystemExit(f"{s['id']}: {m['filename']} missing from {s['tarball']}")
        if md5(path) != m['md5']:
            raise SystemExit(f"{s['id']}: md5 mismatch for {m['filename']}")
        element, kind, func, zval = header(path)
        src = s['families'][m['pseudopotential']]
        entries.append({
            'element': el, 'file': m['filename'], 'url': f"pseudo-library/{s['id']}/{m['filename']}",
            'functional': func, 'type': kind, 'zValence': zval, 'size': os.path.getsize(path), 'md5': m['md5'],
            'family': m['pseudopotential'], 'source': src,
            'cutoffs': {'wfc': m['cutoff_wfc'], 'rho': m['cutoff_rho']},
        })
    return {
        'id': s['id'], 'title': s['title'], 'functional': s['functional'], 'record': s['record'], 'doi': s['doi'],
        'citation': s['citation'], 'citation_doi': s['citation_doi'], 'license_file': f"pseudo-library/{s['id']}/LICENSE.txt",
        'entries': entries,
    }


def validate(entry):
    """Isolated atom in a 12-bohr box, Γ only, a few SCF steps: proves the file is read and the code runs."""
    d = tempfile.mkdtemp(prefix='pplib-')
    inp = f"""&control
 calculation='scf'
/
&system
 ibrav=1, celldm(1)=12.0, nat=1, ntyp=1, ecutwfc={entry['cutoffs']['wfc']}, ecutrho={entry['cutoffs']['rho']},
 occupations='smearing', smearing='gaussian', degauss=0.02, nbnd={int(entry['zValence'] // 2) + 6}
/
&electrons
 electron_maxstep=3, scf_must_converge=.false.
/
ATOMIC_SPECIES
 {entry['element']} 1.0 {entry['file']}
ATOMIC_POSITIONS (bohr)
 {entry['element']} 0 0 0
K_POINTS gamma
"""
    open(os.path.join(d, 'pw.in'), 'w').write(inp)
    env = dict(os.environ, ESPRESSO_PSEUDO=os.path.dirname(entry['_path']), ESPRESSO_TMPDIR=os.path.join(d, 'tmp'))
    p = subprocess.run(['node', PW, '-i', 'pw.in'], cwd=d, env=env, capture_output=True, text=True, timeout=900)
    shutil.rmtree(d, ignore_errors=True)
    ok = 'JOB DONE' in p.stdout and 'Error in routine' not in p.stdout
    return entry['element'], ok, '' if ok else (p.stdout + p.stderr)[-400:]


def main():
    sets = [mirror(s) for s in CONF['sets']]
    index = {'generated_by': 'tools/fetch-pseudos.py', 'sources': CONF['sources'], 'sets': sets}
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), indent=1, ensure_ascii=False)
    for s in sets:
        size = sum(e['size'] for e in s['entries'])
        print(f"{s['id']}: {len(s['entries'])} elements, {size / 1e6:.1f} MB, md5 verified")
    if '--validate' in sys.argv:
        todo = [dict(e, _path=os.path.join(OUT, s['id'], e['file'])) for s in sets for e in s['entries']]
        bad = []
        with cf.ThreadPoolExecutor(int(os.environ.get('JOBS', '6'))) as ex:
            for el, ok, why in ex.map(validate, todo):
                print(f"  {el:3s} {'ok' if ok else 'FAILED'}", flush=True)
                if not ok:
                    bad.append((el, why))
        for el, why in bad:
            print(f'--- {el}\n{why}')
        sys.exit(1 if bad else 0)


main()
