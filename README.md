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

Twelve guided lessons in four groups, plus a sandbox. Most lessons offer several materials (with a table comparing every system run), and results can be pinned and overlaid. Each lesson has theory, sliders that regenerate a real `pw.x` input
(editable), live SCF convergence, a 3D structure viewer and lesson-specific analysis:

| # | Lesson | Systems | What students see |
|---|--------|---------|-------------------|
| | **Foundations** | | |
| 1 | Your first SCF | Si, C, Al, MgO | the self-consistency cycle, mixing, Kohn–Sham levels; covalent vs metallic vs ionic, seen in the valence density (`pp.x`: isosurface + bond-plane map) |
| 2 | Basis-set convergence | Si, C, Al, Cu | E and P vs `ecutwfc`; hard first-row elements; ultrasoft `ecutrho`; stress converges more slowly than energy |
| 3 | k-points: insulator vs. metal | {Si, C, MgO} × {Al, Cu} | convergence with k; smearing; Brillouin-zone view of the irreducible k-points |
| | **Solids** | | |
| 4 | Equation of state | Si, C, Ge, GaAs, Al, Cu, MgO | Birch–Murnaghan a₀, B₀, B′ vs experiment; LDA trends; stress vs −dE/dV (Pulay stress) |
| 5 | LDA vs PBE | Si, C, Al | two equations of state with pslibrary twins that differ only in the functional: LDA overbinds, PBE underbinds |
| 6 | Band structure + DOS | Si, Ge, GaAs, C, Al | indirect (X, L) vs direct (Γ) gaps, DOS with live broadening, projected DOS and orbital character (`projwfc.x`), the band-gap problem, free-electron Al |
| 7 | 2D materials | graphene, h-BN | Dirac cone and Fermi velocity, gap opened by sublattice asymmetry, vacuum convergence |
| 8 | Magnetism | Fe, Ni, O₂ | spin polarisation, Stoner E(M) curve, spin-resolved DOS, triplet oxygen |
| | **Molecules & motion** | | |
| 9 | Relaxing a molecule | H₂O, NH₃, CH₄ | forces and BFGS; VSEPR angle trend; symmetry traps (linear H₂O, planar NH₃ inversion barrier) |
| 10 | Vibrations | H₂O, CO, Si, C | frozen-phonon force constants, normal modes (animated), Γ optical phonons |
| 11 | Molecular dynamics | H₂O, CO | Verlet MD on the DFT surface, energy conservation vs time step, frequency from the trajectory |
| | **Under the hood** | | |
| 12 | Build a pseudopotential | Si, C, Al | `ld1.x`: all-electron atom, Troullier–Martins pseudisation with your r_c, log-derivatives (ghosts), transferability tests, the plane-wave content of true vs pseudo orbitals, potentials, charges and levels, then the crystal's cutoff convergence with the new file |
| | **Tools** | | |
| ⚙ | Pseudopotential generator | H … Pu | any element from one of 308 [pslibrary](https://github.com/dalcorso/pslibrary) 1.0.0 recipes (US/PAW, LDA/PBE/PBEsol); edit radii, energies, local potential, core correction or the raw `ld1.x` input; orbitals, log-derivatives, suggested cutoffs; download the `.UPF` or use it in the sandbox |
| | **Free play** | | |
| ∞ | Sandbox | anything | **Guided**: crystal prototypes, molecules or imported XYZ/POSCAR/CIF; scf, relax, vc-relax, bands+DOS, EOS; accuracy presets; a cost estimate that blocks jobs too heavy for a browser; `pp.x` pictures of the density, any orbital |ψ|² or the spin density (3D surface + a cut in three orientations). **Expert**: any `pw.x` input. Pseudo Finder over the bundled LDA set, an on-demand SSSP PBE mirror (68 elements), or your own `.UPF` files |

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
make test        # unit tests (Node): parsers, DOS/PDOS vs native dos.x/projwfc.x, isosurface, workflows, ld1 readers
make serve &     # then:
make e2e         # every lesson × system in headless Chrome against acceptance windows, plus the editor, post-processing,
                 # sandbox, pins, Pseudo Finder and edge-case scripts (≈ 25 min; logs in build/e2e-*.log)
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

## Licence

GPL-3.0-or-later (see `LICENSE`). Plane-Wave Lab ships a WebAssembly build of Quantum ESPRESSO (GPL-2.0-or-later), so
anyone hosting `web/dist` must also offer the corresponding source: this repository (patches, shims, build scripts, app) and
the QE commit it was built from (`src/qe/.qe-commit`). Build with `VITE_SOURCE_URL=https://… make web` so the app links to it.
Pseudopotentials keep their own licences; see `docs/PSEUDO-LICENSES.md`. The bundled LDA set is generated here: pslibrary
1.0.0 recipes (GPL-2.0-or-later) and three of the project's own norm-conserving recipes (GPL-3.0-or-later).

