// Reader for UPF v2 pseudopotential files (the parts the views need). Radial functions are on the file's mesh (bohr);
// potentials in Ry; PP_BETA/PP_CHI are r·β(r) and r·χ(r); PP_RHOATOM is 4πr²ρ(r); PP_NLCC is the partial core ρ_c(r).

const numbers = (s) => s.trim().split(/\s+/).map((x) => parseFloat(x.replace(/[dD]/, 'e')));
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/(\w+)="\s*([^"]*?)\s*"/g)].map((m) => [m[1], m[2]]));

/** All elements whose name starts with `name` (PP_BETA.1, PP_BETA.2 …): [{attr, data}]. */
function blocks(text, name) {
  const re = new RegExp(`<(${name}(?:\\.\\d+)?)(\\s[^>]*)?>([\\s\\S]*?)</\\1>`, 'g');
  return [...text.matchAll(re)].map((m) => ({ attr: attrs(m[2] || ''), data: numbers(m[3]) }));
}
const one = (text, name) => blocks(text, name)[0] || null;

export function readUpf(text) {
  const header = attrs(text.match(/<PP_HEADER[\s\S]*?\/?>/)?.[0] || '');
  if (!header.z_valence) throw new Error('not a UPF v2 file');
  const r = one(text, 'PP_R').data, rab = one(text, 'PP_RAB').data;
  return {
    element: header.element, type: header.pseudo_type, functional: header.functional?.trim(), zval: +header.z_valence,
    coreCorrection: /true/i.test(header.core_correction || ''),
    r, rab,
    local: one(text, 'PP_LOCAL')?.data || null,
    betas: blocks(text, 'PP_BETA').map((b) => ({ label: b.attr.label, l: +b.attr.angular_momentum, rc: +b.attr.cutoff_radius, rcus: +(b.attr.ultrasoft_cutoff_radius || b.attr.cutoff_radius), values: b.data })),
    chi: blocks(text, 'PP_CHI').map((b) => ({ label: b.attr.label, l: +b.attr.l, occ: +b.attr.occupation, values: b.data })),
    rhoatom: one(text, 'PP_RHOATOM')?.data || null,
    nlcc: one(text, 'PP_NLCC')?.data || null,
    aeNlcc: one(text, 'PP_AE_NLCC')?.data || null,
  };
}
