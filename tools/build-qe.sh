#!/bin/bash
# Build pw.x for wasm32 (runs inside the flang-wasm container, see Makefile).
# Produces:
#   build/node/pw.x.js(.wasm)  - CLI build for Node (host filesystem via NODERAWFS)
#   web/public/qe/pw.js(.wasm) - ES module factory for the browser (MEMFS, runs in a worker)
set -euo pipefail
source /opt/emsdk/emsdk_env.sh >/dev/null 2>&1
W=/w
SRC=$W/src/qe
B=$W/build/qe
PREFIX=$W/build/prefix/lib
RT=/opt/flang/wasm/lib/libFortranRuntime.a
OPT=${OPT:--O2}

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
# CMake builds the libraries (and a plain pw.x we don't use); pw.x is relinked below.
ninja -C "$B" qe_pw_exe

# Link order as CMake would use it for pw.x
LINK_LIBS=$(ninja -C "$B" -t commands qe_pw_exe | tail -1 | tr ' ' '\n' | grep '^lib/lib.*\.a$' | tr '\n' ' ')
emcc $OPT -c $W/wasm/flang_wasm_shims.c -o $W/build/flang_wasm_shims.o
OBJS="$B/PW/CMakeFiles/qe_pw_exe.dir/src/pwscf.f90.o $(for l in $LINK_LIBS; do echo -n "$B/$l "; done) \
      $PREFIX/liblapack.a $PREFIX/libblas.a $RT $W/build/flang_wasm_shims.o"
COMMON="$OPT ${EXTRA_LDFLAGS:-} -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=128MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=16MB -sEXIT_RUNTIME=1"

mkdir -p $W/build/node
emcc $OBJS $COMMON -sNODERAWFS=1 -o $W/build/node/pw.x.js 2> $W/build/link-node.log || { cat $W/build/link-node.log; exit 1; }

mkdir -p $W/web/public/qe
emcc $OBJS $COMMON -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createPW \
  -sENVIRONMENT=worker -sINVOKE_RUN=0 -sFORCE_FILESYSTEM=1 \
  -sEXPORTED_RUNTIME_METHODS=FS,ENV,callMain \
  -o $W/web/public/qe/pw.js 2> $W/build/link-web.log || { cat $W/build/link-web.log; exit 1; }

echo "--- remaining link warnings:"
grep -A2 "signature mismatch" $W/build/link-node.log || echo "(none)"
ls -la $W/build/node $W/web/public/qe
