# AGENTS.md

Quantum ESPRESSO `pw.x` compiled to WebAssembly, plus **Plane-Wave Lab**, a Vite + Preact teaching app that runs it in the browser.
The QE source is *not* in this repo: it is exported from a separate QE git checkout (default `../QE`) and patched.
`README.md` explains the why; this file is the how-to and the traps.

## Commands

```bash
make QE=/path/to/QE        # everything: container, LAPACK, src/qe, pw.x (wasm), web/dist
make toolchain             # start the `qewasm` build container (idempotent)
make pw                    # rebuild/relink pw.x, projwfc.x, pp.x, ld1.x → build/node/P.x.js + web/public/qe/P.{js,wasm}
                           # (-O3, SIMD128, FFTW3 with SIMD codelets, fastblas: see "Speed" below)
                           # one program: docker exec qewasm bash /w/tools/build-qe.sh projwfc
make web                   # vite build → web/dist
make serve                 # vite preview on :4173 (needed by the e2e scripts)
make pages [DRY=1]         # GitHub Pages: build web/dist, push it to the gh-pages branch (tools/deploy-pages.sh)
make compare               # native vs wasm over the QE test-suite (≈10 min; parallelism via JOBS, default 6). Redirect to build/compare.log

cd web && npx vite dev     # app with hot reload (needs web/public/qe from `make pw`)
node e2e/run-lessons.mjs http://localhost:4173/ [lesson | lesson/system ...]   # every lesson × system, checks e2e/expect.mjs
node e2e/edge-cases.mjs http://localhost:4173/                    # dark mode, phone width, Stop, error messages
node e2e/pins.mjs http://localhost:4173/                          # pin a result, run another system, check overlays
cd web && npm test                                                  # node unit tests (web/test/*.test.js) = make test
e2e/all.sh                                                          # every e2e script + unit tests, one line each = make e2e
python3 -I tools/bench.py build/node/pw.x.js [other builds …]       # speed, interleaved best-of-3 (= make bench)
python3 -I tools/pseudo-meta.py                                     # regenerate web/src/pseudos.json after adding/changing a UPF
make pseudos                                                        # mirror SSSP into web/public/pseudo-library (md5-checked)
JOBS=6 python3 -I tools/fetch-pseudos.py --validate                 # + run every mirrored file through wasm pw.x (~5 min)
node e2e/finder.mjs http://localhost:4173/                          # Pseudo Finder: pick an SSSP file, run, check it was fetched
node e2e/sandbox.mjs http://localhost:4173/                         # guided/expert sandbox: tasks, import, cost block, round trip
node e2e/steps.mjs http://localhost:4173/                           # step editor: edit a later step (lesson + expert workflow), run, check
node e2e/post.mjs http://localhost:4173/                            # projwfc.x PDOS / fat bands, pp.x density (lesson + expert step)
node e2e/offline.mjs http://localhost:4173/                         # service worker precache, result-cache replay, a run with the network off
NATIVE_BIN=/path/to/qe/bin node e2e/download.mjs http://localhost:4173/   # ⇩ .zip before/after runs; with NATIVE_BIN also runs run.sh natively
python3 -I tools/compare-post.py /path/to/native/bin                # projwfc.x, pp.x, ld1.x: wasm vs native, number by number
python3 -I tools/gen-pslibrary.py --ld1 /path/to/native/ld1.x [--check]   # LDA pslibrary twins → web/public/pseudo (then pseudo-meta.py)
python3 -I tools/gen-lda-set.py --ld1 /path/to/native/ld1.x --test     # the bundled LDA set → build/lda-set (copy to web/public/pseudo)
python3 -I tools/validate-lda-set.py /path/to/native/bin [system …]   # cutoffs, a0, B0, moments of the set (native pw.x)
node tools/builder-smoke.mjs [--accuracy fast,normal] [--jobs 6]    # every builder prototype through Node pw.x (~15 min) → build/builder-smoke.json
node tools/fit-cost.mjs                                             # refit the cost model from that JSON (paste constants into sandbox/cost.js)

# quick CLI check of the wasm build
ESPRESSO_PSEUDO=$PWD/web/public/pseudo ESPRESSO_TMPDIR=/tmp/qe node build/node/pw.x.js -i path/to/scf.in
```

