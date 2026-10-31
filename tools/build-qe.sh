#!/bin/bash
# Build QE programs for wasm32 (runs inside the flang-wasm container, see Makefile).
#   usage: build-qe.sh [program ...]     (default: pw projwfc pp ld1)
# Produces, per program P:
#   build/node/P.x.js(.wasm)  - CLI build for Node (host filesystem via NODERAWFS)
#   web/public/qe/P.js(.wasm) - ES module factory for the browser (MEMFS, runs in a worker, loaded on first use)
set -euo pipefail
source /opt/emsdk/emsdk_env.sh >/dev/null 2>&1
W=/w
SRC=$W/src/qe
B=$W/build/qe
PREFIX=$W/build/prefix/lib
RT=/opt/flang/wasm/lib/libFortranRuntime.a
OPT=${OPT:--O2}
JOBS=${JOBS:-$(nproc)}
PROGRAMS=${*:-pw projwfc pp ld1}

# program -> CMake target
declare -A TARGET=([pw]=qe_pw_exe [projwfc]=qe_pp_projwfc_exe [pp]=qe_pp_exe [dos]=qe_pp_dos_exe [ld1]=qe_atomic_exe)

if [ ! -f "$B/build.ninja" ]; then
  emcmake cmake -S "$SRC" -B "$B" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_Fortran_COMPILER=$W/tools/wasm-fc \
    -DCMAKE_Fortran_FLAGS_RELEASE="$OPT" -DCMAKE_C_FLAGS_RELEASE="$OPT -DNDEBUG" \
    -DQE_ENABLE_MPI=OFF -DQE_ENABLE_OPENMP=OFF -DQE_ENABLE_TEST=OFF \
    -DQE_FFTW_VENDOR=Internal \
    -DCMAKE_EXE_LINKER_FLAGS="-sINITIAL_MEMORY=128MB -sALLOW_MEMORY_GROWTH=1" \
    -DBLAS_LIBRARIES="$PREFIX/libblas.a;$RT" \
    -DLAPACK_LIBRARIES="$PREFIX/liblapack.a;$PREFIX/libblas.a;$RT"
fi

emcc $OPT -c $W/wasm/flang_wasm_shims.c -o $W/build/flang_wasm_shims.o
COMMON="$OPT ${EXTRA_LDFLAGS:-} -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=128MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=16MB -sEXIT_RUNTIME=1"
mkdir -p $W/build/node $W/web/public/qe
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
  OBJS="$MAIN $LIBS $PREFIX/liblapack.a $PREFIX/libblas.a $RT $W/build/flang_wasm_shims.o"

  emcc $OBJS $COMMON -sNODERAWFS=1 -o $W/build/node/$P.x.js 2> $W/build/link-node-$P.log || { cat $W/build/link-node-$P.log; exit 1; }
  emcc $OBJS $COMMON -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=create_$P \
    -sENVIRONMENT=worker -sINVOKE_RUN=0 -sFORCE_FILESYSTEM=1 \
    -sEXPORTED_RUNTIME_METHODS=FS,ENV,callMain \
    -o $W/web/public/qe/$P.js 2> $W/build/link-web-$P.log || { cat $W/build/link-web-$P.log; exit 1; }

  echo "--- $P: remaining link warnings:"
  if grep -A2 "signature mismatch" $W/build/link-node-$P.log; then status=1; else echo "(none)"; fi
done
# pw.x keeps its historical log name (AGENTS.md "Done means" checks link-node.log)
if [ -f $W/build/link-node-pw.log ]; then cp $W/build/link-node-pw.log $W/build/link-node.log; fi
ls -la $W/build/node $W/web/public/qe
exit $status
