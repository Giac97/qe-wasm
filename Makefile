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

.PHONY: all toolchain lapack src pw pseudos web serve compare clean distclean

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

build/prefix/lib/liblapack.a: | toolchain downloads/lapack-3.12.1
	$(EXEC) bash /w/tools/build-lapack.sh

lapack: build/prefix/lib/liblapack.a

src:
	tools/prepare-src.sh $(QE)

src/qe/.qe-commit:
	tools/prepare-src.sh $(QE)

pw: lapack src/qe/.qe-commit | toolchain
	$(EXEC) bash /w/tools/build-qe.sh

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

# Run the QE test-suite pw inputs with native and wasm pw.x and compare results.
NATIVE ?= $(QE)/build/bin/pw.x
compare:
	python3 -I tools/compare-native.py $(QE) $(NATIVE)

clean:
	rm -rf build/qe build/node web/dist web/public/qe web/public/pseudo-library

distclean: clean
	-docker rm -f $(CONTAINER)
	rm -rf build src downloads .emcache .home web/node_modules