All compiling happens in the Docker container `qewasm` (image `ghcr.io/r-wasm/flang-wasm:main`: LLVM flang 23 that targets
wasm32, Emscripten 5, flang runtime at `/opt/flang/wasm/lib/libFortranRuntime.a`). It runs as uid 1000 with
`HERE → /w`, `QE → /qe:ro`, `EM_CACHE=/w/.emcache`. Run build scripts through `docker exec qewasm ...`, never on the host:
the host has no wasm flang or emcc. The e2e scripts use the host's `/usr/bin/google-chrome` through `playwright-core`.

## Layout

| Path | What |
|------|------|
| `tools/wasm-fc` | The CMake Fortran "compiler". `-c` → flang to LLVM IR → rename symbols from `wasm/wrap.syms` to `__wrap_*` → flang IR to object. Link → emcc + flang runtime + shims |
| `tools/build-qe.sh` | configure (first time only) + ninja; then relinks each program (`pw projwfc pp`, also `dos ld1`) twice: Node CLI (`NODERAWFS`) and browser ES module (`MODULARIZE`, `INVOKE_RUN=0`, exports `FS,ENV,callMain`). Program → CMake target table at the top |
| `tools/build-lapack.sh` | reference BLAS/LAPACK 3.12.1 compiled file by file (LAPACK's own CMake fails on wasm) |
| `tools/build-fftw.sh`, `wasm/fastblas.c`, `tools/bench.py` | FFTW3 for wasm (SIMD), fast zgemm/dgemm, the speed benchmark (`tools/bench/*.in`) |
| `web/src/tools/ppgen.jsx`, `web/public/ld1-recipes.json` | pseudopotential generator (a `tool: true` entry in the lesson list, with its own left `Panel`); recipes from `tools/pslibrary-recipes.py` |
| `tools/prepare-src.sh` | `git archive` QE + submodules devxlib/mbd/wannier90 → `src/qe`, apply `patches/*.patch` |
| `tools/make-patch.sh` | diff edited `src/qe` against a pristine export → rewrites `patches/0001-wasm-portability.patch` |
| `tools/compare-native.py` | runs every single-step `test-suite/pw_*` input natively and in wasm, compares E/F/P/E_F |
| `wasm/flang_wasm_shims.c`, `wasm/wrap.syms` | ABI adapters for the toolchain's quirks (see below) |
| `web/src/engine/` | `worker.js` runs QE programs in a module Web Worker (pw.x at start, others compiled on first use); `engine.js` is the main-thread API (`engine.run(steps)`, `engine.cancel()`) |
| `web/src/qe/upf.js`, `web/src/qe/radial.js`, `web/src/components/PseudoViews.jsx` | UPF v2 reader; Bessel transforms / plane-wave content; the shared pseudopotential views (lesson 12 + generator) |
| `web/src/qe/ld1.js` | ld1.x readers: orbital tables, log-derivatives (+ pole count for ghosts), transferability tests, Bessel test, AE levels |
| `web/src/qe/projwfc.js`, `cube.js`, `isosurface.js` | projwfc.x `filproj` reader + channels (PDOS via `gaussianDos({proj})`); cube reader + periodic sampling; marching-tetrahedra isosurface |
| `web/src/components/DensitySlice.jsx` | density colour map on a plane with the atoms in it (lesson 1); `StructureView` takes `density` (a cube) for the isosurface |
| `web/src/qe/` | `parse.js` streaming pw.x output parser · `structure.js` cell/atoms from input or output · `input.js` `setParam`/`setCard` · `analysis.js` Birch–Murnaghan fit, fcc k-path |
| `web/src/qe/linalg.js` | Jacobi eigensolver and harmonic modes (force constants → cm⁻¹ with CODATA constants) for the vibrations lesson |
| `web/src/systems/extra.js`, `web/src/lessons/decks.js` | non-fcc crystals (bcc Fe, fcc Ni), 2D layers (graphene, h-BN) and extra molecules (O₂, CO), with input decks for them |
| `web/src/qe/dos.js` | Gaussian DOS + exact (erf) integrated DOS, QE `dos.x` convention for the width; tested against native `dos.x` |
| `web/src/qe/bz.js`, `web/src/components/BZView.jsx` | Wigner–Seitz cell of the reciprocal lattice, high-symmetry points, k-point folding; three.js view. The view shows the irreducible k-points `pw.x` prints (only when ≤ 100, or with `verbosity='high'`) and a lesson's `data.path` |
| `web/src/components/DosPanel.jsx` | vertical DOS sharing the energy axis with a band plot via `<Plot onFrame>` |
| `web/src/qe/xml.js` | reads eigenvalues, k-weights, E_F, nelec from `data-file-schema.xml` (regex-based, so it works in Node and workers) |
| `web/src/systems/index.js` | materials registry: structure, pseudopotentials, experimental references with source URLs; `pwInput(sys, opts)` generator |
| `web/src/lessons/` | one file per lesson. `index.js` holds `GROUPS` (sidebar sections, course order and numbering): add a new lesson there |
| `web/public/pseudo/` → `web/src/pseudos.json` | bundled pseudopotentials, all generated here (`tools/gen-lda-set.py`: pslibrary + own recipes; licences in `docs/PSEUDO-LICENSES.md`). The JSON is **generated** by `tools/pseudo-meta.py` (UPF headers + `tools/pseudo-cutoffs.json`); never edit it by hand |
| `tools/pseudo-sets.json`, `tools/fetch-pseudos.py` | which sets are mirrored, family → licence/reference mapping; download, md5 check, `index.json` writer |
| `web/public/pseudo-library/` | **generated, gitignored** mirror (SSSP 1.3.0 PBE efficiency, 68 elements, ~51 MB). The browser fetches a file only when an input names it |
| `web/src/components/PseudoPanel.jsx` | Pseudo Finder: periodic table, per-file cutoffs/licence/reference, "use in input", recommended cutoffs |
| `docs/PSEUDO-LICENSES.md` | licence findings and their sources. **Read before adding a pseudopotential set** |
| `web/src/sandbox/` | guided sandbox: `builder.js` (state → input/plan, header with state + hash, pure and Node-testable), `prototypes.js`, `importers.js` (XYZ/POSCAR/CIF), `cost.js` (fitted time/memory estimate), `GuidedBuilder.jsx`, `SandboxPanel.jsx` (Guided/Expert) |
| `web/public/sw.js`, `web/vite.config.js` (`precache()`), `web/public/manifest.webmanifest` | service worker: on install stores the core (app shell + pw.x); every other file of the build when first used (versioned cache), all of them on "Save everything" (Storage card; remembered in `localStorage['pwlab.offline']`). File list with sizes and core flag written into `dist/sw.js` at build time; SSSP files go to a runtime cache kept across versions |
| `web/src/engine/cache.js`, `web/src/components/StoragePanel.jsx` | result cache in IndexedDB (`runs` + small `meta` store for stats/eviction); sidebar *Storage* card |
| `web/src/engine/bundle.js`, `web/src/engine/zip.js` | *⇩ .zip* of a calculation (inputs, pseudopotentials + `SOURCES.txt`, outputs, `run.sh`, README); dependency-free ZIP writer (`CompressionStream('deflate-raw')`, stored as fallback) |
| `web/src/qe/ir.js`, `web/src/lessons/l14-ir.jsx` | IR spectra: Born charges from Makov–Payne dipoles, intensities, `irPlan` (which displacements), `mirrorZ`; the lesson exports `runInfrared` + `IRView`, also used by the sandbox's IR task |
| `web/src/qe/scfdump.js`, `web/src/lessons/l15-scfloop.jsx`, `web/src/components/FieldSlice.jsx` | *Inside the SCF loop*: reader for the per-iteration dump (below), the lesson (loop diagram, stations, timeline), field maps on a plane with a fixed or diverging colour scale |
| `web/src/qe/elf.js`, `web/src/lessons/l16-elf.jsx` | ELF lesson: profiles, minimal images, off-bond (lone-pair) maximum; swaps in the norm-conserving set (`*_tm_pwlab`) and molecule geometries relaxed with it |
| `web/src/landing/`, `web/about.html`, `web/src/report.js` | start page (bare URL, no hash) with the SCF animation (`ScfHero.jsx`, real data in `scf-si.json` from `tools/landing-scf.mjs`); a static about page (second Vite entry, readable without JS); "Report a problem" (GitHub issue form, pre-filled) |
| `web/src/components/three-setup.js` | shared three.js stage (environment lighting, neutral tone mapping, fog, render-on-demand, reset/rotate/PNG); `StructureView` exports `ViewTools` and `textSprite` |
| `web/src/theme.js`, `web/src/components/Icon.jsx` | light/dark/auto theme (`<html data-theme>`, set before paint by an inline script in `index.html`); inline SVG icons (no emoji or text glyphs as icons) |
| `tools/deploy-pages.sh` | GitHub Pages: build with `VITE_SOURCE_URL` from the git remote, `.nojekyll`, size checks, force-push `web/dist` as one commit to `gh-pages` |
| `e2e/expect.mjs` | acceptance windows (tile value ranges + time budget) per `lesson/system` |
| `docs/PLAN.md` | **start here**: status checklist, next milestones, open questions, how to resume; then the plan, decisions and measured data |
| `build/`, `src/`, `downloads/`, `pseudo/`, `scratch/` | generated or cached, gitignored. `pseudo/` is the test-suite download cache, not the app's library |

## Traps (each one has bitten already)

**Signature mismatches are runtime traps.** wasm-ld turns a call whose type differs from the callee's into `unreachable`,
and only *warns* at link time. Always check the `--- remaining link warnings:` section that `build-qe.sh` prints: it
must say `(none)`. A trap shows up as `RuntimeError: unreachable`, often in `main` before any output, because the optimizer inlines
the trap stub. To find it, relink with `EXTRA_LDFLAGS=--profiling-funcs`, disassemble with `/opt/emsdk/upstream/bin/wasm-dis`,
and decode string addresses with `python3 -I tools/wasm-str.py <wasm> addr:len`.

**Two causes, two fixes:**
- *A real QE interface bug* (C `int` vs Fortran subroutine, wrong argument count, missing hidden `CHARACTER` length): fix it in
  `src/qe`, then run `tools/make-patch.sh $QE`.
- *A toolchain quirk*: the r-wasm flang lowers host `long` as i32, so every runtime entry point with `int64_t`/`uint64_t`
  is called with i32. INQUIRE keyword hashes arrive truncated, and the shim reconstructs them from a keyword table. `BIND(C)` character
  dummies get a spurious trailing hidden length, and `c_size_t`/`c_long` are 8 bytes on the Fortran side. Fix: add a
  `__wrap_<sym>` with the signature flang *emits* to `flang_wasm_shims.c`, add `<sym>` to `wrap.syms`, then **delete `build/qe`
  and rebuild**. The renaming happens at compile time, so already-built objects keep the old references.
  Do not try `-Wl,--wrap`: wasm-ld resolves the mismatch into a trap before wrapping. `llvm-objcopy --redefine-sym` doesn't work on wasm either.

**`src/qe` is disposable.** `prepare-src.sh` runs `rm -rf src/qe`, so source edits survive only once `make-patch.sh`
has captured them in the patch. `src/qe` must not contain a `.git` directory: CMake then treats it as a clone, runs its submodule
hash check, and aborts. `prepare-src.sh` puts an empty `.git` *file* into each exported submodule
(devxlib, mbd, wannier90): without it a fresh configure tries to `git fetch` them from GitHub. Never write to the user's QE checkout (it is mounted read-only for that reason).

**Rebuild granularity.** `build-qe.sh` configures only if `build/qe/build.ninja` is missing. Shim or link-flag changes need
only `make pw` (relink, about 1 min). Changes to `wrap.syms` or `wasm-fc` need `rm -rf build/qe` (full build, about 2.5 min on 14 cores).

**Memory flags.** Static data needs more than 16 MB, so `-sINITIAL_MEMORY=128MB` is required or the link fails. `-sSTACK_SIZE=16MB` exists
because Fortran automatic arrays live on the stack (the Emscripten default is 64 KB).

**One pw.x run per wasm instance.** QE keeps state in Fortran module variables, so `callMain` must never be called twice on one
instance. The worker creates a fresh instance per step from the cached `WebAssembly.Module` and copies files under
`/work/tmp` (QE's outdir) into the next step. That is how scf → bands works. Set environment variables in `preRun`
(`ESPRESSO_PSEUDO=/pseudo`, `ESPRESSO_TMPDIR=/work/tmp`). Cancelling terminates the worker and spawns a new one.

**e2e slot discovery.** `run-lessons.mjs` reads the valid system ids from `.systems[data-systems]`, never from chip labels
(labels are formulas like "H₂O"). It fails a slot that has no entry in `e2e/expect.mjs`, or whose page silently fell back to
another system. Both checks exist because a test once "passed" while running the default system every time.

**Sandbox builder state lives in the input.** The first line, `! Plane-Wave Lab builder <base64 state> <hash>`, is the only
place the guided state is stored. `readHeader()` reports whether the rest of the input was edited (hash mismatch). The sandbox
lesson's `execute` runs the task plan (bands + DOS, EOS…) only for an intact header, and otherwise runs the input as plain expert input.
An unrunnable state is written as a header plus `! not runnable:` lines, which `lesson.blocked()` turns into a disabled Run button.
Generated inputs use mass `0.0`: pw.x then takes its internal standard atomic weight (`PW/src/input.f90`).
Modules imported by Node tests import JSON with `with { type: 'json' }`.

**Pseudopotential licences.** Mirrored files must stay byte-identical (the md5 check enforces this) and carry their
family's licence and reference in `index.json`. A new family in a set makes `fetch-pseudos.py` abort until it is mapped in
`pseudo-sets.json`. Don't map it without checking the licence first (`docs/PSEUDO-LICENSES.md`). Materials Cloud file downloads
redirect: use `curl -L`.

**Web gotchas:**
- Static servers (including `vite preview`) answer unknown paths with `index.html` and status 200, so `loadPseudo` rejects `text/html`.
- uPlot: the number of data columns must equal the number of `series` entries, or `accScale` throws. Pad missing columns with nulls.
  After `uPlot.join`, points are auto-hidden as "too dense", so set `points.show: true` explicitly.
  Log axes (`distr: 3`) need `values: logValues`, or small ticks render as "0".
- `.plot-empty` is `position: absolute; inset: 0`. It must sit inside a positioned parent (`.plot` or `.card`), or it covers
  the page and swallows clicks (that once disabled the Run button).
- `pkill -f "vite preview"` also matches and kills the shell running it. Stop the background task by id instead.

**Offline and the result cache.**
- Requests from a Web Worker are *not* reliably served by the page's service worker (the worker's `import()` of `qe/pp.js`
  failed offline). So the worker never fetches programs: it posts `{type: 'need', name}` and `engine.js` (main thread,
  SW-controlled) answers with the `.js` text and `.wasm` bytes (`supply()`); the worker imports the module from a Blob URL.
- `engine.run` looks the run up before executing: key = sha256 of `__CORE_VERSION__` (hash of `public/qe/*.wasm`, injected by
  Vite), every step's program + input, and every pseudopotential's bytes. A hit replays the stored stdout lines through the
  normal callbacks and returns the stored results plus `results.cached`. Only runs whose steps all succeeded are stored.
- e2e scripts compute, they don't replay: every page sets `localStorage['pwlab.cache'] = 'off'` in an init script and is
  opened with `serviceWorkers: 'block'`. Only `e2e/offline.mjs` uses the service worker and the cache. Keep that in new scripts.
- In dev (`vite dev`) no service worker is registered (`main.jsx` registers it only in production builds).

**⇩ .zip.** App's `run()` records every step that `ctx.run` executed (program, input, stdout, XML, output files) in
`lastRun.current[slot + ':steps']`; the zip uses them when the last run was for the current input, otherwise
`lesson.downloadSteps?.(values, sys, input)` (the sandbox: its task plan), else the lesson's `steps`, else the editor input.
A lesson whose `execute` builds inputs on the fly (sweeps, displacements) needs nothing extra: after a run they are all
recorded. `run.sh` mirrors the worker: one shared outdir, steps in order, an ld1.x step's `file_pseudopw` copied into `pseudo/`.
`lesson.downloadExtras?.(data, values, sys, input)` adds files, `run.sh` lines (run in `native/`) and README lines for a
finished run: the IR lesson and the sandbox's IR task add `results/`, `ir.py` (`web/src/qe/ir.py`, imported `?raw`; mirror
any change of `qe/ir.js` there) and `inputs/dfpt/` (`dfptInputs`). ph.x's Born charges need more cutoff than the
finite-difference dipoles (H₂O: sum rule broken by 0.50 e at 30 Ry, 0.03 e at 45 Ry), hence the DFPT relaxation at 1.5×;
dynmat.x writes its own `dynmat.out` (eigenvectors), so its stdout goes to `dynmat.stdout`.
`pseudosOf` now lives in `qe/input.js` (Node-importable; `engine.js` re-exports it).

