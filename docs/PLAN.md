# Plane-Wave Lab: plan for v0.2

## Status & resume here (updated 2026-10-31, after offline/cache/IR)

### Done
- [x] **M0 (before this plan):** `pw.x` → WebAssembly. Patches, ABI shims, 229-input native comparison: 211 agree, 0 differ.
      The app has 6 lessons and a sandbox. See README.
- [x] **M1** Groundwork G1–G5 (systems registry, pseudopotential metadata, XML reader, `#lesson/system` URLs, per-system state)
      and system selection for lessons 1, 2, 4, 5.
- [x] **M2** B: DOS beside the bands (verified against native `dos.x`), and I2: pin & compare.
- [x] **M3** A: system selection for lessons 3 (insulator × metal pickers) and 6 (H₂O, NH₃, CH₄), plus I5: Brillouin-zone viewer.
- [x] **M4** P1: Pseudo Finder with an on-demand SSSP 1.3.0 PBE mirror (68 elements, licences checked: `docs/PSEUDO-LICENSES.md`).
- [x] **M5** C: guided/expert sandbox, I17: structure import (XYZ/POSCAR/CIF), fitted cost estimate. Project licensed GPL-3.0-or-later.
- [x] **M6** New lessons: I8 magnetism, I10 molecular dynamics, I11 vibrations, I12 2D materials.
- [x] **Layout revamp:** lessons grouped (Foundations · Solids · Molecules & motion · Free play) with per-group progress, compact
      rows, ←/→ in the header, a drop-down course menu on phones.
- [x] **Step editor (requested 2026-10-31):** every pw.x input of a multi-step task is editable, one tab per step. Lessons 5 and 10
      show scf / nscf / bands; edited later steps are kept per slot until Reset. The guided sandbox previews all steps (bands, EOS);
      Expert mode edits, adds, renames and removes steps (`! ==== step N: label ====` markers), and an expert workflow
      ending in a `bands` step is shown as a band structure + DOS.
- [x] **M7** I9 LDA vs PBE lesson (Solids, after EOS) for Si, C, Al: two equations of state, one per functional, with
      pslibrary 1.0.0 twins (PBE = the SSSP file, LDA generated from the same recipe by `tools/gen-pslibrary.py`).
- [x] **M8** I6 + I7: `projwfc.x` and `pp.x` as lazily loaded wasm modules (4.6 MB each). Bands lesson: PDOS per species × l in
      the DOS panel and fat bands; lesson 1: valence density as an isosurface and a bond-plane map. Expert workflows can add
      `[projwfc]` / `[pp]` steps. Both programs match native output exactly at printed precision (`tools/compare-post.py`).
- [x] **M11** (requested 2026-10-31) "Build a pseudopotential" lesson (new group *Under the hood*): `ld1.x` in wasm; Si, C, Al;
      r_c per channel and local channel → generate → test (4 configurations) → crystal cutoff scan with the new file;
      orbitals AE vs PS, log-derivatives with a ghost check, "use it in the sandbox".
- [x] **M9** I14 faster engine: `-O3` + wasm SIMD128 + FFTW 3.3.10 (SIMD codelets, `FFTW_ESTIMATE`) + `wasm/fastblas.c`:
      0.61–0.63× the time of the old build on k-point workloads, 0.87–0.90× on ultrasoft/Γ (`tools/bench.py`, interleaved).
- [x] **Pseudopotential generator** (requested 2026-10-31): sidebar group *Tools*; any element H–Pu from 308 pslibrary
      1.0.0 recipes, editable, download or use in the sandbox.
- [x] **Fix (2026-10-31):** the guided sandbox's bcc and honeycomb prototypes crashed the builder (registry entries without
      an experimental `ref.a`, since M6); the sandbox e2e now clicks every prototype.
- [x] **M10** Tests and docs: `make test`, `make e2e` (`e2e/all.sh`), `make bench`; README with screenshots
      (`e2e/screenshots.mjs` → `docs/img`), speed table, testing section; layout: foldable Background / questions and
      result cards.
- [x] **M12** Pseudopotential views (lesson 12 and the generator, `components/PseudoViews.jsx`): plane-wave content of every
      valence orbital, AE vs PS, with the cutoff marked (Si 3s: 10 vs 370 Ry for 99.9 % of the norm); local potential next to
      −2Z_val/r and −2Z/r; projectors; AE/PS valence, core and partial-core charges; atomic levels with the core greyed out.
      Not done: ld1.x's Bessel-basis test as a curve (idea 5).
- [x] **Licence-clean pseudopotentials (2026-10-31):** the 15 QE-library LDA files of unknown licence are replaced by files
      generated here (`tools/gen-lda-set.py`): pslibrary 1.0.0 (H B C N O Mg Fe Ni Cu Ga Ge As, ultrasoft) and own
      Troullier–Martins NC recipes (Al, Si, C). Validated natively (`tools/validate-lda-set.py`) and in every lesson window;
      details and numbers in `docs/PSEUDO-LICENSES.md`.
- [x] **Guided pp.x in the sandbox (2026-10-31):** builder section "5 · Visualise": valence density, orbital |ψ|² (any band,
      HOMO/LUMO presets, extra bands added automatically), spin density; isosurface + a cut in the ab/ac/bc planes.

- [x] **I15/I16 offline + result cache (2026-10-31):** installable PWA (service worker precache, manifest), programs handed
      to the worker by the main thread so they work offline; IndexedDB result cache with replay, 200 MB cap, sidebar
      *Storage* card (offline state, cache on/off, size, Clear). `e2e/offline.mjs`: replay 1.0 s vs 5.3 s computed (EOS Si),
      changed input recomputed, C scf with the network off.
- [x] **IR spectra (2026-10-31):** lesson 11 *Infrared spectra* (H₂O, CO₂, CO) and an *IR spectrum* task for molecules in
      the guided sandbox: relax + ±0.02 Å displacements (`irPlan`: 8 runs for H₂O/CO₂, 2 for CO, 6(n−1) in general), Born
      charges from Makov–Payne dipoles, intensities in km/mol, Lorentzian spectrum with experimental lines, mode animation,
      box-size slider. Validated against native DFPT (`web/test/ir.test.js`). CO₂ added to the registry (refs `fromSummary`).
      LDA, 12 bohr: H₂O 1528 / 3649 / 3758 cm⁻¹, 75 / 5 / 74 km/mol; CO₂ 614 (×2) / 1343 (silent) / 2387.

- [x] **⇩ .zip per calculation (requested 2026-10-31):** inputs (all of them, as run), pseudopotentials with sources and
      licences, outputs once run, `run.sh` for native QE, README. Checked by `e2e/download.mjs`: native `run.sh` gives the
      app's scf energy (Si: −35.6075105 vs −35.607511 Ry), the generator's ld1.x job writes its UPF into `pseudo/`.

- [x] **IR in the ⇩ .zip (2026-11-01):** `results/modes.csv` + `equilibrium.xyz`, `ir.py` (reproduces the app from its
      outputs; native finite differences = wasm to 0.1 cm⁻¹), DFPT cross-check run by `run.sh` (relax at 1.5× cutoff, ph.x,
      dynmat.x `asr='no'`). CO₂, 12 bohr: DFPT 642 / 1350 / 2360 cm⁻¹ vs FD 634 / 1348 / 2387; intensities bend 0.57 vs 0.53,
      asym. stretch 15.1 vs 12.6 (D/Å)²/amu. H₂O: DFPT 1539 / 3703 / 3814, 1.88 / 0.10 / 1.83 vs FD 1528 / 3649 / 3758,
      1.78 / 0.12 / 1.76. IR-active threshold raised to 2 % of the strongest band (FD noise ~1 % on the CO₂ symmetric stretch).

