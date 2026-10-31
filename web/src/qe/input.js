// Small helpers to edit pw.x input text programmatically.

const fmt = (v) => (typeof v === 'string' ? `'${v}'` : typeof v === 'boolean' ? (v ? '.true.' : '.false.') : String(v));

/** Set `key = value` inside &namelist (added before the closing "/" if missing). */
export function setParam(input, namelist, key, value) {
  const k = key.replace(/[()]/g, (c) => '\\' + c);
  const nl = new RegExp(`(&${namelist}\\b[\\s\\S]*?)(^\\s*/\\s*$)`, 'im');
  const m = input.match(nl);
  if (!m) {
    // namelist missing: insert it after the last namelist
    const lastSlash = [...input.matchAll(/^\s*\/\s*$/gm)].pop();
    const at = lastSlash ? lastSlash.index + lastSlash[0].length : 0;
    return input.slice(0, at) + `\n&${namelist}\n  ${key} = ${fmt(value)}\n/` + input.slice(at);
  }
  const body = m[1];
  const re = new RegExp(`((?:^|[\\s,])${k}\\s*=\\s*)('[^']*'|"[^"]*"|[^,\\s/]+)`, 'im');
  const newBody = re.test(body) ? body.replace(re, `$1${fmt(value)}`) : body.replace(/\s*$/, `\n  ${key} = ${fmt(value)}\n`);
  return input.slice(0, m.index) + newBody + m[2] + input.slice(m.index + m[0].length);
}

/** Replace a whole card (header line + its data lines) by `text`. */
export function setCard(input, name, text) {
  const lines = input.split('\n');
  const isHeader = (l) => /^\s*(&\w+|[A-Z][A-Z_]{3,})(\s|$|[({])/.test(l) && !/^\s*[A-Z][a-z]?\s+[-\d.]/.test(l);
  const start = lines.findIndex((l) => new RegExp(`^\\s*${name}\\b`, 'i').test(l));
  if (start < 0) return input.replace(/\n?$/, '\n' + text + '\n');
  let end = start + 1;
  while (end < lines.length && !isHeader(lines[end])) end++;
  while (end > start + 1 && !lines[end - 1].trim()) end--;   // keep trailing blank lines
  return [...lines.slice(0, start), ...text.replace(/\n$/, '').split('\n'), ...lines.slice(end)].join('\n');
}

/** Replace the pseudopotential file of every species of `element` in ATOMIC_SPECIES. */
export function setSpeciesFile(input, element, file, elementOf) {
  const lines = input.split('\n');
  const start = lines.findIndex((l) => /^\s*ATOMIC_SPECIES\b/i.test(l));
  if (start < 0) return input;
  for (let i = start + 1; i < lines.length; i++) {
    const t = lines[i].replace(/!.*/, '').trim();
    if (!t) continue;
    const f = t.split(/\s+/);
    if (f.length < 3 || /^[A-Z_]{4,}/.test(f[0])) break;
    if (elementOf(f[0]) === element) lines[i] = lines[i].replace(f[2], file);
  }
  return lines.join('\n');
}