**SCF dump (patch in `PW/src/electrons.f90`).** With the environment variable `PWLAB_SCF_DUMP` set, `electrons_scf`
calls `pwlab_scf_dump()` just before `mix_rho` and writes `pwlab-scf-<iter>.dat` in the working directory: ρ_in, ρ_out,
V_H[ρ_in] (from `v_h`), V_Hxc[ρ_in] (`v%of_r`), V_loc (`vltot`) as real(4) on the dense FFT grid (`nr1x` stride), plus
eigenvalues, weights and energy terms; Fortran unformatted records, read by `qe/scfdump.js`. Without the variable nothing
changes (`make compare` checks that). A step sets it with `{ env: { PWLAB_SCF_DUMP: '1' }, keep: 'pwlab-scf-' }`:
the worker passes `env` into `ENV` and returns files named `keep*` as bytes in `results[i].binary` (also cached; the cache
key includes `env`/`keep`). The first iteration may be dumped twice ("Threshold (ethr) too large"): the second overwrites.
Checked: ∫ρ = N_e, ½∫ρ_in V_H = pw.x's Hartree energy, last-iteration HOMO = printed HOMO, Broyden's first step = β.

**ELF needs norm-conserving pseudopotentials.** pp.x builds ELF (`plot_num = 8`) from the kinetic-energy density of the
smooth wavefunctions, which misses the ultrasoft augmentation charge: Si with the US file gives ELF 0.73 at the nucleus
and 0.85 just outside (NC: 0.00), while the bond centre agrees (0.95). The bundled set therefore has NC H, N, O, Mg next to
Si, C, Al (`tools/gen-lda-set.py`, validated natively: H₂O 0.974 Å / 104.85°, NH₃ 1.022 Å / 107.5°, CH₄ 1.094 Å at 70 Ry).
Molecules in a box wrap across the cell in pp.x's cube: use `minimalImage` for bond vectors.

