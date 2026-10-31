#!/bin/bash
# Build reference BLAS + LAPACK as static wasm32 archives (runs inside the flang-wasm container).
set -euo pipefail
source /opt/emsdk/emsdk_env.sh >/dev/null 2>&1
SRC=${1:-/w/downloads/lapack-3.12.1}
OUT=${2:-/w/build/prefix/lib}
OBJ=${OBJ_DIR:-/w/build/lapack-obj}
FC=/opt/flang/host/bin/flang
FFLAGS="${OPT:--O2}"
if [ "${SIMD:-0}" = 1 ]; then FFLAGS="$FFLAGS -Xflang -target-feature -Xflang +simd128"; fi
rm -rf "$OBJ"; mkdir -p "$OBJ"/{blas,lapack,mod} "$OUT"

# BLAS
ls "$SRC"/BLAS/SRC/*.f "$SRC"/BLAS/SRC/*.f90 2>/dev/null \
  | xargs -P"$(nproc)" -I{} sh -c 'b=$(basename {}); '"$FC $FFLAGS"' -c {} -o '"$OBJ"'/blas/${b%.*}.o'
emar rcs "$OUT/libblas.a" "$OBJ"/blas/*.o

# LAPACK: modules first, then everything else
cd "$OBJ/mod"
$FC $FFLAGS -c "$SRC/SRC/la_constants.f90" -o "$OBJ/lapack/la_constants.o"
$FC $FFLAGS -c "$SRC/SRC/la_xisnan.F90" -o "$OBJ/lapack/la_xisnan.o"
{ ls "$SRC"/SRC/*.f "$SRC"/SRC/*.f90 "$SRC"/SRC/*.F90 | grep -v -e la_constants -e la_xisnan
  ls "$SRC"/INSTALL/{dlamch,slamch,ilaver,droundup_lwork,sroundup_lwork}.f 2>/dev/null || true; } \
  | xargs -P"$(nproc)" -I{} sh -c 'b=$(basename {}); '"$FC $FFLAGS -I$OBJ/mod"' -c {} -o '"$OBJ"'/lapack/${b%.*}.o'
emar rcs "$OUT/liblapack.a" "$OBJ"/lapack/*.o
ls -la "$OUT"
