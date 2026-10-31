"""Build web/src/pseudos.json from the UPF files in web/public/pseudo and tools/pseudo-cutoffs.json.

The QE-library UPF files carry no recommended cutoffs (wfc_cutoff="0"), so cutoffs come from the
curated table; everything else (element, type, functional, valence) is read from the UPF header.

usage: python3 -I tools/pseudo-meta.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from upf_header import header  # noqa: E402

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PSEUDO = os.path.join(HERE, 'web/public/pseudo')
CUTOFFS = os.path.join(HERE, 'tools/pseudo-cutoffs.json')
OUT = os.path.join(HERE, 'web/src/pseudos.json')


def main():
    cut = json.load(open(CUTOFFS))
    out = []
    for f in sorted(os.listdir(PSEUDO)):
        if not f.lower().endswith('.upf'):
            continue
        element, kind, func, zval = header(os.path.join(PSEUDO, f))
        c = cut.get(f)
        if c is None:
            raise SystemExit(f'{f}: no entry in {os.path.relpath(CUTOFFS, HERE)}')
        dual = c.get('dual', 4 if kind == 'NC' else 8)
        out.append({
            'element': element, 'file': f, 'functional': func, 'type': kind, 'zValence': zval,
            'cutoffs': {lvl: {'wfc': c[lvl], 'rho': c[lvl] * dual} for lvl in ('low', 'normal', 'high')},
            'kind': f'{func} · {"norm-conserving" if kind == "NC" else "ultrasoft" if kind == "US" else "PAW"}',
            'note': c.get('note', ''),
            'size': os.path.getsize(os.path.join(PSEUDO, f)),
        })
    json.dump(out, open(OUT, 'w'), indent=1, ensure_ascii=False)
    print(f'{len(out)} pseudopotentials -> {os.path.relpath(OUT, HERE)}')


main()
