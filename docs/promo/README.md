# Promo graphics

| File | Size | For |
|---|---|---|
| `plane-wave-lab-portrait.png` | 2160×2700 (4:5) | LinkedIn / Instagram feed post |
| `plane-wave-lab-landscape.png` | 2400×1350 (16:9) | X, Mastodon, Bluesky, LinkedIn link posts, slides |
| `../../web/public/og.png` | 1200×630 | link preview of the site itself (set automatically) |

Everything in the pictures is from the app: screenshots in `img/` (dark theme, 2×) and numbers from the project's own
measurements (`make compare`: 211 test-suite inputs, none differ; `make bench`: 1.14–1.60× native time on one core).

Re-render after editing `portrait.html` / `landscape.html` / `promo.css` (headless Chrome, needs `e2e/node_modules`):

```bash
node docs/promo/render.mjs
```

Fonts: Inter and JetBrains Mono (SIL Open Font License, see `fonts/`).

## Draft post

> I put Quantum ESPRESSO in the browser. 🧪
>
> Plane-Wave Lab runs pw.x, the plane-wave DFT code of Quantum ESPRESSO, compiled to WebAssembly, so real
> density-functional theory calculations run in a browser tab: no install, no account, nothing sent to a server.
>
> Fifteen guided lessons go from a first self-consistent calculation to basis-set and k-point convergence, equations of
> state, band structures with orbital character, the electron localization function, magnetism, phonons and IR spectra.
> One lesson opens up the SCF loop itself, iteration by iteration, with the real densities and potentials of the run.
>
> It is the real code: on the QE test suite, 211 inputs give the same energies, forces and pressures as the native build
> (none differ), at 1.1–1.6× the native run time on one core. Every calculation downloads as a native QE job.
>
> Free and open source (GPL). Try it: https://giac97.github.io/qe-wasm/
>
> #DFT #QuantumESPRESSO #ComputationalChemistry #MaterialsScience #WebAssembly #Teaching
