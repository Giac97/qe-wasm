#!/bin/bash
# Build FFTW 3.3.10 (double precision, serial, static) for wasm32 with emcc (runs inside the flang-wasm container).
#   usage: build-fftw.sh PREFIX [simd]    simd: FFTW's portable 128-bit vector backend (--enable-generic-simd128),
#                                         lowered to wasm SIMD128 by clang
# (--host is a stand-in: emconfigure sets CC=emcc, and this config.sub predates Emscripten.)
# The Fortran-77 wrappers (dfftw_*) that QE's FFTW3 driver calls are generated for the usual name manglings.
set -euo pipefail
source /opt/emsdk/emsdk_env.sh >/dev/null 2>&1
PREFIX=${1:?install prefix}
SRC=/w/downloads/fftw-src/fftw-3.3.10
WORK=$(mktemp -d)
cp -r "$SRC"/. "$WORK"
cd "$WORK"
EXTRA=(); CFLAGS="-O3"
if [ "${2:-}" = simd ]; then EXTRA=(--enable-generic-simd128); CFLAGS="-O3 -msimd128"; fi
emconfigure ./configure --prefix="$PREFIX" --host=i686-pc-linux-gnu --enable-static --disable-shared \
  --disable-threads --disable-openmp --disable-doc "${EXTRA[@]}" CFLAGS="$CFLAGS" > configure.log 2>&1 \
  || { tail -30 configure.log; exit 1; }
emmake make -j"$(nproc)" > make.log 2>&1 || { tail -30 make.log; exit 1; }
make install > /dev/null
rm -rf "$WORK"
ls -la "$PREFIX/lib"