**Start page (2026-12).** A bare URL shows `Landing` instead of lesson 1; `#` (the sidebar logo) goes back. It shows the
engine pill with `.engine-dot`/`.engine-sub`, so e2e scripts that open the bare URL and wait for `.engine-dot.ready` still
work. Its buttons use `.btn.primary`, never `.btn.run` (the e2e scripts click `.btn.run`). `index.html`/`about.html` take
`%VITE_SITE_URL%` and `%VITE_SOURCE_URL%` (set by `tools/deploy-pages.sh`; empty locally). After changing the SCF dump or
the SCF-loop defaults, regenerate `web/src/landing/scf-si.json` (header of `tools/landing-scf.mjs`) and `web/public/og.png`.

**Density pictures use the norm-conserving set.** `normConserving(sys)` (systems/index.js) swaps in the project's NC files;
lesson 1 and ELF use it (the pslibrary Mg keeps 2s2p semicore, which dominates any MgO density map). The cutoff lesson
plots the *signed* error: with a nonlinear core correction (Si, Al) or ultrasoft augmentation (Cu) the energy is not
variational in the cutoff (native: Si −36.299 Ry at 8 Ry vs −35.609 at 40 Ry); C is monotonic.

**Toggle/tab accessibility is global.** `main.jsx` mirrors the `on` class into `aria-pressed` (segmented, view-toggle,
chips, prototypes, recipes, step tabs) and gives `.tabs` `role=tablist`/`tab`/`aria-selected`: use those classes for new
toggles. JSX drops a line break between a closing inline tag and the next word: write `{' '}`.

