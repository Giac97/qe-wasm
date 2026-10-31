// Minimal reader for pw.x's data-file-schema.xml (output section only).
// Regex-based on purpose: the format is regular, and this runs in Node tests and in workers (no DOMParser there).

export const HARTREE_EV = 27.211386245988;

const num = (s) => parseFloat(s);
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([^<]*)</${name}>`));
  return m ? m[1].trim() : null;
};

/**
 * Returns {nelec, nbnd, lsda, fermi (eV)?, homo (eV)?, lumo (eV)?, kpts: [[kx,ky,kz]] (2π/a),
 *          weights (normalised to 1), eigenvalues: [[eV...]] per k (up then down for LSDA), spinFactor}
 */
export function readOutputXml(xml) {
  const out = xml.slice(xml.lastIndexOf('<band_structure>'));
  const lsda = tag(out, 'lsda') === 'true';
  const nbnd = lsda ? +(tag(out, 'nbnd_up') || tag(out, 'nbnd')) : +tag(out, 'nbnd');
  const ev = (name) => { const v = tag(out, name); return v == null ? null : num(v) * HARTREE_EV; };
  const kpts = [], weights = [], eigenvalues = [];
  const re = /<ks_energies>\s*<k_point weight="([^"]+)">([^<]+)<\/k_point>[\s\S]*?<eigenvalues size="\d+">([^<]+)<\/eigenvalues>/g;
  for (const m of out.matchAll(re)) {
    weights.push(num(m[1]));
    kpts.push(m[2].trim().split(/\s+/).map(num));
    eigenvalues.push(m[3].trim().split(/\s+/).map((x) => num(x) * HARTREE_EV));
  }
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  // LSDA: each k-point lists the spin-up bands, then the spin-down bands
  const up = lsda ? eigenvalues.map((e) => e.slice(0, nbnd)) : null;
  const down = lsda ? eigenvalues.map((e) => e.slice(nbnd)) : null;
  return {
    nelec: num(tag(out, 'nelec')),
    nbnd,
    lsda,
    fermi: ev('fermi_energy'),
    homo: ev('highestOccupiedLevel'),
    lumo: ev('lowestUnoccupiedLevel'),
    kpts,
    weights: weights.map((w) => w / wsum),
    eigenvalues,
    up, down,
    spinFactor: lsda ? 1 : 2,
  };
}
