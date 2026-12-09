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

/** Species pseudopotential file names listed in the ATOMIC_SPECIES card of an input. */
export function pseudosOf(input) {
  const m = input.match(/ATOMIC_SPECIES[^\n]*\n([\s\S]*?)(?=\n\s*(ATOMIC_POSITIONS|K_POINTS|CELL_PARAMETERS|OCCUPATIONS|CONSTRAINTS|HUBBARD)|$)/i);
  if (!m) return [];
  return m[1].split('\n').map((l) => l.replace(/!.*/, '').trim().split(/\s+/)).filter((p) => p.length >= 3).map((p) => p[2]);
}

// Namelist variables of pw.x that inputs here use or that students are likely to type (for "did you mean …?" hints).
const PW_VARIABLES = `calculation title verbosity restart_mode wf_collect nstep iprint tstress tprnfor dt outdir wfcdir prefix lkpoint_dir
max_seconds etot_conv_thr forc_conv_thr disk_io pseudo_dir tefield dipfield lelfield nberrycyc lorbm lberry gdir nppstr lfcp gate
ibrav celldm A B C cosAB cosAC cosBC nat ntyp nbnd tot_charge starting_charge tot_magnetization starting_magnetization ecutwfc ecutrho
ecutfock nr1 nr2 nr3 nr1s nr2s nr3s nosym nosym_evc noinv no_t_rev force_symmorphic use_all_frac occupations one_atom_occupations
starting_spin_angle degauss smearing nspin noncolin ecfixed qcutz q2sigma input_dft exx_fraction screening_parameter exxdiv_treatment
x_gamma_extrapolation ecutvcut nqx1 nqx2 nqx3 localization_thr lda_plus_u lda_plus_u_kind Hubbard_U Hubbard_J0 Hubbard_alpha
Hubbard_beta edir emaxpos eopreg eamp angle1 angle2 constrained_magnetization fixed_magnetization lambda report lspinorb
assume_isolated esm_bc esm_w esm_efield esm_nfit lgcscf vdw_corr london_s6 london_rcut ts_vdw_econv_thr xdm xdm_a1 xdm_a2
space_group uniqueb origin_choice rhombohedral zgate relaxz block block_1 block_2 block_height
electron_maxstep scf_must_converge conv_thr adaptive_thr conv_thr_init conv_thr_multi mixing_mode mixing_beta mixing_ndim
mixing_fixed_ns diagonalization diago_thr_init diago_cg_maxiter diago_david_ndim diago_full_acc efield efield_cart efield_phase
startingpot startingwfc tqr real_space
ion_positions ion_velocities ion_dynamics pot_extrapolation wfc_extrapolation remove_rigid_rot ion_temperature tempw tolp delta_t
nraise refold_pos upscale bfgs_ndim trust_radius_max trust_radius_min trust_radius_ini w_1 w_2
cell_dynamics press wmass cell_factor press_conv_thr cell_dofree`.split(/\s+/).filter(Boolean);

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** A hint for a pw.x error message, or null: the closest real variable for a misspelt one. */
export function errorHint(message) {
  const m = message.match(/bad line in namelist &(\w+):\s*"\s*([A-Za-z_][\w()]*)/i);
  if (m) {
    const name = m[2].replace(/\(.*$/, '').toLowerCase();
    let best = null, bd = 3;
    for (const v of PW_VARIABLES) { const dd = editDistance(name, v.toLowerCase()); if (dd < bd) { bd = dd; best = v; } }
    if (best && best.toLowerCase() !== name) return `“${m[2]}” is not a pw.x variable of &${m[1]}. Did you mean “${best}”?`;
    return `“${m[2]}” is not a variable that pw.x knows in &${m[1]}: check its spelling and that it belongs to this namelist.`;
  }
  if (/is not in the library/.test(message)) return 'Pick or upload a file on the Pseudopotentials tab, or correct the file name in ATOMIC_SPECIES.';
  return null;
}