**3D views must stay cheap.** Software WebGL (headless Chrome, old laptops) takes ~0.35 s per frame for a large transparent
isosurface; an auto-rotating view plus OrbitControls' damping tail (~150 frames) then blocked the main thread for tens of
seconds and made e2e clicks time out. `createStage` renders only when visible, caps rotation at ~30 fps, and stops rotating
(and damping) after three frames more than 90 ms apart.

**Charts and 3D views (2026-12).** `Plot` adds to every chart: a labels-only legend (`legend.live = false`), a cursor
tooltip, nearest-series focus (≤ 9 series), PNG/CSV buttons; set `tooltip: false` in the options or `tooltip: false` on a
series to opt out. Canvas fonts must be real family names (`axis()` resolves `--mono`/`--sans`; `var()` does not work in a
canvas font). 3D views use `createStage` (render on demand: call `stage.invalidate()` after changing the scene).

**IR spectra.** `assume_isolated = 'makov-payne'` makes pw.x print the dipole (`Total … au (Ha), x y z Debye`, parsed into
`run.dipole`); `'mt'` does not. Relax with the default `forc_conv_thr` (1e-3): with 1e-4 BFGS wandered in the egg-box noise of
the grid for 30+ steps, and the residual force cancels in central differences anyway. Validated in `web/test/ir.test.js`
against native DFPT (`ph.x` + `dynmat.x`, `asr = 'no'`; `'zero-dim'` gives a spurious asymmetric-stretch intensity). Box study
(native, H₂O): intensities drop ~8 % from 12 to 22 bohr, frequencies move < 1 %; the lesson's default is 12 bohr (H₂O ≈ 40 s).

