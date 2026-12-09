# QE-wasm · Plane-Wave Lab

Quantum ESPRESSO (`pw.x`, `projwfc.x`, `pp.x`, `ld1.x`), compiled to WebAssembly, running inside an interactive
teaching app. Everything runs in the browser on the student's machine: no server, no install.

![Band structure lesson: bands with orbital character next to the projected DOS](docs/img/bands.png)

```
make QE=/path/to/QE     # toolchain → LAPACK → patched source → pw.x.wasm → web app
make serve              # http://localhost:4173
```

`web/dist/` is a self-contained static site: ~10 MB loaded by the app (mostly `qe/pw.wasm`), plus a ~51 MB pseudopotential mirror whose files are fetched only when used. Any static host works:
GitHub/GitLab Pages, a university web space, or `python3 -m http.server`. It needs no special headers.

## The app

Status, roadmap and how to resume work: `docs/PLAN.md` (top section).

Fifteen guided lessons in four groups, plus a sandbox. Most lessons offer several materials (with a table comparing every system run), and results can be pinned and overlaid. Each lesson has theory, sliders that regenerate a real `pw.x` input
(editable), live SCF convergence, a 3D structure viewer and lesson-specific analysis:

| # | Lesson | Systems | What students see |
|---|--------|---------|-------------------|
| | **Foundations** | | |
| 1 | Your first SCF | Si, C, Al, MgO | the self-consistency cycle, mixing, Kohn–Sham levels; covalent vs metallic vs ionic, seen in the valence density (`pp.x`: isosurface + bond-plane map) |
| 2 | Basis-set convergence | Si, C, Al, Cu | E and P vs `ecutwfc`; hard first-row elements; ultrasoft `ecutrho`; stress converges more slowly than energy |
| 3 | k-points: insulator vs. metal | {Si, C, MgO} × {Al, Cu} | convergence with k; smearing; Brillouin-zone view of the irreducible k-points |
| 4 | Where electrons pair up (ELF) | Si, C, Al, MgO, H₂O, NH₃, CH₄ | electron localization function (`pp.x`) next to the density: covalent bonds (0.95), the uniform-gas value 0.5 in Al, closed shells in MgO, the lone pairs of H₂O and NH₃ and none in CH₄; uses norm-conserving pseudopotentials made for it |
| | **Solids** | | |
| 5 | Equation of state | Si, C, Ge, GaAs, Al, Cu, MgO | Birch–Murnaghan a₀, B₀, B′ vs experiment; LDA trends; stress vs −dE/dV (Pulay stress) |
| 6 | LDA vs PBE | Si, C, Al | two equations of state with pslibrary twins that differ only in the functional: LDA overbinds, PBE underbinds |
| 7 | Band structure + DOS | Si, Ge, GaAs, C, Al | indirect (X, L) vs direct (Γ) gaps, DOS with live broadening, projected DOS and orbital character (`projwfc.x`), the band-gap problem, free-electron Al |
| 8 | 2D materials | graphene, h-BN | Dirac cone and Fermi velocity, gap opened by sublattice asymmetry, vacuum convergence |
| 9 | Magnetism | Fe, Ni, O₂ | spin polarisation, Stoner E(M) curve, spin-resolved DOS, triplet oxygen |
| | **Molecules & motion** | | |
| 10 | Relaxing a molecule | H₂O, NH₃, CH₄ | forces and BFGS; VSEPR angle trend; symmetry traps (linear H₂O, planar NH₃ inversion barrier) |
| 11 | Vibrations | H₂O, CO, Si, C | frozen-phonon force constants, normal modes (animated), Γ optical phonons |
| 12 | Infrared spectra | H₂O, CO₂, CO | Born effective charges from Makov–Payne dipoles of the displaced runs, IR intensities (km/mol), broadened spectrum vs experimental lines, the IR-silent symmetric stretch of CO₂, box-size effect |
| 13 | Molecular dynamics | H₂O, CO | Verlet MD on the DFT surface, energy conservation vs time step, frequency from the trajectory |
| | **Under the hood** | | |
| 14 | Inside the SCF loop | Si, Al, MgO, Al(001) slab | one iteration station by station with the real data of the run (a small, opt-in pw.x patch saves every iteration): input density from free atoms, V_ion + V_H + V_xc along a line, Davidson threshold and Kohn–Sham levels, ρ_out − ρ_in maps, Broyden mixing vs β, Thomas–Fermi mixing schemes, smearing; an Al(001) slab where plain mixing shows charge sloshing (accuracy jumps to ~300 Ry, 7 of 21 electrons pushed into the vacuum) |
| 15 | Build a pseudopotential | Si, C, Al | `ld1.x`: all-electron atom, Troullier–Martins pseudisation with your r_c, log-derivatives (ghosts), transferability tests, the plane-wave content of true vs pseudo orbitals, potentials, charges and levels, then the crystal's cutoff convergence with the new file |
| | **Tools** | | |
| ⚙ | Pseudopotential generator | H … Pu | any element from one of 308 [pslibrary](https://github.com/dalcorso/pslibrary) 1.0.0 recipes (US/PAW, LDA/PBE/PBEsol); edit radii, energies, local potential, core correction or the raw `ld1.x` input; orbitals, log-derivatives, suggested cutoffs; download the `.UPF` or use it in the sandbox |
| | **Free play** | | |
| ∞ | Sandbox | anything | **Guided**: crystal prototypes, molecules or imported XYZ/POSCAR/CIF; scf, relax, vc-relax, bands+DOS, EOS, IR spectrum (molecules); accuracy presets; a cost estimate that blocks jobs too heavy for a browser; `pp.x` pictures of the density, any orbital |ψ|² or the spin density (3D surface + a cut in three orientations). **Expert**: any `pw.x` input. Pseudo Finder over the bundled LDA set, an on-demand SSSP PBE mirror (68 elements), or your own `.UPF` files |

**Offline and instant replays.** The production build is an installable web app: a service worker keeps the app, the QE
programs and the bundled pseudopotentials, so after one visit everything (including `projwfc.x`, `pp.x`, `ld1.x` once used)
works without a network. Finished runs are stored in a **result cache** (IndexedDB, up to 200 MB, oldest dropped first),
keyed by the program build, every step's input and the content of every pseudopotential: running the same thing again replays
the stored output in about a second. The sidebar's *Storage* card shows the offline state and the cache, with a switch and *Clear*.

**Take it with you.** The *.zip* button next to Run downloads the calculation: every input in the order it ran
(all 7 lattice constants of an EOS, all displaced runs of a vibration…), the pseudopotentials they name with their sources
and licences, the app's output of every step (plus XML and post-processing files) once it has run, and a `run.sh` that
repeats it with native Quantum ESPRESSO (`QE_BIN=/path/to/qe/bin sh run.sh`). Before a run it contains the inputs as they
stand; jobs the browser refuses as too heavy can be downloaded and run on a real machine. An IR spectrum also brings the
app's mode table, `ir.py` (the same finite-difference analysis in Python, for the app's or the native outputs) and a
native-only linear-response cross-check (`ph.x` + `dynmat.x` after a relaxation at 1.5× the cutoff), listed side by side.

