"""UPF header reader shared by pseudo-meta.py and fetch-pseudos.py."""
import re

FUNCTIONALS = {('SLA', 'PZ'): 'LDA', ('SLA', 'PW'): 'LDA', ('SLA', 'PW', 'PBX', 'PBC'): 'PBE', ('SLA', 'PW', 'PBE', 'PBE'): 'PBE', ('SLA', 'PW', 'PSX', 'PSC'): 'PBEsol'}


def functional_name(raw):
    parts = tuple(p for p in raw.upper().split() if p not in ('NOGX', 'NOGC'))
    for key, name in FUNCTIONALS.items():
        if parts == key:
            return name
    return ' '.join(parts) or 'unknown'


def header(path):
    text = open(path, errors='replace').read(200000)
    m = re.search(r'<PP_HEADER\s([^>]*?)/?>', text, re.S)
    if m and '=' in m.group(1):  # UPF v2: attributes
        attrs = dict(re.findall(r'(\w+)\s*=\s*"([^"]*)"', m.group(1)))
        kind = 'PAW' if attrs.get('is_paw', '').lower() in ('true', 't') else \
            'US' if attrs.get('is_ultrasoft', '').lower() in ('true', 't') else 'NC'
        return attrs['element'].strip(), kind, functional_name(attrs.get('functional', '')), float(attrs['z_valence'])
    # UPF v1: fixed lines inside <PP_HEADER> ... </PP_HEADER>
    body = re.search(r'<PP_HEADER>(.*?)</PP_HEADER>', text, re.S).group(1).splitlines()
    lines = [l for l in body if l.strip()]
    element = lines[1].split()[0]
    kind = lines[2].split()[0].upper()
    kind = {'US': 'US', 'PAW': 'PAW'}.get(kind, 'NC')
    func = functional_name(' '.join(lines[4].split()[:4]))
    zval = float(lines[5].split()[0])
    return element, kind, func, zval
