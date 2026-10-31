#!/bin/bash
# Build QE programs for wasm32 (runs inside the flang-wasm container, see Makefile).
#   usage: build-qe.sh [program ...]     (default: pw projwfc pp ld1)
# Produces, per program P:
#   build/node/P.x.js(.wasm)  - CLI build for Node (host filesystem via NODERAWFS)
#   web/public/qe/P.js(.wasm) - ES module factory for the browser (MEMFS, runs in a worker, loaded on first use)
# Speed experiments (tools/bench.py) build elsewhere: BUILD_DIR, LIB_DIR (BLAS/LAPACK), NODE_OUT, WEB_OUT (none = skip),
# OPT (default -O2), SIMD=1 (wasm SIMD128 for C and Fortran), FFTW3_ROOT=<prefix from build-fftw.sh> (FFTW3 instead of
# QE's internal FFT), FASTBLAS=1 (wasm/fastblas.c replaces zgemm/dgemm of reference BLAS).
set -euo pipefail
source /opt/emsdk/emsdk_env.sh >/dev/null 2>&1
W=/w
SRC=$W/src/qe
B=${BUILD_DIR:-$W/build/qe}
PREFIX=${LIB_DIR:-$W/build/prefix/lib}
NODE_OUT=${NODE_OUT:-$W/build/node}
WEB_OUT=${WEB_OUT:-$W/web/public/qe}
RT=/opt/flang/wasm/lib/libFortranRuntime.a
OPT=${OPT:--O2}
FSIMD=""; CSIMD=""
if [ "${SIMD:-0}" = 1 ]; then FSIMD="-Xflang -target-feature -Xflang +simd128"; CSIMD="-msimd128"; fi
JOBS=${JOBS:-$(nproc)}
PROGRAMS=${*:-pw projwfc pp ld1}

# program -> CMake target
declare -A TARGET=([pw]=qe_pw_exe [projwfc]=qe_pp_projwfc_exe [pp]=qe_pp_exe [dos]=qe_pp_dos_exe [ld1]=qe_atomic_exe)

FFT_FLAGS="-DQE_FFTW_VENDOR=Internal"
if [ -n "${FFTW3_ROOT:-}" ]; then
  # preset the results of QE's FindFFTW3 (under emcmake, searches are confined to the Emscripten sysroot)
  FFT_FLAGS="-DQE_FFTW_VENDOR=FFTW3 -DFFTW3_DOUBLE=$FFTW3_ROOT/lib/libfftw3.a -DFFTW3_INCLUDE_DIRS=$FFTW3_ROOT/include"
  EXTRA_LIBS="${EXTRA_LIBS:-} $FFTW3_ROOT/lib/libfftw3.a"
fi

if [ ! -f "$B/build.ninja" ]; then
  emcmake cmake -S "$SRC" -B "$B" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_Fortran_COMPILER=$W/tools/wasm-fc \
    -DCMAKE_Fortran_FLAGS_RELEASE="$OPT $FSIMD" -DCMAKE_C_FLAGS_RELEASE="$OPT $CSIMD -DNDEBUG" \
    -DQE_ENABLE_MPI=OFF -DQE_ENABLE_OPENMP=OFF -DQE_ENABLE_TEST=OFF \
    $FFT_FLAGS \
    -DCMAKE_EXE_LINKER_FLAGS="-sINITIAL_MEMORY=128MB -sALLOW_MEMORY_GROWTH=1" \
    -DBLAS_LIBRARIES="$PREFIX/libblas.a;$RT" \
    -DLAPACK_LIBRARIES="$PREFIX/liblapack.a;$PREFIX/libblas.a;$RT"
fi

emcc $OPT $CSIMD -c $W/wasm/flang_wasm_shims.c -o $B/flang_wasm_shims.o
FAST=""
if [ "${FASTBLAS:-0}" = 1 ]; then emcc -O3 $CSIMD -c $W/wasm/fastblas.c -o $B/fastblas.o; FAST=$B/fastblas.o; fi
COMMON="$OPT $CSIMD ${EXTRA_LDFLAGS:-} -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=128MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=16MB -sEXIT_RUNTIME=1"
mkdir -p $NODE_OUT
status=0

for P in $PROGRAMS; do
  T=${TARGET[$P]:?unknown program $P (known: ${!TARGET[*]})}
  echo "=== $P ($T)"
  # CMake builds the libraries (and a plain executable we don't use); the program is relinked below.
  ninja -C "$B" -j "$JOBS" "$T"
  # main objects and libraries in the order CMake would link them
  LINE=$(ninja -C "$B" -t commands "$T" | tail -1 | tr ' ' '\n')
  MAIN=$(echo "$LINE" | grep '\.o$' | grep -v '^-' | sed "s|^|$B/|" | tr '\n' ' ')
  LIBS=$(echo "$LINE" | grep '^lib/lib.*\.a$' | sed "s|^|$B/|" | tr '\n' ' ')
  OBJS="$MAIN $LIBS ${EXTRA_LIBS:-} $FAST $PREFIX/liblapack.a $PREFIX/libblas.a $RT $B/flang_wasm_shims.o"

  emcc $OBJS $COMMON -sNODERAWFS=1 -o $NODE_OUT/$P.x.js 2> $B/link-node-$P.log || { cat $B/link-node-$P.log; exit 1; }
  if [ "$WEB_OUT" != none ]; then
    mkdir -p $WEB_OUT
    emcc $OBJS $COMMON -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=create_$P \
      -sENVIRONMENT=worker -sINVOKE_RUN=0 -sFORCE_FILESYSTEM=1 \
      -sEXPORTED_RUNTIME_METHODS=FS,ENV,callMain \
      -o $WEB_OUT/$P.js 2> $B/link-web-$P.log || { cat $B/link-web-$P.log; exit 1; }
  fi

  echo "--- $P: remaining link warnings:"
  if grep -A2 "signature mismatch" $B/link-node-$P.log; then status=1; else echo "(none)"; fi
  cp $B/link-node-$P.log $W/build/link-node-$P.log
done
# pw.x keeps its historical log name (AGENTS.md "Done means" checks link-node.log)
if [ -f $W/build/link-node-pw.log ]; then cp $W/build/link-node-pw.log $W/build/link-node.log; fi
ls -la $NODE_OUT
exit $status