## Speed (M9)

Production builds use `-O3`, wasm SIMD128 (C and Fortran: `-Xflang -target-feature -Xflang +simd128`), FFTW 3.3.10 built
with `--enable-generic-simd128` (`tools/build-fftw.sh`, `make fftw`) instead of QE's internal FFT, and `wasm/fastblas.c`
(SIMD `zgemm_`/`dgemm_` with the Fortran ABI; tested against naive GEMM in all transpose cases). Measured with
`tools/bench.py` (interleaved, best of 3): 0.61–0.63× the time of the plain `-O2` build on Si scf/nscf and GaAs bands,
0.87–0.90× on Cu (US) and H₂O (Γ). `-O3` alone gave < 5 %.
Experiments build elsewhere: `BUILD_DIR`, `LIB_DIR`, `NODE_OUT`, `WEB_OUT=none`, `OPT`, `SIMD`, `FFTW3_ROOT`, `FASTBLAS` (see
the top of `build-qe.sh`).
- **FFTW_MEASURE never finishes in wasm** (no cycle counter for FFTW's planner timing): the patch switches QE's FFTW3 driver to
  `FFTW_ESTIMATE`. Always benchmark with a timeout.
- **Benchmarks drift** with machine load and power management (2× within an hour here): compare builds only within one
  interleaved `bench.py` run.
- **Don't edit a shell script while it runs**: bash reads it incrementally (a running `build-qe.sh` died of a syntax error).

## Writing a lesson

A lesson is a plain object (see `l2-cutoff.jsx` for a sweep, `l5-bands.jsx` for a two-step workflow):

```js
{ id, title, short, level,
  systems?: ['Si', 'C', ...],                    // ids from systems/index.js (crystals and molecules); omit for a single-system lesson
  pickers?: [{ id, label, systems: [...] }, ...],  // instead of `systems`: one choice per picker, composite id 'Si+Al' (system.parts)
  view3d?: 'bz',                                 // open the Brillouin-zone view instead of the structure
  controls: [...] | (sys) => [...],              // { id, label, min, max, step, value, unit?, fmt? } | { type: 'select', options, value }
  template: (values, sys) => '...pw.x input...', // shown in the editor; the user may edit it. Use pwInput(sys, {...})
  Guide: ({ system }) => <.../>, questions: [...],
  structureFromRun?: true,                       // show the relaxation trajectory instead of the input preview
  async execute(ctx) {                           // ctx: values, input (editor text), system, run(steps), set(patch), progress(i, n, label)
    const [run] = await ctx.run([{ label: 'scf', input: ctx.input }]);  // parsed stdout per step (+ run.xml); throws on error or Stop
    ctx.set({ run });
  },
  steps?: (values, sys, input) => [{ label, input, program? }],  // multi-step lessons: every input, shown as tabs in the Input editor
  compare?: [{ label, get: (data, sys) => string }],  // columns of the "Compare systems" table
  pin?: (data, values, sys) => 'Si · 28 Ry',          // enables "📌 Pin this result" (max 3 per lesson, kept across systems)
  View: ({ data, values, system, pins, update }) => <.../> }  // pins: [{key, label, color, system, data}]; update(patch) edits data
```

**Multi-step lessons** (`l5-bands.jsx`, `l11-2d.jsx`) build their inputs in one `plan(values, sys, input)` used by both
`steps` and `execute`. Step 1 is always the editor input; later steps are generated from it, but the student may edit them
in the Input tab. `execute` must take each later step through `ctx.stepInput(label, generated)`, which returns the edited text
if there is one (edits are kept per slot, keyed by step label, and dropped by Reset or by moving a control). If an edited
step can change what the analysis assumes (e.g. the k-path), check and fall back (`pathFromKpoints`) or throw a clear error.

**Other programs.** A step `{ label, input, program: 'projwfc' | 'pp' | 'ld1' }` runs that program (prefix and outdir can
stay at QE's defaults: the worker sets `ESPRESSO_TMPDIR`). Everything under `/work` is carried to the next step; a `*.UPF`
written there (ld1.x) is also copied into `/pseudo`, so a later pw.x step can name it, and `engine.run` does not try to fetch
it (it reads `file_pseudopw` of ld1 steps). A non-pw run carries `outputs` = {file name: text} of the files it created or
changed, and `stdout` (its lines); the tiles and charts keep describing the last pw.x step. projwfc.x reads the wavefunctions
left by the step before it, so order matters (PDOS right after nscf; `lsym=.false.` after a bands run).
A lesson whose first input is not a pw.x input sets `structureInput: (values, sys, input) => pw input` for the structure view.
ld1.x quirks: with `iswitch = 3` and `&test`, the test configuration is read as cards after `&test` (same format as the
generation cards); further configurations need a separate `iswitch = 2` run with `file_pseudo`.

**Workflow text** (`qe/workflow.js`): an expert sandbox input may hold several pw.x inputs separated by marker lines
`! ==== step N: label ====`, or `! ==== step N: label [pp] ====` (also `[projwfc]`, `[ld1]`) for another program (a pw.x comment, so a single step stays a valid input). `splitSteps`/`joinSteps` convert; the
steps run in order in fresh pw.x instances sharing `outdir`. A workflow ending in a `calculation='bands'` step is shown as a
band structure (with the DOS of an `nscf` step, if any).

`data.frames` (array of structures) replaces the structure view with an animation that loops automatically: the vibrations
lesson uses it for normal modes. The structure card has a ▶ button for any trajectory (relaxation, MD).
`parse.js` also gives `atomForces`, `masses` (as pw.x uses them), `md` steps (Ekin, T, conserved energy) and magnetisation.

```js
```

**Page layout (2026-11-01).** Results column, top to bottom: structure + *Last run* (the generic numbers of the last pw.x
run as mini tiles, `Tiles mini`, and a small SCF chart), the *Runs* log (every QE run of the last Run: running / ✓ / ⟲
replayed / ✗, one line after the run), then the lesson's `View`, then pins and the compare table. So a lesson's own
headline tiles and main plot should come first in its `View`. Stale results (input changed since the run) are dimmed
(`.is-stale`) and Run gets a dot. Left column: system picker and controls first, Background below (folded once the
lesson has been run). Phones (≤ 820 px): Run/status/zip in a fixed bottom bar, Run scrolls to the results, the Storage card
lives in the course menu. Colours: `--faint` and `--accent-text` (orange used as text) meet WCAG AA (4.5:1) on every
background; use `--accent` only for fills, borders and large text.

**Look (2026-12).** Inter + JetBrains Mono (variable, bundled from `@fontsource-variable`, so they work offline). Themes:
dark tokens on `:root`, light on `:root[data-theme='light']`; the sidebar's theme button cycles auto → light → dark
(`localStorage['pwlab.theme']`). Charts and three.js views read the CSS colours when they are built, so App remounts the
results column (`key={theme}`) on a theme change: keep result state in App (`data`), not in a View's local state, if it
must survive that. Sliders draw a filled track from `--fill`, which `main.jsx` keeps up to date for every
`input[type=range]` (no per-lesson code). Cards fade in (`rise`); `prefers-reduced-motion` turns motion off. Icons come from
`<Icon name=…>`; add new paths there. The first lesson shows a one-time welcome card (`localStorage['pwlab.welcomed']`).

Result cards fold when their title (`.card-head h3`) is clicked; App remembers the state per lesson by title text, so
keep card titles stable (no live numbers in the `h3`; put those in the `.hint`). The left panel's Background and
Think-about-it sections are `<Fold>`s.

Overlays for pins are drawn by the lesson's View: dashed series in `css(pin.color)`. uPlot needs one shared x array, so
combine tables with `uPlot.join` and set `spanGaps: true` on series that get null-padded. Band structures are overlaid only
if the path was sampled identically.

State (values, input, results) is kept per **slot** = `lesson/system`, and the URL hash is `#lesson/system`.
Slider ranges and defaults usually depend on the system (`ecutControl(sys)` in `l1-scf.jsx` derives the cutoff range from the
pseudopotential metadata). Molecules (`MOLECULES` in the registry) have named starting geometries and use `moleculeInput()`.
Reference values in the registry must come with the URL of the page they were read from. Mark
summary-derived values `fromSummary: true`, and leave a reference out rather than typing one from memory.

Sweeps derive each input from `ctx.input` with `setParam(input, 'system', key, value)` / `setCard(input, 'K_POINTS', text)`,
so that user edits in the editor are respected. Units: `parse.js` gives energies in Ry and eigenvalues/Fermi/HOMO in eV;
`structure.js` returns Å. Keep a lesson under about 30 s of wasm time. Verify any physics claim made in the prose with an actual run
(e.g. "linear H₂O stays linear": checked, it sits at a saddle point about 1 eV above the bent minimum).

## Done means

1. Link warnings `(none)`.
2. If Fortran, C, patches or shims changed: `make compare` shows no `DIFF`/`FAIL`. `NATIVE-FAIL` entries are second steps of
   multi-step tests and are expected. `OK*` (iteration count differs by 1–2) is fine.
3. If the app changed: `make web && make serve`, then `node e2e/run-lessons.mjs` ends with `all N slots passed` and
   `no console errors`, and `npm test` passes. New lessons/systems get windows in `e2e/expect.mjs`. Look at the screenshots:
   the scripts don't check layout.