Every input is visible and editable: multi-step tasks (scf → nscf → projwfc → bands, ld1 → pw) show one tab per step.
Lessons are small, self-contained modules in `web/src/lessons/`: a `template(values)` that writes the input,
an `execute(ctx)` that runs one or more QE jobs, and a `View` that plots the results. Adding one is
mostly physics and prose (see `AGENTS.md`, "Writing a lesson").

| | |
|---|---|
| ![Valence density of Si: isosurface of the bond network](docs/img/density.png) | ![Pseudopotential generator](docs/img/ppgen.png) |

## How the port works

| Piece | Choice |
|-------|--------|
| Fortran compiler | LLVM flang 23 with wasm32 support, from [r-wasm/flang-wasm](https://github.com/r-wasm/flang-wasm) (the webR toolchain), used through Docker |
| C / link | Emscripten 5 |
| BLAS / LAPACK | reference LAPACK 3.12.1, compiled with the same flang (`tools/build-lapack.sh`); `zgemm`/`dgemm` from `wasm/fastblas.c` |
| FFT | FFTW 3.3.10 built with Emscripten and its generic 128-bit SIMD codelets (`tools/build-fftw.sh`) |
| Parallelism | none: serial, no MPI, no OpenMP |
| Memory | 32-bit wasm, growable up to 4 GB; 16 MB stack for Fortran automatic arrays |
| Browser | `pw.x` runs in a Web Worker. Each step gets a fresh instance (QE's module state isn't re-entrant); the compiled module is cached, and files under `outdir` are handed from step to step so multi-step workflows work |

### Problems found and how they were fixed

wasm-ld does not tolerate a call whose signature differs from the callee's: the call becomes a trap.
Native ABIs ignore such mismatches, so they surfaced here for the first time:

1. **QE interface bugs** → `patches/0001-wasm-portability.patch` (worth upstreaming):
   - the internal FFTW driver's C functions return `int`, but their Fortran `BIND(C)` interfaces are subroutines;
   - `init_run.f90` calls `wannier_init()` without its required `hwwa` argument;
   - `move_ions.f90` and `fcp_relaxation.f90` pass an extra argument to `fcp_capacitance`;
   - `beefleg.h` declares `dgemv_` without the hidden length argument for `TRANS`;
   - `PP/src/chdens_module.f90` passes an extra argument to `plot_3d_bspline`; `PP/src/adduscore.f90` calls `errore` without its error code;
   - `atomic/src/c6_tfvw.f90` calls `dmxc` (optional fifth argument) without an explicit interface;
   - (cosmetic) `cptimer.c` uses `getrusage`, which is a stub under Emscripten, so it now uses `clock()` there.
2. **Toolchain ABI quirks** in the flang-wasm build → `wasm/flang_wasm_shims.c`:
   - the patch that lowers host `long` as i32 also catches `std::int64_t` and `std::uint64_t`, so every
     flang-runtime entry point with a 64-bit integer gets an i32 (`SIZE`, `SYSTEM_CLOCK`, 8-byte integer I/O,
     `INQUIRE` keyword hashes truncated to 32 bits, …);
   - `BIND(C)` character dummies still receive a hidden length argument, and `c_size_t`/`c_long` are 8 bytes on the Fortran side.

   `wasm-ld --wrap` can't fix these, because it resolves the mismatch (into a trap) before wrapping. Instead, `tools/wasm-fc`
   compiles each Fortran file to LLVM IR, renames references to the affected symbols to `__wrap_*`
   (`wasm/wrap.syms`), and generates code from the rewritten IR. The shims adapt the arguments and call the real functions.

   After this the link reports no signature mismatches. If a future QE change triggers one, the build log prints it,
   and the fix is to add a shim plus a line in `wrap.syms`.

### Validation

`make compare` runs every single-step `pw_*` test-suite input with native `pw.x` and with the wasm build, then compares
total energies (1e-5 Ry), forces, pressures and Fermi energies. Results are in `build/compare.log`.
`tools/compare-post.py` does the same for `projwfc.x`, `pp.x` and `ld1.x` (every number in their output files).

```
make test        # unit tests (Node): parsers, DOS/PDOS vs native dos.x/projwfc.x, isosurface, workflows, ld1 readers,
                 # finite-difference IR intensities vs native ph.x + dynmat.x
make serve &     # then:
make e2e         # every lesson × system in headless Chrome against acceptance windows, plus the editor, post-processing,
                 # sandbox, pins, Pseudo Finder, edge-case, offline/cache and download scripts (≈ 32 min; logs in build/e2e-*.log)
make bench       # speed on five reference inputs (tools/bench.py; NATIVE=/path/to/pw.x to compare)
```

## Layout

```
Makefile                  orchestration
tools/wasm-fc             CMake "Fortran compiler": flang (via IR + symbol rewrite) / emcc link
tools/build-lapack.sh     reference BLAS/LAPACK → wasm archives
tools/prepare-src.sh      export QE (+ submodules) and apply patches → src/qe
tools/make-patch.sh       regenerate the patch from edits in src/qe
tools/build-qe.sh         CMake configure + build; links each program for Node (build/node) and the browser (web/public/qe)
tools/compare-native.py   native vs wasm test-suite comparison (pw.x)
tools/compare-post.py     native vs wasm for projwfc.x, pp.x, ld1.x
tools/gen-pslibrary.py    LDA pslibrary twins for the LDA-vs-PBE lesson (native ld1.x)
tools/pslibrary-recipes.py  pslibrary recipes → web/public/ld1-recipes.json (generator presets)
tools/bench.py            speed benchmark (interleaved, best of N)
patches/                  QE source patch
wasm/                     ABI shims + list of wrapped symbols
web/                      Vite + Preact app (three.js, uPlot, CodeMirror); lessons in web/src/lessons, tools in web/src/tools
e2e/                      headless-Chrome regression scripts (e2e/all.sh)
```

Running the CLI build directly: `ESPRESSO_PSEUDO=pseudo node build/node/pw.x.js -i scf.in`.

## Limits

One core, at most 4 GB of memory, so small cells and modest cutoffs only. Programs: `pw.x`, plus `projwfc.x`, `pp.x` (~4.6 MB each)
and `ld1.x` (1.3 MB), separate wasm modules downloaded on first use. No `ph.x` yet; no libxc.

Speed (`make bench`, best of 2, interleaved; Node 22 on an x86-64 laptop):

| | Si scf | Si nscf 16³ | GaAs bands | Cu scf (US) | H₂O relax (Γ) |
|---|---|---|---|---|---|
| wasm, plain `-O2` build | 6.39 s | 24.24 s | 19.42 s | 3.71 s | 23.22 s |
| **wasm, current build** | **4.09 s** | **14.96 s** | **12.00 s** | **3.19 s** | **20.69 s** |
| native `pw.x` (same QE commit) | 2.90 s | 12.03 s | 8.26 s | 2.00 s | 18.11 s |

The current build uses `-O3`, WebAssembly SIMD, FFTW 3 with its SIMD codelets and SIMD `zgemm`/`dgemm` (`AGENTS.md`, "Speed"),
so it needs a browser with WebAssembly SIMD: Chrome/Edge 91+, Firefox 89+, Safari 16.4+. Browsers are similar to Node
(both V8 or comparable JITs).

## Self-hosting and working on it

Everything needed is in this repository, plus Quantum ESPRESSO itself at the commit in [`QE_COMMIT`](QE_COMMIT)
(public, on `https://gitlab.com/QEF/q-e`): `patches/` holds every change made to QE, `tools/` and `wasm/` the build, `web/`
the app. Three ways in, from least to most work:

**Host the built site.** The `gh-pages` branch is the complete static site (programs, pseudopotentials, app). Serve it
with any static file server; HTTPS (or `localhost`) is needed for offline use:

```bash
git clone --depth 1 --branch gh-pages https://github.com/Giac97/qe-wasm plane-wave-lab
cd plane-wave-lab && python3 -m http.server 8080      # then open http://localhost:8080/
```

**Change the app, keep the programs.** No Docker or Fortran needed: take the compiled programs and the SSSP mirror from
`gh-pages`, then run the dev server:

```bash
git clone https://github.com/Giac97/qe-wasm && cd qe-wasm
git fetch origin gh-pages && git archive origin/gh-pages qe pseudo-library | tar -x -C web/public
cd web && npm install && npx vite dev                 # hot reload; `npm test` for the unit tests
```

**Build everything.** Needs Docker (the `ghcr.io/r-wasm/flang-wasm` image), Python 3 and Node; about 15 minutes the first time:

```bash
git clone https://gitlab.com/QEF/q-e QE && git -C QE checkout $(cat qe-wasm/QE_COMMIT)
cd qe-wasm && make QE=../QE        # LAPACK, FFTW, patched QE → wasm, SSSP mirror, web/dist
make serve                          # preview on http://localhost:4173/; e2e tests: `make e2e`
```

`AGENTS.md` is the detailed guide to the build, the app's structure and its known traps.

## Hosting on GitHub Pages

`web/dist` is a static site with relative URLs and `#lesson/system` routes, so it works from any sub-path, including
`https://<user>.github.io/<repo>/`. The wasm programs cannot be compiled on GitHub's runners (they need the flang-wasm
container and a QE checkout), so the site is built locally and pushed as a single commit to a `gh-pages` branch:

```bash
make pw pseudos               # once (and after changing the programs): wasm programs + SSSP mirror in web/public
make pages                    # build web/dist and force-push it to origin/gh-pages (REMOTE=… for another remote)
make pages DRY=1              # build and check only (sizes against GitHub's limits)
```

The deploy fills in the source link (GPL) and the site's address for link previews (`og:image`); the site has a start
page with a live SCF animation, a static `about.html` for search engines, and a "Report a problem" link that opens a
pre-filled GitHub issue. Visitors download the core (app + pw.x, about 4.5 MB over the network) on the first visit;
everything else when first used, or all at once with *Save everything* (sidebar → Storage) for a classroom without network.

Then, once, on GitHub: *Settings → Pages → Build and deployment → Deploy from a branch → `gh-pages`, `/ (root)`*.
`tools/deploy-pages.sh` sets the app's source-code link to the remote's URL (GPL; override with `SOURCE_URL=…`), adds
`.nojekyll`, and checks the 100 MB-per-file and 1 GB-per-site limits (the site is about 90 MB, 50 MB of it the SSSP
mirror). Only *Save everything* downloads the full set (about 35 MB more), which keeps Pages' soft limit of 100 GB of traffic a
month for real use.

## Licence

GPL-3.0-or-later (see `LICENSE`). Plane-Wave Lab ships a WebAssembly build of Quantum ESPRESSO (GPL-2.0-or-later), so
anyone hosting `web/dist` must also offer the corresponding source: this repository (patches, shims, build scripts, app) and
the QE commit it was built from ([`QE_COMMIT`](QE_COMMIT); a build records the one it used in `src/qe/.qe-commit`). Build with `VITE_SOURCE_URL=https://… make web` so the app links to it.
Pseudopotentials keep their own licences; see `docs/PSEUDO-LICENSES.md`. The bundled LDA set is generated here: pslibrary
1.0.0 recipes (GPL-2.0-or-later) and three of the project's own norm-conserving recipes (GPL-3.0-or-later).

