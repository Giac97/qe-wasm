# Quantum ESPRESSO pw.x -> WebAssembly, plus the Plane-Wave Lab web app.
#
#   make QE=/path/to/QE   # everything: toolchain, LAPACK, patched source, pw.x, web app
#   make serve            # preview the built app on http://localhost:4173
#
# Build steps run inside the r-wasm flang-wasm container (LLVM flang + Emscripten).

QE        ?= $(abspath ../QE)
IMAGE     ?= ghcr.io/r-wasm/flang-wasm:main
CONTAINER ?= qewasm
HERE      := $(abspath .)
EXEC       = docker exec $(CONTAINER)

.PHONY: all toolchain lapack fftw src pw pseudos web serve pages test e2e bench compare clean distclean

all: web

toolchain:
	@docker inspect $(CONTAINER) >/dev/null 2>&1 || \
	  docker run -d --name $(CONTAINER) --user $$(id -u):$$(id -g) \
	    -e HOME=/w/.home -e EM_CACHE=/w/.emcache \
	    -v $(QE):/qe:ro -v $(HERE):/w -w /w $(IMAGE) sleep infinity
	@mkdir -p .home .emcache
	@docker start $(CONTAINER) >/dev/null

downloads/lapack-3.12.1:
	mkdir -p downloads
	curl -sSL https://github.com/Reference-LAPACK/lapack/archive/refs/tags/v3.12.1.tar.gz | tar xz -C downloads

# speed settings (M9, measured with tools/bench.py): -O3 + wasm SIMD128 everywhere, FFTW 3.3.10 with its generic
# 128-bit SIMD codelets instead of QE's internal FFT, and wasm/fastblas.c for zgemm/dgemm
build/prefix/lib/liblapack.a: | toolchain downloads/lapack-3.12.1
	$(EXEC) env OPT=-O3 SIMD=1 bash /w/tools/build-lapack.sh

lapack: build/prefix/lib/liblapack.a

downloads/fftw-src/fftw-3.3.10:
	mkdir -p downloads/fftw-src
	curl -sSfL -o downloads/fftw-3.3.10.tar.gz https://www.fftw.org/fftw-3.3.10.tar.gz
	echo "8ccbf6a5ea78a16dbc3e1306e234cc5c  downloads/fftw-3.3.10.tar.gz" | md5sum -c -
	tar xzf downloads/fftw-3.3.10.tar.gz -C downloads/fftw-src

build/fftw-simd/lib/libfftw3.a: | toolchain downloads/fftw-src/fftw-3.3.10
	$(EXEC) bash /w/tools/build-fftw.sh /w/build/fftw-simd simd

fftw: build/fftw-simd/lib/libfftw3.a

src:
	tools/prepare-src.sh $(QE)

src/qe/.qe-commit:
	tools/prepare-src.sh $(QE)

pw: lapack fftw src/qe/.qe-commit | toolchain
	$(EXEC) env OPT=-O3 SIMD=1 FASTBLAS=1 FFTW3_ROOT=/w/build/fftw-simd bash /w/tools/build-qe.sh

web/node_modules:
	cd web && npm install

# On-demand pseudopotential mirror (SSSP subset, md5-verified, licences in index.json); see docs/PSEUDO-LICENSES.md
web/public/pseudo-library/index.json: tools/pseudo-sets.json tools/fetch-pseudos.py
	python3 -I tools/fetch-pseudos.py

pseudos: web/public/pseudo-library/index.json

web: pw pseudos web/node_modules
	cd web && npx vite build
	@echo "web app in web/dist (serve it with any static file server)"

serve:
	cd web && npx vite preview --host

# GitHub Pages: build web/dist from the programs already in web/public/qe (run `make pw` first after changing them)
# and push it to the gh-pages branch of $(REMOTE) (tools/deploy-pages.sh; DRY=1 to only build)
REMOTE ?= origin
pages: pseudos web/node_modules
	REMOTE=$(REMOTE) tools/deploy-pages.sh $(if $(DRY),--dry-run)

# unit tests (Node); browser regression against a running `make serve` (about 25 min)
test:
	cd web && npm test

e2e:
	e2e/all.sh

# speed of the Node build on five reference inputs (tools/bench), against native pw.x if NATIVE is set
bench:
	python3 -I tools/bench.py build/node/pw.x.js $(NATIVE)

# Run the QE test-suite pw inputs with native and wasm pw.x and compare results.
NATIVE ?= $(QE)/build/bin/pw.x
compare:
	python3 -I tools/compare-native.py $(QE) $(NATIVE)

clean:
	rm -rf build/qe build/node web/dist web/public/qe web/public/pseudo-library

distclean: clean
	-docker rm -f $(CONTAINER)
	rm -rf build src downloads .emcache .home web/node_modules
