# QE-wasm · Plane-Wave Lab

Quantum ESPRESSO's `pw.x`, compiled to WebAssembly, running inside an interactive teaching app.
Everything runs in the browser on the student's machine: no server, no install.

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
| 12 | Build a pseudopotential | Si, C, Al | `ld1.x`: all-electron atom, Troullier–Martins pseudisation with your r_c, log-derivatives (ghosts), transferability tests, then the crystal's cutoff convergence with the new file |
| | **Free play** | | |
| ∞ | Sandbox | anything | **Guided**: crystal prototypes, molecules or imported XYZ/POSCAR/CIF; scf, relax, vc-relax, bands+DOS, EOS; accuracy presets; a cost estimate that blocks jobs too heavy for a browser. **Expert**: any `pw.x` input. Pseudo Finder over the bundled LDA set, an on-demand SSSP PBE mirror (68 elements), or your own `.UPF` files |

Lessons are small, self-contained modules in `web/src/lessons/`: a `template(values)` that writes the input,
an `execute(ctx)` that runs one or more `pw.x` jobs, and a `View` that plots the results. Adding one is
mostly physics and prose.

## How the port works

| Piece | Choice |
|-------|--------|
| Fortran compiler | LLVM flang 23 with wasm32 support, from [r-wasm/flang-wasm](https://github.com/r-wasm/flang-wasm) (the webR toolchain), used through Docker |
| C / link | Emscripten 5 |
| BLAS / LAPACK | reference LAPACK 3.12.1, compiled with the same flang (`tools/build-lapack.sh`) |
| FFT | QE's bundled FFTW (`QE_FFTW_VENDOR=Internal`) |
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

## Layout

```
Makefile                  orchestration
tools/wasm-fc             CMake "Fortran compiler": flang (via IR + symbol rewrite) / emcc link
tools/build-lapack.sh     reference BLAS/LAPACK → wasm archives
tools/prepare-src.sh      export QE (+ submodules) and apply patches → src/qe
tools/make-patch.sh       regenerate the patch from edits in src/qe
tools/build-qe.sh         CMake configure + build; links build/node/pw.x.js and web/public/qe/pw.{js,wasm}
tools/compare-native.py   native vs wasm test-suite comparison
patches/                  QE source patch
wasm/                     ABI shims + list of wrapped symbols
web/                      Vite + Preact app (three.js, uPlot, CodeMirror)
```

Running the CLI build directly: `ESPRESSO_PSEUDO=pseudo node build/node/pw.x.js -i scf.in`.

## Limits

One core, at most 4 GB of memory, so small cells and modest cutoffs only. Programs: `pw.x`, plus `projwfc.x`, `pp.x` (~4.6 MB each)
and `ld1.x` (1.3 MB), separate wasm modules downloaded on first use. No `ph.x` yet; no libxc.

Speed: across the test-suite comparison (147 inputs taking > 3 s natively), the Node build took a median 1.3× the wall time
of the native `pw.x` (10th–90th percentile 0.9–1.9×). The two ran concurrently on a loaded machine, and the native build was a
single-process run, so treat these as rough numbers. Expect browsers to be similar to Node, since both use V8.

## Licence

GPL-3.0-or-later (see `LICENSE`). Plane-Wave Lab ships a WebAssembly build of Quantum ESPRESSO (GPL-2.0-or-later), so
anyone hosting `web/dist` must also offer the corresponding source: this repository (patches, shims, build scripts, app) and
the QE commit it was built from (`src/qe/.qe-commit`). Build with `VITE_SOURCE_URL=https://… make web` so the app links to it.
Pseudopotentials keep their own licences; see `docs/PSEUDO-LICENSES.md`.

