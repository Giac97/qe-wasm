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

## Bundled LDA set (`web/public/pseudo/`, 15 files: Al As B C(×2) Cu Fe Ga Ge H Mg N Ni O Si)
Files from the Quantum ESPRESSO pseudopotential library (pseudopotentials.quantum-espresso.org, `upf_files/`). Checked: the home
page, `/legacy_tables` and `/home/unified-pseudopotential-format` contain no licence or copyright statement, and neither do the
UPF headers of the bundled files. **Open question:** ask the QE developers about the terms before public deployment, or replace
these files with pslibrary (GPL v2+) equivalents.

## Not about pseudopotentials, but found while checking
The app ships a WebAssembly build of Quantum ESPRESSO, which is GPL (v2 or later). Hosting `web/dist` publicly is distribution of
that binary, so the corresponding source (QE source + `patches/` + build scripts) must be offered under the GPL. **Resolved
(M5):** the project is licensed GPL-3.0-or-later (`LICENSE`), and the app links to its source when built with `VITE_SOURCE_URL`.