- [x] **Page design (2026-11-01):** lesson results first (generic run numbers + SCF chart merged into a compact *Last run*
      card), *Runs* log with per-run status and time, controls above the Background text, stale results dimmed, phone bottom
      bar for Run, contrast tokens raised to WCAG AA (light `--faint` 2.3 → 4.6:1, new `--accent-text` 5.1:1).
      Not done (from the proposal): Learn/Set up/Results tabs on phones, a planned-run preview before the first run,
      a folding icon-rail sidebar.
- [x] **Look + GitHub Pages (2026-12-08):** Inter / JetBrains Mono bundled (offline), light/dark/auto theme button (charts
      redraw on switch), SVG icons instead of emoji/glyphs, filled sliders, visible keyboard focus, reduced-motion, one-time
      welcome card on lesson 1, touch-sized targets on phones. `make pages` (`tools/deploy-pages.sh`) builds and force-pushes
      `web/dist` to `gh-pages`; checked under a `/QE-wasm/` sub-path with a plain static server: scf run, SSSP index,
      service-worker scope, offline reload. Deployed by the user (2026-12-08); `make pages` no longer relinks (no `pw` dependency).
- [x] **Inside the SCF loop (requested 2026-12-08):** lesson 13 (*Under the hood*), Si / Al / MgO. Opt-in pw.x patch
      (`pwlab_scf_dump` in `PW/src/electrons.f90`, env `PWLAB_SCF_DUMP`) saves every iteration's ρ_in, ρ_out, V_H, V_Hxc,
      V_loc, levels and energy terms; one run (Si ≈ 3 s, MgO ≈ 6–8 s). Five stations per iteration (loop diagram, Play,
      timeline): density maps with a shared scale (log for MgO's semicore), V along a line, levels vs converged, ρ_out − ρ_in,
      accuracy and the actual mixing step vs β, energy table. Reader checked against pw.x (electron count, Hartree energy,
      HOMO; Broyden's first step = β). Engine: per-step `env`, `keep` → `results[i].binary`.
- [x] **Visualization revamp (requested 2026-12-08):** 3D: shared stage (room environment, neutral tone mapping, fog,
      render on demand), glossy atoms, two-tone bonds, cell labels, element legend, reset/rotate/PNG, click two atoms for a
      distance (MgO Mg–O 2.106 Å = a/2 ✓). Charts: real canvas fonts, cursor tooltip, labels-only legends, nearest-series
      focus, PNG/CSV export.
- [x] **ELF lesson + mixing schemes (requested 2026-12-09):** lesson 4 *Where electrons pair up* (Foundations): pp.x ELF and
      density, maps (lone-pair / bond planes, 0.75–1 detail scale), profiles, 3D isosurface; Si, C, Al, MgO, H₂O, NH₃, CH₄.
      New NC pseudopotentials H, N, O, Mg (US ELF is wrong near the core, see AGENTS.md). Numbers, native = wasm: Si/C 0.95
      at the bond centre, Al cell average 0.50, MgO 0.68 / 0.85 (O shell), lone pairs H₂O 0.92 at 0.59 Å, NH₃ 0.95 at 0.84 Å,
      CH₄ none (0.26). SCF loop: mixing scheme (Broyden / +TF / +local-TF) and smearing controls, an Al(001) slab (7 layers,
      30 bohr vacuum): plain mixing jumps to ~300 Ry in iteration 2 and pushes 6.8 of 21 electrons into the vacuum,
      19 iterations; local-TF 15, smooth (native). Slab stations show planar averages.
- [x] **Website (requested 2026-12-09):** start page with an animated SCF loop from a real pw.x run (Si, `scf-si.json`,
      27 kB gzipped, loaded lazily), feature cards, course overview, "Continue" to the last lesson; static `about.html`;
      `og.png` + absolute `og:image` from the deploy script; offline storage opt-in (core 12.5 MB raw on install, the rest
      when used or with "Save everything"); "Report a problem" (sidebar, next to errors) opens a pre-filled GitHub issue.
      Fixed on the way: software-WebGL stalls after isosurface runs (see AGENTS.md), the cause of flaky e2e clicks.
      `e2e/landing.mjs` added to `e2e/all.sh`.
      The animation ends with a results stage from the same run (stress and forces on, SCF unchanged): E = −35.60627 Ry,
      HOMO→LUMO 5.57→6.99 eV at 6 k-points, P = −24.8 kbar, forces zero, bond-centre density 0.57 e/Å³ (25× the
      interstitial), and the four energy terms as bars; then it starts again.
- [x] **Fresh-eyes review fixes (2026-12-09):** an independent agent tested the site (15 runs, phone/desktop, both themes,
      keyboard). Fixed: cutoff lesson (energy not variational with NLCC/US: signed error on an asinh axis, text corrected,
      verified natively: C monotonic, Si/Al rise first; "converged at" never counts the reference; |ΔP| on a log axis),
      lesson-1 MgO with the NC set (semicore Mg had put the density maximum on the cation), EOS warning when the minimum is
      at the sampled edge (Cu), SCF-loop timeline bars, labels without uppercase (a₀), missing JSX spaces, Storage count
      (cache write awaited), full error text in a banner with "did you mean" for misspelt variables, generator (radii
      checked before ld1.x, edited recipes renamed "-edited", opens with Si), phone layout (compare tables, card heads, menu
      closes on Escape/Back), DOS "not computed" region, tiles keep their units, unknown routes, level diagram (fixed width,
      round ticks), slabs not repeated along the vacuum, small SCF chart axis, aria state for toggles and tabs, skip link,
      landing headings, run-time hint next to Run (`web/src/lessons/timings.json` from `tools/lesson-timings.mjs`).
      Not done: Al isosurface cut at the cell faces; hints/answers for the questions (teacher mode).

Verification at this point (`make e2e`, 2026-10-31 evening): 50 lesson × system slots in headless Chrome, all values within
their windows; six slots (cutoff/Cu, eos/GaAs, eos/MgO, relax/NH3, vibrations/H2O, vibrations/CO) over their *time* budget
because the machine was loaded (load ≈ 8): an interleaved A/B against the previous commit's build gave the same times
(cutoff/Cu 36–40 s for both). Pins, Finder, sandbox (incl. IR), step-editor, post-processing, edge-case and offline scripts
pass; 45 unit tests. Earlier: `make compare` 211/229 agree, 0 differ; `tools/compare-post.py` clean.

### Next
- [ ] **Not started:** I13 combined binary, I1/I3/I4 (not selected).
- [ ] **IR intensities at 30 Ry are not converged for CO₂:** asymmetric stretch 12.6 (D/Å)²/amu by finite differences at
      30 Ry, 14.3 at 45 Ry, DFPT 15.1 at 45 Ry (H₂O is fine within ~6 %). Options: 40–45 Ry for CO₂ (cost ×1.6–2), or say
      so in the lesson as a convergence lesson. Decide with the user.
- [ ] Vibrations lesson: its relaxation still uses `forc_conv_thr = 1e-4`, which made BFGS wander for H₂O in the IR study
      (Makov–Payne, 12 bohr); check whether the default 1e-3 makes it faster without changing the frequencies.

### Open questions (need a decision or a source)
- **Reference values without a verified source:** Fe/Ni moments, Si/diamond Raman lines, GaAs/MgO bulk moduli, molecular bond lengths.
  Summary-derived (`fromSummary`) values to re-check: Si B, Al B, Cu a (Wikipedia gives both 3.615 and 3.597 Å), Cu B, CO stretch,
  graphene v_F, h-BN gap, CO₂ modes (667 / 1388 / 2349 cm⁻¹). No verified source yet for IR intensities.
- **Git:** the first commit is on `master`; work continues on `dev`.
- **More LDA twins?** `tools/gen-pslibrary.py` can generate an LDA twin for every SSSP element that comes from pslibrary
  (families `100*`, `031*`). MgO for lesson M7 would need Mg/O from the 0.3.x recipes and ~50 Ry: not done.

### How to resume
1. Read `AGENTS.md` (commands, layout, traps), then this section.
2. Start the build container: `make toolchain` (creates or starts `qewasm`). Then `make pw`, `make pseudos`, `make web`.
   A fresh clone needs `make QE=/path/to/QE` once, about 10 min.
3. `make serve`, then the e2e scripts in `e2e/` and `cd web && npm test`. "Done" is defined at the end of `AGENTS.md`.
4. For any new physics: measure in Node first (`build/node/pw.x.js`, see `scratch/`-style feasibility scripts), then build the
   lesson, then add windows to `e2e/expect.mjs`. Cite reference values from pages actually read; never from memory.

## Milestone log

**Licence-clean pseudopotentials + guided pp.x.**
- Own NC recipes needed a *local d* channel: with local p, Si/Al/MgO lattice constants were 1–4 % off. Single-projector NC
  recipes for Ga/Ge/As (3d in the core) were unstable, Mg NC gave MgO −1.6 %: those come from pslibrary (Mg with 2s2p semicore,
  Ga with 3d). Old vs new a₀: Si −0.54 → −0.76 %, Ge −0.73 → −0.45 %, GaAs −1.87 → −0.79 %, MgO −0.49 → −1.11 % (AE LDA ≈ −1 %).
- Physics the lessons now show differently: LDA closes the Ge gap at Γ (the old file gave an indirect 0.4 eV); GaAs has 18 valence
  electrons and a 0.30 eV LDA gap (old: 8, 0.92 eV); H₂O relaxes to 0.973 Å / 105.1° and vibrates at 1529/3653/3763 cm⁻¹ (exp.
  1595/3657/3756; old 1493/3563/3704). Molecule lessons needed higher cutoffs (relax 40, vibrations 30 Ry; the old 25 Ry gave
  O–H 1.017 Å with the new files).
- Cost: GaAs lessons ≈ 2× slower (Ga 3d), Cu/Ni/MgO pairs 1.5–2×; budgets raised accordingly (`e2e/expect.mjs`).

**M12 done.** Pseudopotential views. The plane-wave content is computed in JS (`qe/radial.js`): spherical Bessel transform of
r·χ(r) on ld1.x's radial grid, missing norm 1 − (2/π)∫₀^√E f(q)² q² dq / ∫χ² dr; tested against the analytic Gaussian
and against Si (pseudo 3s 10 Ry, all-electron 370 Ry; C 2p 30 vs 45 Ry, which is why carbon stays hard). Power series for
j_l(x) below x = 1: the closed form for l = 3 loses all digits to cancellation there. ld1.x's own `*.q` files were not used:
they damp the tails and stop at 100 Ry. `qe/upf.js` reads UPF v2 (local potential, projectors, charges, NLCC).

**M9 done.** Faster engine; profile first (V8 `--cpu-prof` on a `--profiling-funcs` build): QE's internal FFTW codelets took
50–60 % of k-point runs, reference `zgemm` 15–20 %, `qvan2` 28 % of the ultrasoft Γ run.
- **Measured (interleaved best of 3, ratios to the old `-O2` build):** `-O3` 0.96–1.02; + SIMD128 0.89–0.94; + fastblas
  0.83–0.93; + FFTW3 SIMD 0.64–0.88; all together **0.61–0.63** (Si scf, Si nscf 16³, GaAs bands) and 0.87–0.90 (Cu US, H₂O Γ).
  Results identical to every printed digit; `make compare` and `tools/compare-post.py` clean afterwards.
- **FFTW3:** `FFTW_MEASURE` never returns in wasm (an hour of CPU on the first plan); `FFTW_ESTIMATE` is patched in.
  Scalar FFTW3 alone was *slower* than QE's internal FFT; the SIMD codelets make the difference.
- **fastblas:** `zgemm`/`dgemm` for the cases QE uses ('N','N', 'C'/'T','N' with 2×2 SIMD dot-product blocks), plain loops for
  the rest; 819 random cases vs naive GEMM, worst error 2e-15.
- **Browsers:** wasm SIMD is required (Chrome/Edge 91+, Firefox 89+, Safari 16.4+); others get a clear message.
- **Build infrastructure:** variant builds in their own directories; `wasm-fc` passes `-Xflang` pairs to flang only;
  fresh configures stay offline (empty `.git` marker files in the exported submodules).
- **Not done:** threads (needs COOP/COEP and OpenMP on wasm), an optimised `qvan2`, BLIS/OpenBLAS.

**M11 done.** ld1.x playground.
- **Port:** one more QE interface bug: `dmxc` (optional 5th argument) called without an explicit interface in
  `atomic/src/c6_tfvw.f90`; fixed with `USE xc_lib, ONLY: dmxc`. wasm ld1.x vs native: UPF to 5e-12, orbitals to 1e-11
  (up to sign), log-derivatives to 9e-8, test energies identical.
- **Physics checked natively first:** 1 mRy/atom in the crystal at Si r_c 1.5/1.6 → 50 Ry, 2.0/2.2 → 30, 2.6/2.8 → 20 Ry;
  C 1.7/1.8 → 50 Ry, 1.3/1.4 → 80 Ry; the worst transferability error grows with r_c (Si 2.4 → 9.2 mRy, C 7.6 → 42 mRy for
  r_c 1.5 → 3.2 and 1.0 → 2.2 bohr). The lesson reproduces the native numbers (Si 30 Ry, 2.73 mRy; C 80 Ry, 9.72 mRy).
- **Cost:** 2–6 s for generation, test and 7–8 pw.x runs.
- **Worker:** files under `/work` are now carried between steps (not only `tmp/`), generated UPFs go to `/pseudo`; `outputs`
  holds only files a step created or changed.
- **Not done:** ultrasoft/PAW generation, nonlinear core correction, a semicore choice, scattering-state references.

**M8 done.** Post-processing programs.
- **Build:** `build-qe.sh` links a list of programs (pw, projwfc, pp; `dos`, `ld1` also mapped). pp.x had two QE argument-count
  bugs that wasm-ld turns into traps: `plot_3d_bspline` called with an extra `rhotot` (chdens_module.f90), and `errore` without
  its error code (adduscore.f90). Both fixed in the patch.
- **Validation:** wasm vs native on Si: all 5 PDOS files, the stdout projections and the cube file agree in every printed digit.
  The JS PDOS (from the `filproj` file, broadened like the total DOS) matches native `pdos_atm` files to < 1 % of the peak (unit test).
- **Cost:** projwfc.x 0.3–0.7 s, pp.x < 1 s per run; first use downloads 4.6 MB.
- **App:** steps carry `program`; runs return `outputs`. Bands lesson = scf → nscf → projwfc → bands → projwfc (fat bands with
  `lsym=.false.`). Lesson 1 = scf → pp.x (cube): isosurface in the structure view (marching tetrahedra, wrapped onto the drawn
  atoms) + (1-10)/(001) plane map. Expert sandbox: `[projwfc]`/`[pp]` steps, results shown like in the lessons.
- **Not done:** PDOS/fat bands in the *guided* sandbox bands task; |ψ|² of single bands (`plot_num = 7`); hover-sync between fat
  bands and the BZ view.

**M7 done.** LDA vs PBE lesson + multi-step input editor.
- **Fair comparison:** both functionals use pslibrary 1.0.0 files made from the same recipe. The generator was validated by also
  regenerating the PBE files: native energies agree with the SSSP originals within 0.015 mRy (Si, Al, C).
- **Results (wasm, 5 volumes ±3.5 %, Si 25 / C 40 / Al 25 Ry):** a₀ LDA / PBE / exp.: Si 5.403 / 5.470 / 5.431 Å, C 3.536 / 3.573 / 3.567 Å,
  Al 3.987 / 4.042 / 4.046 Å; B₀ LDA > PBE in all three. Identical to native 7-volume fits to 0.001 Å.
  Reduced cutoffs checked natively against the SSSP ones (Δa₀ < 0.001 Å, ΔB₀ < 1 %).
- **Cost:** 10 SCF runs without stress; Si 45 s, Al 41 s, C 22 s in Chrome, above the usual 30 s (window 60 s).
- **Step editor:** see Status. `pathFromKpoints` labels hand-made band paths (Γ, fractional coordinates, A|B at jumps).

**M6 done.** Four new lessons, all verified in headless Chrome against expectation windows.
- **Magnetism (Fe, Ni, O₂):** Fe 2.29 μB, −495 meV/atom vs non-magnetic, E(M) scan in 30 s; Ni 0.73 μB, −78 meV/atom;
  O₂ singlet−triplet 0.90 eV (exp. a¹Δg 0.9773 eV; spin-restricted singlet with smearing, else the SCF oscillates).
- **MD (H₂O, CO):** conserved-energy drift ~5 meV over 24 steps at dt = 20 a.u.; CO frequency from the bond-length
  oscillation 2182 cm⁻¹.
- **Vibrations (H₂O, CO, Si, C):** finite differences with the translational sum rule and symmetry reduction (H₂O 8 runs).
  H₂O 1493/3563/3704 (exp. 1595/3657/3756), CO 2149 (exp. 2143), Si 501, C 1287 cm⁻¹. Normal modes are animated.
- **2D (graphene, h-BN):** gapless Dirac point at K, v_F = 0.86 × 10⁶ m/s; h-BN gap 4.77 eV (exp. 5.9–6.4).
- **References not found (shown as such):** Fe/Ni moments and the Si/diamond Raman lines; v_F, the h-BN gap and CO are summary-derived.
- **New bundled LDA files** from the QE library: Fe, Ni, B, N. Their licence is the same open question as for the other bundled files.

**M5 done.** Guided/expert sandbox (C) and structure import (I17); project licensed GPL-3.0-or-later.
- **Builder:** 11 prototypes, 8 molecules, XYZ/POSCAR/CIF import with symmetry expansion; tasks scf/relax/vc-relax/bands+DOS/EOS;
  LDA (bundled) or PBE (SSSP). State lives in the input's first line (`! Plane-Wave Lab builder …`).
- **Smoke test:** all 54 runnable prototype×accuracy×functional cases run in wasm pw.x; the 6 others are refused for lack of an LDA file.
- **Cost model:** the plan's "within ×2" was not met. After fitting 54 runs, 41/54 are within ×2 and 90% within ×2.5 (worst ×3.7);
  the error is mostly the unknowable number of SCF iterations. The UI shows a ½×–2× range and judges the traffic light on
  1.5× the estimate. In-browser checks: Si scf 4 s est / 4.5 s measured, CH₄ relax 22 / 21.6 s, Si bands+DOS 14 / 8.8 s.
- **Deviation:** red (> 4 min or > 3 GB) blocks Run in Guided mode only; Expert mode can still run it.
- **Known weakness:** lattice-constant guesses from covalent radii are poor for ionic compounds (SrTiO₃: 4.52 Å vs exp. ~3.9 Å);
  the UI says so and suggests vc-relax.

**M4 done.** P1 Pseudo Finder with an on-demand mirror of **SSSP 1.3.0 PBE efficiency** (D5).
Licences checked first (`docs/PSEUDO-LICENSES.md`). The mirror has 68 elements up to Bi, without lanthanides and actinides
(MalteSachs licence unverifiable). Files are md5-verified, and all 68 run in wasm pw.x. Open licence items:
- the bundled QE-library LDA files have no stated licence;
- **the project needs a LICENSE compatible with QE's GPL before public deployment**.

**M3 done.** Lesson 3 now uses two pickers (insulator ∈ {Si, C, MgO} × metal ∈ {Al, Cu}, composite slots
`kpoints/Si+Al`, low cutoffs, 18–49 s). This replaces the two-picker idea of §2 with a generic `pickers` lesson field. Lesson 6 has H₂O, NH₃, CH₄
with symmetry-trap starts (linear H₂O, planar NH₃ = inversion transition state 128 meV up, squashed CH₄ restores Td), plus pins with an
energy-difference tile. Bond lengths have no verified experimental source yet (CCCBDB returned HTTP 500), so only angles are referenced:
H₂O 104.48° (gas phase), NH₃ 106.7°, CH₄ 109.47° (exact). The old "0.957 Å, 104.5°" values typed from memory were removed.
I5 Brillouin-zone viewer: Structure / Brillouin-zone toggle; zone, high-symmetry points, irreducible k-points (folded into the zone), band path.
Hover-sync with the band plot was not done.
30 lesson × system slots pass.

**M2 done.** Lesson 5 is now scf → nscf (12³ insulators, 24³ metals) → bands, with a DOS panel aligned
to the bands, a live broadening slider (default 0.3 eV), and an integrated-DOS electron count (8.00 for every semiconductor,
3.00 for Al). The JS DOS matches native `dos.x` on the same eigenvalues to 0.02% of the peak (unit test with fixtures).
Pin & compare (I2) works in lessons 2, 4 and 5. EOS plots moved to V/V_exp with per-atom energies so different materials share axes.
Bands lesson runs now take 10–23 s (was 2–15 s).

**M1 done.** Groundwork G1–G5 and system selection for lessons 1, 2, 4 and 5 are in place:
20 lesson × system slots, all within e2e windows and < 21 s each.
Notes from M1:
- `pseudo-cutoffs.json` "normal" values for Si/Al/C were wrong: measured 28/20/90 Ry, not 16/16/60.
- The experimental references come from Wikipedia pages (Ioffe was unreachable: TLS certificate error).
  GaAs and MgO bulk moduli have no verified source yet and are shown as "—".
- Four values were read from page summaries and are marked `fromSummary` (Si B, Al B, Cu a, Cu B). Cu a in particular needs a
  primary source: Wikipedia gives both 3.615 and 3.597 Å.

---

Requested features:

- **A.** Choose among a few systems in each lesson, each giving different results.
- **B.** A density of states (DOS) panel beside the band structure.
- **C.** An easy/hard switch for the sandbox: a guided input builder versus writing the input by hand.

Section 8 lists optional ideas to choose from. Section 7 lists decisions that need your input; each has a recommended default.

---

## 0. Feasibility measurements

Every system proposed below was run with the current wasm `pw.x` under Node: four jobs in parallel on the dev machine,
LDA pseudopotentials from the QE library. Times are wall-clock, per step.

| System | Settings | Time | Result |
|---|---|---|---|
| C diamond scf | NC vbc, 40 Ry, 4³ | 2.3 s | P = −520 kbar at 40 Ry vs −259 kbar at 60 Ry → **far from converged**: carbon is "hard" |
| Ge scf + bands | NC bhs, 20 Ry | 2.4 + 6.9 s | **indirect gap 0.40 eV, conduction minimum at L**; 0.57 eV at Γ (exp. 0.74 eV at L / 0.80 eV at Γ) |
| GaAs scf + bands | NC bhs, 20 Ry | 4.5 + 9.6 s | **direct gap 0.92 eV at Γ** (exp. 1.52 eV) |
| C scf + bands | NC vbc, 40 Ry | 2.0 + 2.9 s | **indirect gap 3.96 eV**, minimum along Γ–X (exp. 5.47 eV); 5.66 eV at Γ |
| Al scf + bands | NC vbc, 15 Ry | 2.1 + 2.4 s | metal, nearly free-electron bands, E_F = 8.26 eV |
| Cu scf | US, 30/240 Ry, 8³ | 2.2 s | metal with d bands, 29 k-points |
| MgO scf | Mg NC + O US, 30/240 Ry | 2.1 s | ionic insulator, 19 SCF iterations (slow mixing) |
| Fe bcc, spin-polarised | US, 30/240 Ry, 8³ | 4.0 s | **2.29 μB** (exp. 2.22 μB) |
| Si scf + nscf 16³ (for DOS) | 14 Ry, 8 bands | 2.1 + 5.8 s | DOS workflow is affordable |
| NH₃ relax | US N, 25 Ry | 9.9 s | 7 BFGS steps |
| CH₄ relax | US C, 25 Ry | 8.4 s | 6 BFGS steps |
| CO₂ relax | US C/O, 25 Ry | **47 s** | 23 BFGS steps from a poor start. Too slow as is; needs a better starting geometry (re-measure) |
| Graphene scf + bands | US C, 30/240 Ry, 12×12×1, c = 4a | 7.0 + 26 s | **gapless Dirac point at K, at E_F (±0.02 eV)**. The bands step needs a coarser path (~40 k) to fit 15 s |
| H₂O MD, 30 steps × 20 a.u., 600 K | US O, 25 Ry, `nosym` | 40 s | conserved energy drifts by 0.06 mRy over 30 steps. **MD requires `nosym=.true.`** (random velocities break symmetry → `checkallsym` error) |

Two findings that shape the plan:

- **Size budget.** The nine extra pseudopotentials total about 3.1 MB, with the ultrasoft N, O, C and Fe at about 0.5 MB each.
  On top of the 8.4 MB wasm, that is acceptable.
- **No cutoff metadata.** These old QE-library UPF files contain no recommended cutoffs (the header says 0 Ry). Cutoffs therefore have to come from
  our own curated table (A.2), which the easy builder also needs.

---

## 1. Shared groundwork (needed by A, B and C)

| # | Change | Files |
|---|--------|-------|
| G1 | **Systems registry.** One record per material/molecule: structure generator, pseudopotentials, default cutoffs and k-grid, occupations, number of valence electrons, reference data with sources, and short notes for the guide text | new `web/src/systems/index.js` |
| G2 | **Pseudopotential metadata.** Extend `pseudos.json` to `{element, file, functional, type (NC/US/PAW), zValence, cutoffs: {low, normal, high} for wfc and rho, mass}`. Generated by a new `tools/pseudo-meta.py` (reads UPF headers) and merged with a hand-curated cutoff table | `web/src/pseudos.json`, `tools/pseudo-meta.py` |
| G3 | **Expose QE's XML output to lessons.** `ctx.run` currently returns parsed stdout only. Attach `run.xml` (the worker already returns `data-file-schema.xml` per step), plus a small `qe/xml.js` that extracts eigenvalues, k-weights, Fermi energy, spin and number of electrons | `App.jsx`, `qe/xml.js` |
| G4 | **URL state.** The hash becomes `#lesson/system`, so a link opens a lesson with a given system already selected | `App.jsx` |
| G5 | **Per-system result memory.** Results are stored per lesson *and* per system, so switching Si → GaAs → Si does not lose the Si run | `App.jsx` |

---

## 2. Feature A: system selection in lessons

### UX
- A **"System" picker** at the top of the controls card: a row of chips showing formula and structure type, e.g.
  `Si ◇ diamond`, `GaAs ◇ zincblende`, `Al ▢ fcc`. The selected chip also shows a one-line description
  (e.g. "polar semiconductor, direct gap").
- Changing the system regenerates the input, resets the sliders to that system's defaults (cutoffs differ a lot between Si and C),
  swaps the reference values in the result tiles, and updates a short **"About this system"** note in the guide.
  Lesson text and questions stay the same; a few questions may get system-specific variants.
- A **"Compare systems"** mini-table at the bottom of each lesson lists every system already run in this session with its key results
  (e.g. a₀, B₀ and error vs. experiment for each one in lesson 4). This is where the pedagogical payoff of "different results" happens.

### Systems per lesson (proposal)

| Lesson | Systems | Why these teach something |
|---|---|---|
| 1 First SCF | **Si**, **C** (diamond), **Al**, **MgO** | covalent vs. metallic vs. ionic; MgO needs about 19 SCF iterations vs. 5 for Si, a good prompt for mixing questions |
| 2 Cutoff | **Si** (soft), **C** (hard: needs about 70 Ry), **Al**, **Cu** (ultrasoft: introduces `ecutrho`) | "first-row elements and 3d metals are hard"; ultrasoft pseudopotentials trade a higher `ecutrho` for a lower `ecutwfc` |
| 3 k-points | insulator ∈ {**Si**, **C**, **MgO**} vs. metal ∈ {**Al**, **Cu**} | pick one of each; the d-band metal Cu converges differently from free-electron Al |
| 4 EOS | **Si**, **C**, **Ge**, **GaAs**, **Al**, **Cu**, **MgO** | the LDA overbinding trend across bonding types; B₀ ranges from about 75 GPa (Ge) to about 440 GPa (C) |
| 5 Bands (+DOS) | **Si** (indirect, X), **Ge** (indirect, L), **GaAs** (direct, Γ), **C** (wide gap), **Al** (metal) | the three textbook gap types plus a metal; all fcc, so one k-path serves them all |
| 6 Relax | **H₂O**, **NH₃**, **CH₄**, (**CO₂** if it passes the timing check) | bent / pyramidal / tetrahedral; CH₄ starting from a distorted tetrahedron shows symmetry restoration |

Reference values (lattice constant, B₀, gaps, magnetic moment, molecular geometries) go into the registry, each with a
citation field. **To do:** check every number against a citable source before release (CRC Handbook / Landolt–Börnstein for
lattice constants and gaps; NIST CCCBDB for molecular geometries). Do not ship numbers typed from memory.

### Implementation steps
1. G1/G2: registry and metadata, plus download the 9 pseudopotentials into `web/public/pseudo/`.
2. Lesson API: lessons declare `systems: ['Si', 'C', ...]`. `template(values, system)` and `controls(system)` take the system,
   so slider ranges are per system (C's cutoff slider goes to 100 Ry).
3. Generalise the input generators in `lessons/common.jsx` into the registry (`fcc`, `diamond`, `zincblende`, `rocksalt`, `molecule`).
4. Make the k-point lesson (3) a two-picker layout (insulator + metal).
5. Lesson 4 EOS: scan around the system's reference lattice constant instead of the hard-coded 10.2 bohr; convert V → a with a
   per-lattice factor (fcc: V = a³/4).
6. Lesson 5: occupied-band count from the registry (or from `nelec`); label the CBM position for any path (already generic).
7. "Compare systems" table component, fed from the G5 store.

**Acceptance:** every lesson × system runs headless in < 30 s, and its key result falls inside a stored window
(e.g. Ge gap 0.3–0.5 eV); the e2e script asserts these windows (see §6).

---

## 3. Feature B: DOS beside the band structure

### Workflow (lesson 5 and the sandbox)
`scf` (6³) → **`nscf`** (uniform grid: 12³ for insulators, 16–20³ for metals, `nbnd` = bands + 4) → `bands` (path).
The three steps run in one job; the worker already carries `outdir` between instances. Measured cost for Si: +5.8 s.
The bands step comes after the nscf step and only needs the charge density, which nscf does not modify.

### DOS computation: in JavaScript, from the XML (recommended, see D2)
- Read eigenvalues and k-weights from the nscf step's `data-file-schema.xml`: `<ks_energies>` → `<k_point weight>` +
  `<eigenvalues>` in Hartree; spin-polarised runs list up then down.
- Gaussian-broadened DOS on a 0.01 eV grid, with a **broadening slider (σ = 0.02–0.3 eV) that updates instantly without re-running**.
  That is a teaching point in itself: too little σ gives spiky noise, too much washes out van Hove features.
- Show the **integrated DOS** as a thin second line; it must reach `nelec` at E_F (a built-in sanity check that students can read).
- Energy zero: the VBM for insulators, E_F for metals (nscf Fermi energy from the XML), the same reference as the bands.

### Layout
- Bands card becomes `[ bands plot (≈ 3/4) | DOS panel (≈ 1/4) ]` sharing the energy axis. uPlot cannot draw a rotated plot, so
  the DOS panel is a small SVG/canvas component. The bands plot reports its y-range and plot-area box through a uPlot
  `setScale`/`draw` hook, and the DOS panel uses identical vertical mapping, so the two line up pixel for pixel, including when resized.
- Occupied part filled with the accent colour, empty part outlined in cyan, a dashed E_F / VBM line across both panels,
  and hover showing E and DOS(E).
- On phones the DOS stacks under the bands, with the same y-range kept.

### Steps
1. `qe/xml.js` (G3) and `qe/dos.js` (broadening, integration), with node unit tests against `dos.x` output from the native QE build.
2. `components/DosPanel.jsx`, plus a bbox-sharing hook in `Plot.jsx`.
3. Lesson 5: insert the nscf step, add a σ slider and a tile "DOS at E_F" (non-zero only for metals: a nice Al vs. Si contrast).
4. Sandbox: show bands/DOS automatically when the steps include `nscf`/`bands` (easy mode offers "bands + DOS" directly).

**Acceptance:** for Si, the JavaScript DOS agrees with native `dos.x` (Gaussian, same σ) to within 2% in peak positions and heights,
and the integrated DOS equals 8.00 ± 0.02 electrons at the VBM.

---

## 4. Feature C: sandbox easy/hard mode

### Switch
A segmented control in the sandbox header: **Guided** | **Expert**. Expert mode is today's editor.
Guided mode shows the builder on the left (instead of Guide/Input tabs), and the generated input in a read-only preview tab.

### Guided builder: sections, top to bottom
1. **Structure**: a gallery of prototype cards with small 3D thumbnails:
   - *Elements*: fcc, bcc, simple cubic, hcp, diamond
   - *Binaries*: rocksalt, zincblende, CsCl, wurtzite
   - *Molecules* (in a box): H₂, N₂, CO, H₂O, NH₃, CH₄, CO₂
   - Species drop-downs list only elements with available pseudopotentials (bundled or uploaded).
   - The lattice parameter auto-fills from a reference table (or a Vegard-style guess from covalent radii), and stays editable.
     For hcp/wurtzite there are c/a and u fields.
   - Options: supercell n₁×n₂×n₃ and a "rattle atoms" toggle (random displacement, to make relaxations interesting).
2. **Task**: SCF energy · Relax atoms · Relax atoms + cell · Band structure + DOS · Equation of state (reuses lesson 4's machinery).
3. **Electrons**: insulator / metal, **auto-detected** (odd electron count or any metallic element → metal), with an override.
   Metals add smearing (type + width). Magnetism: off / ferromagnetic, with starting moments pre-filled for Fe, Co, Ni and O₂.
4. **Accuracy**: Fast / Normal / Accurate. Cutoffs are the maximum over species from the metadata table (G2). The k-grid comes from a
   k-spacing of 0.5 / 0.35 / 0.25 Å⁻¹ via nᵢ = ⌈|bᵢ| / Δk⌉; molecules always use Γ.
5. **Advanced** (collapsed): `conv_thr`, `mixing_beta`, `nbnd`, `ecutrho` multiplier, `forc_conv_thr`, functional (read-only:
   comes from the pseudopotentials, with a warning if species disagree).

### Cost estimate (the "traffic light")
- N_pw ≈ Ω·(2E_cut)^{3/2}/(6π²) in Ry atomic units (Ω in bohr³); work ∝ N_k·N_bands·N_pw·log N_pw; memory ∝ N_k·N_bands·N_pw.
- Calibrate a single constant from the §0 benchmark table, plus the 229-input comparison log, which has timings for varied systems.
- Show "≈ 4 s · 60 MB" in green / amber (> 30 s) / red (> 3 min or > 3 GB, which blocks the run with an explanation and suggests lowering
  the accuracy or the supercell).

### Validation (inline messages)
Atoms closer than 0.5 × the sum of covalent radii · ultrasoft/PAW species without `ecutrho ≥ 8·ecutwfc` (auto-fixed) ·
mixed functionals across pseudopotentials · missing pseudopotential · nelec odd without smearing or spin.

### Switching between modes
- Guided → Expert: copies the generated input, which starts with a comment header
  `! Plane-Wave Lab builder state: <base64 JSON>`.
- Expert → Guided: if the text still hashes to what the builder produced, restore the builder silently. Otherwise ask:
  "Discard your edits and return to the builder?" (see D3). Parsing arbitrary inputs back into the form is out of scope.

### Results
The view is selected by task: energy tiles · relaxation trajectory + path plot · bands + DOS · EOS fit. These are the same components the
lessons use, so the code should be shared rather than duplicated.

### Files
`web/src/sandbox/` → `prototypes.js` (lattice + Wyckoff-style sites per prototype, via `ibrav` to keep symmetry),
`molecules.js`, `builder.js` (state → steps[]: pure functions, unit-tested), `cost.js`, `GuidedBuilder.jsx`,
`Gallery.jsx`; `l7-sandbox.jsx` gains a mode switch.

**Acceptance:** every prototype × {Fast, Normal} with a default element choice generates an input that runs in node wasm without
error (a script loops over them). Cost estimates fall within a factor of 2 of measured time on that set.

---

## 5. Milestones (original numbering, superseded by §11)

| Milestone | Content | Estimate |
|---|---|---|
| M1 | G1–G5, Feature A for lessons 1, 2, 4, 5 (+ the 9 pseudopotentials, reference values with sources) | 1–1.5 days |
| M2 | Feature B (nscf step, XML, DOS panel, σ slider, unit test vs. `dos.x`) | 0.5–1 day |
| M3 | Feature A for lessons 3 and 6 (two-picker, molecules; CO₂ timing) | 0.5 day |
| M4 | Feature C (builder, prototypes, cost model, validation, mode switch) | 2–2.5 days |
| M5 | Tests: e2e assertions per system, builder smoke script; README/AGENTS update | 0.5 day |

The estimates are wall-clock agent work; the main uncertainty is calibrating the cost model and curating reference values.

---

## 6. Testing changes

- `e2e/run-lessons.mjs` → loop over lesson × system and **assert result windows** stored next to the reference data. Today it
  only prints values.
- `node --test web/src/**/*.test.js`: XML parsing, DOS, the builder generator, `setParam`/`setCard`, and the Birch–Murnaghan fit on synthetic data.
- `tools/builder-smoke.mjs`: generate every prototype input and run it with `build/node/pw.x.js`.
- The rest of the "Done means" list in AGENTS.md is unchanged.

---

## 7. Decisions needed (recommended default in bold)

| # | Question | Options |
|---|---|---|
| D1 | Pseudopotential library (*superseded by §11: hybrid*) | **(a) keep QE-library LDA (pz) files**: consistent with the current lessons, small, measured above · (b) move to a modern PBE set (SSSP efficiency or PseudoDojo): better accuracy and published cutoff hints, but every lesson needs re-tuning and licences need checking per file |
| D2 | DOS method | **(a) in JS from nscf eigenvalues, Gaussian broadening**: no new binary, interactive σ · (b) port `dos.x` (tetrahedron method, +~8 MB download or a combined binary, see I13) |
| D3 | Expert → Guided after edits | **(a) confirm and discard edits** · (b) disable the switch back once edited · (c) attempt to parse the input into the form (only for builder-shaped inputs) |
| D4 | Systems per lesson | **as in the §2 table** · or fewer (3 per lesson) to keep the UI calm |

---

## 8. Proposed optional ideas

**Selected on 2026-10-30 (✅):** I2, I5, I6, I7, I8, I9, I10, I11, I12, I14, I17, plus **P1 Pseudo Finder** (§9).
Not selected: I1, I3, I4, I13, I15, I16.

### Learning features
- **I1 Quiz checkpoints.** "Enter the cutoff where E is converged to 1 mRy/atom", auto-checked against the student's own run, with feedback and hints. *~1 day*
- ✅ **I2 Pin & compare.** Pin a result and overlay the next run (bands at two cutoffs, EOS of two systems, smearing types). *~0.5 day*
- **I3 Shareable exercises.** Encode lesson, system, controls and edited input in the URL; a teacher mode can hide answers and lock controls. *~0.5–1 day*
- **I4 Lab report export.** Download a Markdown/PDF report with inputs, key numbers and plots of everything run in a session. *~1 day*

### Physics & visualisation
- ✅ **I5 Brillouin-zone viewer.** 3D first Brillouin zone with the high-symmetry path and the (irreducible) k-grid. Pure JS. *~1 day*
- ✅ **I6 Projected DOS / fat bands.** Port `projwfc.x` (same build recipe) and colour bands by s/p/d or atom character. *~1.5 days*
- ✅ **I7 Charge-density isosurfaces.** Port `pp.x`, read the cube file and draw marching-cubes surfaces in three.js (bonding charge in Si, lone pairs in H₂O). *~1.5–2 days*
- ✅ **I8 Magnetism lesson.** bcc Fe ferromagnetic vs. non-magnetic energy and moment (measured: 4 s, 2.29 μB), plus spin-resolved DOS once B exists. *~0.5 day*

### More lessons
- ✅ **I9 Exchange–correlation lesson.** LDA vs. PBE for a₀, B₀ and the band gap (needs a few PBE pseudopotentials alongside the LDA ones). *~1 day*
- ✅ **I10 Molecular dynamics lesson.** Animated MD of a small molecule or Si cell; energy conservation vs. time step; temperature. *~1 day*
- ✅ **I11 Vibrations without `ph.x`.** Frozen-phonon finite differences: H₂O normal modes vs. IR frequencies, or the Si optical phonon at Γ. *~1 day*
- ✅ **I12 2D materials.** Graphene in a slab: Dirac cone in the bands, vacuum convergence. *~1 day; needs timing check*

### Engineering
- **I13 Combined binary.** Link `pw.x` + `dos.x` + `projwfc.x` + `pp.x` into a single wasm with a program dispatcher (renamed Fortran
  `main`s), so the extra programs don't each add ~8 MB. *~1 day*
- ✅ **I14 Faster engine.** `-msimd128` and an optimised BLAS (OpenBLAS generic or BLIS for wasm), measured against the current 1.3× native. *~1–2 days, uncertain*
- **I15 Offline classroom mode.** PWA with a service worker caching wasm and pseudopotentials; works without wifi after first load. *~0.5 day*
- **I16 Result cache + pre-baked runs.** IndexedDB keyed by input hash; ship precomputed results for lesson defaults so pages open instantly. *~0.5–1 day*
- ✅ **I17 Structure import** in the guided builder: XYZ, POSCAR, P1 CIF. *~1 day*

---

## 9. P1 Pseudo Finder (requested)

### What the browser can and cannot fetch (checked 2026-10-30)
| Source | Format | CORS (`Access-Control-Allow-Origin`) | Usable from the browser? |
|---|---|---|---|
| pseudopotentials.quantum-espresso.org (`upf_files/`) | UPF | **none** | ❌ blocked by the browser |
| pseudo-dojo.org tarballs | UPF/psp8 in `.tgz` | none (301 redirect) | ❌ |
| GitHub `PseudoDojo/*` repos via raw.githubusercontent / jsDelivr | **psp8 only** (+ `djrepo` cutoff hints) | `*` | ⚠️ fetchable, but QE cannot read psp8 (no psp8 reader in `upflib`) |
| Materials Cloud (SSSP) | UPF | not verified (archive record URL to check) | ❓ |

So "fetch from the web" cannot mean "fetch any library URL from the student's browser". The design is:

1. **Our own mirror, fetched on demand.** `tools/fetch-pseudos.py` downloads curated sets at *build* time into
   `web/public/pseudo-library/<set>/` and writes `index.json` (element, file, functional, type, zValence, cutoff hints, size,
   source URL, licence). Nothing is downloaded by the browser until a student picks a file, so the 3–25 MB mirror costs only
   hosting space. Same origin, so no CORS issues, and it works with any static host.
2. **Finder UI** (Pseudopotentials tab and guided builder): a periodic table coloured by availability. Filters: functional
   (LDA/PBE/PBEsol), type (NC/US/PAW), relativistic (SR/FR); "recommended" badge; cutoff hints and file size per entry. *Add* fetches the
   file from the mirror into the session.
3. **Fallback for anything not mirrored:** a "Get from source" button that opens the official page in a new tab, with the existing
   drag-and-drop to add the downloaded file.
4. **Optional** (only if a source verifiably sends CORS headers): a direct "fetch from URL" field. No third-party CORS proxies.

### Steps
`tools/fetch-pseudos.py` (sets defined in `tools/pseudo-sets.toml`; verifies the UPF parses by running a 1-atom scf in node wasm) →
`index.json` → `PseudoFinder.jsx` (periodic table, filters, detail drawer) → hook into the guided builder's species pickers →
licence/attribution page generated from `index.json`.

### Licences (blocking for D5)
Mirroring is redistribution. Every set needs its licence recorded and shown. Before choosing a set, check:
PseudoDojo (believed to be CC BY 4.0), SSSP (aggregates GBRV, pslibrary, SG15, Dojo… each with its own terms), and the QE library files (mixed, often
no explicit licence). **Do not mirror a set until its terms are confirmed.**

---

## 10. Implementation outline for the selected ideas

**I2 Pin & compare.** A 📌 button on every result card stores `{label, system, controls, data}` in the per-lesson store (G5).
Plot components take `overlays[]`, drawn as dashed or faded series in the same colour family, with a legend entry per pin. Up to 3 pins.
Works for bands (overlay two systems or two cutoffs), EOS, convergence and DOS.

**I5 Brillouin-zone viewer.** `qe/bz.js` builds the Wigner–Seitz cell of the reciprocal lattice (Voronoi: intersect the half-spaces of
the 26 nearest G vectors, clip, build faces). A three.js view shows the BZ wireframe, the high-symmetry points with labels, the band path
(highlighted live as you hover the bands plot), and the k-grid points (full grid faint, irreducible points bright, with weights
encoded as size). Lessons 3 (k-points) and 5 (bands) get it as a tab next to the structure.

**I6 PDOS / fat bands** (port `projwfc.x`). Generalise `build-qe.sh` to a list of programs (`pw projwfc pp dos?`). Same objects; only
`projwfc.f90.o` + `libqe_pp.a` are new. The signature-mismatch check must pass for each program. In the worker,
programs are separate wasm modules, **lazy-loaded** on first use (each ~8 MB since I13 was not selected; re-evaluate I13 if
download size becomes a complaint). Output: parse `projwfc.x` stdout (|ψ|² projections per k and band) and the `*.pdos_*` files
→ PDOS stacked by l/atom next to the bands; fat bands = line width ∝ projection. Validate against native `projwfc.x`.

**I7 Charge-density 3D** (port `pp.x`). `pp.x` with `plot_num = 0` (total density), `7` (|ψ|² of a band) and `output_format = 6`
(cube). JS cube parser → marching cubes (`three/examples/jsm/objects/MarchingCubes` or a small custom one) → isosurface with an
isovalue slider, plus a 2D slice plane with a colour map. Lessons: Si covalent bonds (density along the bond), H₂O lone pairs,
graphene π orbitals (band 4 at K). The cube file size for a 72³ grid is about 3 MB of text; fine in a worker.

**I8 Magnetism lesson.** Systems: bcc Fe (FM vs. NM: ΔE and moment, measured 4 s per run), fcc Ni, optional O₂ (triplet ground state:
`tot_magnetization = 2` vs. 0). Plots: energy vs. constrained `tot_magnetization` (a Stoner-like curve), plus spin-up/down DOS mirrored
(uses B). Needs the Fe pseudopotential (678 KB, already measured) and Ni.

**I9 LDA vs PBE lesson.** The same systems run with LDA and PBE pseudopotentials: a₀, B₀ and gap, side by side, with the "LDA overbinds, PBE
underbinds" pattern. Needs a PBE set for Si, C, Ge, GaAs, Al, Cu, MgO, which ties directly to P1/D5 (mirror a PBE set). Uses I2 pins to overlay the EOS curves.

**I10 Molecular dynamics lesson.** `calculation='md'`, `nosym=.true.` (measured requirement), H₂O at 300–1000 K, 30–60 steps
(≈ 40 s for 30 steps). Live view: animated trajectory (reuses the relax slider + autoplay), energies Ekin / Epot / conserved vs. time,
temperature trace. Experiments: time step 10/20/40 a.u. → energy drift (40 a.u. should visibly drift), and the effect of `tempw`. Parse
`Ekin + Etot (const)` and `temperature` from stdout.

**I11 Vibrations (frozen phonon).** H₂O: displace each atom ±δ along x, y, z (with symmetry, about 6–9 independent SCFs × ~1.5 s); build the
Hessian from Hellmann–Feynman forces; mass-weight; diagonalise in JS (3×N = 9: Jacobi); show 3 modes (bend, symmetric/asymmetric stretch)
as animated arrows and frequencies vs. experiment (≈ 1595, 3657, 3756 cm⁻¹; check sources). Si: frozen optical phonon at Γ
(one displacement, E(u) parabola → ω ≈ 15.5 THz exp.). No `ph.x` needed.

**I12 Graphene / 2D.** Measured: Dirac point exactly at K and E_F. Lesson: bands Γ–M–K–Γ with a zoom on the cone, Fermi velocity from
the slope (≈ 0.8–1.0 × 10⁶ m/s), and a vacuum-size convergence mini-scan (c = 3a…6a). Optional hBN as a contrast (gapped; needs B and N
pseudopotentials). Reduce the bands step from 76 to ~40 k-points to fit a 15 s budget.

**I14 Faster engine.** Experiment matrix, timing each variant on 5 reference inputs (Si scf, GaAs bands, Cu scf, H₂O relax, Si nscf):
(a) `-msimd128` for C and Fortran (flang: check the target-feature flag is accepted for wasm32), (b) `-O3`, (c) BLIS or OpenBLAS
generic kernels built with emcc instead of reference BLAS, (d) wasm-opt `-O3` post-link. Keep only what gives > 10%, and check that
`make compare` stays clean. Threads (OpenMP via wasm pthreads) are out of scope: they need COOP/COEP headers, and OpenMP in flang
on wasm is unproven.

**I17 Structure import** (guided builder). Parsers: XYZ (molecule → box with 6 Å vacuum, `assume_isolated`), POSCAR/CONTCAR (lattice +
direct/Cartesian), CIF restricted to P1 or with `_symmetry_equiv_pos_as_xyz` expansion (apply ops, dedupe within 1e-3). Imported structures
become `ibrav=0` with `CELL_PARAMETERS`. Species are mapped to pseudopotentials through the Finder (P1). Validation reuses the guided-builder checks.

---

## 11. Revised milestones (selected scope)

| Milestone | Content | Estimate |
|---|---|---|
| ✅ M1 | Groundwork G1–G5 + **A** (systems) for lessons 1, 2, 4, 5 | 1–1.5 d |
| ✅ M2 | **B** DOS + **I2** pin & compare | 1–1.5 d |
| ✅ M3 | **A** for lessons 3, 6 + **I5** BZ viewer | 1.5 d |
| ✅ M4 | **P1** Pseudo Finder (mirror script, index, UI, licences) | 1–1.5 d (+ licence checks) |
| ✅ M5 | **C** guided/expert sandbox + **I17** structure import | 3 d |
| ✅ M6 | New lessons **I8** magnetism, **I10** MD, **I11** vibrations, **I12** graphene | 3–4 d |
| ✅ M7 | **I9** LDA vs PBE (needs the PBE set from M4) | 1 d |
| ✅ M8 | Program ports: **I6** projwfc.x (PDOS/fat bands), **I7** pp.x (density 3D) | 3 d |
| ✅ M11 | ld1.x playground lesson: build a pseudopotential, check it, use it in pw.x | 3 d |
| ✅ M9 | **I14** faster engine experiments | 1–2 d |
| ✅ M10 | Tests (assertion windows for every lesson × system, builder smoke, unit tests), docs | 1 d |

The ordering keeps every milestone shippable. M6–M9 are independent of each other once M1–M4 exist.

### Decisions changed or added
| # | Question | Recommendation |
|---|---|---|
| D1 | Pseudopotential library | **(c) hybrid**: keep the measured LDA set for the existing lessons; add a mirrored **PBE set** via P1 for I9, the sandbox and the guided builder |
| D5 | Which sets to mirror for P1 | **SSSP efficiency PBE** (UPF, well-tested cutoffs) *if* its component licences allow redistribution; otherwise PseudoDojo NC in UPF form from pseudo-dojo.org (CC BY 4.0, to be confirmed), mirrored by the build script |
| D6 | Program ports without I13 | **separate lazy-loaded wasm per program** (~8 MB each, downloaded only when a feature needs it). Revisit I13 if size matters |
