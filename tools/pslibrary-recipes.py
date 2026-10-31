"""Extract the pslibrary 1.0.0 recipes (ld1.x inputs) into web/public/ld1-recipes.json for the pseudopotential generator.

Each recipe keeps pslibrary's placeholders: $fct (pz / pbe / ...), $gfun (the dft string), $nrel (1 scalar-, 2 fully
relativistic). The app fills them in, so every recipe is available for LDA and PBE. Recipes are GPL-2.0-or-later
(github.com/dalcorso/pslibrary, pinned commit in tools/gen-pslibrary.py).

usage: python3 -I tools/pslibrary-recipes.py
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util  # noqa: E402

spec = importlib.util.spec_from_file_location('gen', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gen-pslibrary.py'))
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)

JOBS = [('paw_ps_high.job', 'high'), ('us_ps_high.job', 'high'), ('paw_ps_low.job', 'low'), ('us_ps_low.job', 'low')]
OUT = os.path.join(gen.HERE, 'web/public/ld1-recipes.json')


def main():
    gen.checkout()
    recipes = []
    for job, accuracy in JOBS:
        text = open(os.path.join(gen.SRC, job)).read()
        for m in re.finditer(r'^cat > (\S+)\.in << EOF\n(.*?)^EOF$', text, re.S | re.M):
            name, body = m.group(1), m.group(2)
            if not name.endswith('psl.1.0.0') or '$fct' not in name:
                continue
            element = name.split('.')[0]
            zed = re.search(r"zed\s*=\s*([\d.]+)", body)
            atom = re.search(r"atom\s*=\s*'(\w+)'", body)
            recipes.append({
                'name': name, 'element': element, 'kind': 'PAW' if 'kjpaw' in name else 'US', 'accuracy': accuracy,
                'valence': name.split('.')[1].replace('$fct', '').strip('-').split('-')[0] if '-' in name.split('.')[1] else '',
                'zed': float(zed.group(1)) if zed else None, 'atom': atom.group(1) if atom else None,
                'input': body,
            })
    meta = {'source': 'pslibrary 1.0.0, A. Dal Corso, Comput. Mater. Sci. 95, 337 (2014)', 'url': 'https://github.com/dalcorso/pslibrary',
            'commit': gen.COMMIT, 'license': 'GPL-2.0-or-later'}
    json.dump({'meta': meta, 'recipes': recipes}, open(OUT, 'w'), indent=0)
    els = sorted({r['element'] for r in recipes})
    print(f'{len(recipes)} recipes for {len(els)} elements -> {os.path.relpath(OUT, gen.HERE)} ({os.path.getsize(OUT) // 1024} KB)')


if __name__ == '__main__':
    main()
