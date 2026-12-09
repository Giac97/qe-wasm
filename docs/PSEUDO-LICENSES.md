# Pseudopotential licences (checked 2026-10-30)

Plane-Wave Lab redistributes pseudopotential files: a small bundled LDA set (`web/public/pseudo/`) and an on-demand
mirror of SSSP (`web/public/pseudo-library/`). This file records which licences apply and where each statement was read.

## SSSP 1.3.0 PBE efficiency (mirrored)

- **Record:** "A Standard Solid State Pseudopotentials (SSSP) library optimized for precision and efficiency", Materials Cloud
  Archive, DOI [10.24435/materialscloud:f3-ym](https://doi.org/10.24435/materialscloud:f3-ym), version 1.3.0 (April 2023).
  Record licence: CC BY 4.0 (record metadata, `rights`).
- **Per-family licences:** the record's `LICENSE.txt` says the data is CC BY 4.0 "except for some of the pseudopotentials for which
  license details are given below". It is copied next to the mirrored files.
- **Citation requested by the record:** G. Prandini, A. Marrazzo, I. E. Castelli, N. Mounet, N. Marzari, *npj Computational
  Materials* **4**, 72 (2018), DOI [10.1038/s41524-018-0127-2](https://doi.org/10.1038/s41524-018-0127-2).

| Family label in `SSSP_1.3.0_PBE_efficiency.json` | `LICENSE.txt` section | Licence | Independent check |
|---|---|---|---|
| `100US`, `100PAW`, `100PAW-low` | Pslibrary 1.0.0 | GPL v2 or later | ✅ github.com/dalcorso/pslibrary: GPL-2.0, "either version 2 of the License, or (at your option) any later version" |
| `031US`, `031PAW` | Pslibrary 0.3.1 | GPL v2 or later | same project as above |
| `GBRV-1.2`, `GBRV-1.4`, `GBRV-1.5` | GBRV | GPL v3 | ✅ physics.rutgers.edu/gbrv: "released under the gnu public license" (no version given there) |
| `SG15`, `SG15-1.1` | SG15 | CC BY-SA 4.0 | ⚠️ the SG15 web page states no licence; relying on SSSP's `LICENSE.txt` |
| `Dojo` | PseudoDojo | CC BY 4.0 | ⚠️ `LICENSE.txt` is internally inconsistent: it says "Attribution-ShareAlike" in words but "(CC BY 4.0)" and links the CC BY 4.0 legal code. Treated as CC BY 4.0, which is the stricter reading for attribution only |
| `Wentzcovitch` | Rare-earths Wentzcovitch | GPL v3 | not mirrored (lanthanides) |
| `THEOS` | not listed → record default | CC BY 4.0 | THEOS is the SSSP authors' group; the default clause applies |
| `MalteSachs` | not listed | unclear | **not mirrored**: actinide data from an external dataset, own terms not verifiable |

### What redistribution requires (and what the mirror does)
- **Every file unmodified:** md5 is checked against the SSSP JSON at fetch time.
- **Licence and attribution for every file:** family, original reference, licence name and URL in `index.json`, shown in the app
  next to each file. The record's `LICENSE.txt` is copied into the mirror folder.
- **SSSP citation and record DOI:** shown in the app and in the mirror's `index.json`.
- **CC BY-SA (SG15):** ShareAlike only binds adaptations; the files are distributed verbatim.
- **GPL files:** distributed as-is with the licence reference. A UPF file is its own source form.

## Bundled LDA set (`web/public/pseudo/`): licence-clean since 2026-10-31
Until commit 72e249c the app bundled 15 files from the QE pseudopotential library (`*.pz-vbc`, `*.pz-bhs`, `*.pz-rrkjus`, …)
whose licence could not be established (no statement on the site or in the files). They were replaced by files generated
here with a native `ld1.x` by `tools/gen-lda-set.py`, from two sources with a clear licence:

| Files | Source | Licence |
|---|---|---|
| `H B C N O Mg Fe Ni Cu Ga Ge As .pz-*_psl.1.0.0.UPF` (12, ultrasoft) | pslibrary 1.0.0 recipes (A. Dal Corso, github.com/dalcorso/pslibrary at commit `835dd64`), functional `pz` | GPL-2.0-or-later, like the recipes |
| `Al.pz-n-tm_pwlab.1.0.UPF`, `Si.pz-n-tm_pwlab.1.0.UPF`, `C.pz-tm_pwlab.1.0.UPF`, and (2026-12, for the ELF lesson) `H.pz-tm_pwlab.1.0.UPF`, `N.pz-tm_pwlab.1.0.UPF`, `O.pz-tm_pwlab.1.0.UPF`, `Mg.pz-n-tm_pwlab.1.0.UPF` (norm-conserving) | Plane-Wave Lab's own Troullier–Martins recipes (in `tools/gen-lda-set.py`, written into each file's `PP_INPUTFILE`) | GPL-3.0-or-later, as the rest of this project |

Validation (native pw.x, `tools/validate-lda-set.py`; old = the QE-library file it replaces):

| System | a₀ old → new (vs exp.) | 1 mRy/atom cutoff old → new | Notes |
|---|---|---|---|
| Si | −0.54 % → −0.76 % | 30 → 30 Ry | own NC: local d + NLCC (local p gave +0.90 %) |
| C (NC) | −1.13 % → −0.87 % | 100 → 80 Ry | own NC, local p |
| C (US) | −1.12 % → −0.85 % | 30 → 40 Ry | |
| Al | −2.26 % → −1.91 % | 25 → 25 Ry | own NC: local d + NLCC (local p gave +2.2 %) |
| Ge | −0.73 % → −0.45 % | 25 → 25 Ry | |
| GaAs | −1.87 % → −0.79 % | 35 → 60 Ry (a₀ converged at 40) | Ga with 3d in the valence; a 3d-in-core NC Ga was unstable |
| MgO | −0.49 % → −1.11 % | 50 → 50 Ry | Mg with 2s2p semicore; all-electron LDA ≈ −1 %, so the old value benefited from error cancellation |
| Cu | −1.73 % → −2.43 % | 25 → 60 Ry (a₀ converged at 40) | |
| Fe | −3.66 % → −3.70 %, M 2.20 → 2.14 μB | 35 → 50 Ry | |
| Ni | −2.80 % → −2.58 %, M 0.72 → 0.73 μB | 25 → 60 Ry (a₀, M converged at 40) | |
| H₂O, NH₃, h-BN | — | 70, 70, 60 → 45, 40, 45 Ry | the old NC H and B were the hard ones |

Own recipes also pass `ld1.x` transferability tests (s→p promotion and ionisation: |ΔE| ≤ 2.1 mRy for Si and Al, 9.7 mRy
for the ionised C²⁺, the hardest test) and the ghost check (no extra poles in the logarithmic derivatives). The norm-conserving
d-local recipes for Ga, Ge and As were rejected: their crystal SCF failed or scattered by several per cent.

## Generated pslibrary LDA files (`web/public/pseudo/*.pz-*_psl.1.0.0.UPF`, added 2026-10-31)
`Si.pz-n-rrkjus_psl.1.0.0.UPF`, `Al.pz-n-kjpaw_psl.1.0.0.UPF`, `C.pz-n-kjpaw_psl.1.0.0.UPF`, for the LDA-vs-PBE lesson.
Generated by `tools/gen-pslibrary.py` with the native `ld1.x` of the QE checkout (v7.5, develop, commit 9b01357) from the
recipes in github.com/dalcorso/pslibrary at commit `835dd64` (`us_ps_high.job`, `paw_ps_high.job`, functional `pz`).
- **Licence:** the recipes are GPL-2.0-or-later (pslibrary `License` file and script headers); the generated files are
  distributed under the same terms, with the recipe, script and generator named here, so that they can be rebuilt.
- **Check that the pipeline reproduces the published files:** the same script with functional `pbe` regenerates the SSSP PBE files
  of these three elements; native pw.x total energies agree within 0.015 mRy and pressures within 0.03 kbar (Si, Al, C bulk,
  8×8×8 k, SSSP cutoffs). The files are not byte-identical: the originals were made with ld1.x v5.1 (2014), so headers and
  the last printed digits of some values differ (e.g. 3S eigenvalue −0.794724 vs −0.794725 Ry).
- These three twins stay for the LDA-vs-PBE lesson; the general bundled set is described in the section above.

## Not about pseudopotentials, but found while checking
The app ships a WebAssembly build of Quantum ESPRESSO, which is GPL (v2 or later). Hosting `web/dist` publicly is distribution of
that binary, so the corresponding source (QE source + `patches/` + build scripts) must be offered under the GPL. **Resolved
(M5):** the project is licensed GPL-3.0-or-later (`LICENSE`), and the app links to its source when built with `VITE_SOURCE_URL`.
