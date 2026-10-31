/*
 * zgemm_ / dgemm_ for the wasm build, with the Fortran calling convention of reference BLAS (including the two
 * hidden CHARACTER lengths). Linked before libblas.a, they replace the reference routines.
 *
 * Why: reference BLAS spends most of QE's GEMM time in the 'C','N' / 'T','N' cases, which are dot products. Without
 * fast-math the compiler does not vectorise floating-point reductions, so they run one complex multiply-add at a
 * time. Here those cases use 2×2 blocks of explicit SIMD128 accumulators; 'N','N' uses four columns of A per pass
 * over C. Every other transpose combination is a straightforward loop (rare in QE).
 * Results differ from reference BLAS only by summation order.
 */
#include <stddef.h>
#include <string.h>
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif

typedef struct { double re, im; } dc;

static inline int up(char c) { return c >= 'a' ? c - 32 : c; }
static inline dc cmul(dc a, dc b) { return (dc){ a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re }; }

/* C := beta*C (beta = 0 clears C, as in reference BLAS, so NaNs in C do not propagate) */
static void zscale(int m, int n, dc beta, dc *C, int ldc) {
  if (beta.re == 1 && beta.im == 0) return;
  for (int j = 0; j < n; j++) {
    dc *c = C + (size_t)j * ldc;
    if (beta.re == 0 && beta.im == 0) memset(c, 0, sizeof(dc) * m);
    else for (int i = 0; i < m; i++) c[i] = cmul(beta, c[i]);
  }
}

/* C += alpha * A * B */
static void zgemm_nn(int m, int n, int k, dc alpha, const dc *A, int lda, const dc *B, int ldb, dc *C, int ldc) {
  for (int j = 0; j < n; j++) {
    dc *c = C + (size_t)j * ldc;
    const dc *b = B + (size_t)j * ldb;
    int l = 0;
#ifdef __wasm_simd128__
    for (; l + 3 < k; l += 4) {
      dc s[4];
      for (int q = 0; q < 4; q++) s[q] = cmul(alpha, b[l + q]);
      const dc *a0 = A + (size_t)l * lda, *a1 = a0 + lda, *a2 = a1 + lda, *a3 = a2 + lda;
      v128_t r0 = wasm_f64x2_splat(s[0].re), i0 = wasm_f64x2_make(-s[0].im, s[0].im);
      v128_t r1 = wasm_f64x2_splat(s[1].re), i1 = wasm_f64x2_make(-s[1].im, s[1].im);
      v128_t r2 = wasm_f64x2_splat(s[2].re), i2 = wasm_f64x2_make(-s[2].im, s[2].im);
      v128_t r3 = wasm_f64x2_splat(s[3].re), i3 = wasm_f64x2_make(-s[3].im, s[3].im);
      for (int i = 0; i < m; i++) {
        v128_t x0 = wasm_v128_load(a0 + i), x1 = wasm_v128_load(a1 + i), x2 = wasm_v128_load(a2 + i), x3 = wasm_v128_load(a3 + i);
        v128_t acc = wasm_v128_load(c + i);
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(x0, r0));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_i64x2_shuffle(x0, x0, 1, 0), i0));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(x1, r1));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_i64x2_shuffle(x1, x1, 1, 0), i1));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(x2, r2));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_i64x2_shuffle(x2, x2, 1, 0), i2));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(x3, r3));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_i64x2_shuffle(x3, x3, 1, 0), i3));
        wasm_v128_store(c + i, acc);
      }
    }
#endif
    for (; l < k; l++) {
      dc s = cmul(alpha, b[l]);
      if (s.re == 0 && s.im == 0) continue;
      const dc *a = A + (size_t)l * lda;
      for (int i = 0; i < m; i++) { dc t = cmul(a[i], s); c[i].re += t.re; c[i].im += t.im; }
    }
  }
}

/* C += alpha * op(A) * B with op = conjugate transpose (conj = 1) or transpose: dot products of columns */
static void zgemm_tn(int conj, int m, int n, int k, dc alpha, const dc *A, int lda, const dc *B, int ldb, dc *C, int ldc) {
  int j0 = 0, i0 = 0;
#ifdef __wasm_simd128__
  /* p = Σ a·b lanewise (re·re, im·im), q = Σ a·swap(b) (re·im, im·re):
     conj:  Re = p0 + p1, Im = q0 − q1;   plain: Re = p0 − p1, Im = q0 + q1 */
  for (; j0 + 1 < n; j0 += 2) {
    const dc *b0 = B + (size_t)j0 * ldb, *b1 = b0 + ldb;
    int i = 0;
    for (; i + 1 < m; i += 2) {
      const dc *a0 = A + (size_t)i * lda, *a1 = a0 + lda;
      v128_t p00 = wasm_f64x2_splat(0), q00 = p00, p01 = p00, q01 = p00, p10 = p00, q10 = p00, p11 = p00, q11 = p00;
      for (int l = 0; l < k; l++) {
        v128_t x0 = wasm_v128_load(a0 + l), x1 = wasm_v128_load(a1 + l);
        v128_t y0 = wasm_v128_load(b0 + l), y1 = wasm_v128_load(b1 + l);
        v128_t z0 = wasm_i64x2_shuffle(y0, y0, 1, 0), z1 = wasm_i64x2_shuffle(y1, y1, 1, 0);
        p00 = wasm_f64x2_add(p00, wasm_f64x2_mul(x0, y0)); q00 = wasm_f64x2_add(q00, wasm_f64x2_mul(x0, z0));
        p01 = wasm_f64x2_add(p01, wasm_f64x2_mul(x0, y1)); q01 = wasm_f64x2_add(q01, wasm_f64x2_mul(x0, z1));
        p10 = wasm_f64x2_add(p10, wasm_f64x2_mul(x1, y0)); q10 = wasm_f64x2_add(q10, wasm_f64x2_mul(x1, z0));
        p11 = wasm_f64x2_add(p11, wasm_f64x2_mul(x1, y1)); q11 = wasm_f64x2_add(q11, wasm_f64x2_mul(x1, z1));
      }
      v128_t P[4] = { p00, p01, p10, p11 }, Q[4] = { q00, q01, q10, q11 };
      for (int t = 0; t < 4; t++) {
        double p0 = wasm_f64x2_extract_lane(P[t], 0), p1 = wasm_f64x2_extract_lane(P[t], 1);
        double q0 = wasm_f64x2_extract_lane(Q[t], 0), q1 = wasm_f64x2_extract_lane(Q[t], 1);
        dc d = conj ? (dc){ p0 + p1, q0 - q1 } : (dc){ p0 - p1, q0 + q1 };
        dc *c = C + (size_t)(j0 + (t & 1)) * ldc + i + (t >> 1);
        dc s = cmul(alpha, d);
        c->re += s.re; c->im += s.im;
      }
    }
    i0 = i;
    /* leftover row of this column pair */
    for (; i < m; i++)
      for (int jj = j0; jj < j0 + 2; jj++) {
        const dc *a = A + (size_t)i * lda, *b = B + (size_t)jj * ldb;
        dc d = { 0, 0 };
        for (int l = 0; l < k; l++) {
          double ar = a[l].re, ai = conj ? -a[l].im : a[l].im;
          d.re += ar * b[l].re - ai * b[l].im; d.im += ar * b[l].im + ai * b[l].re;
        }
        dc s = cmul(alpha, d);
        C[(size_t)jj * ldc + i].re += s.re; C[(size_t)jj * ldc + i].im += s.im;
      }
  }
  (void)i0;
#endif
  for (int j = j0; j < n; j++)
    for (int i = 0; i < m; i++) {
      const dc *a = A + (size_t)i * lda, *b = B + (size_t)j * ldb;
      dc d = { 0, 0 };
      for (int l = 0; l < k; l++) {
        double ar = a[l].re, ai = conj ? -a[l].im : a[l].im;
        d.re += ar * b[l].re - ai * b[l].im; d.im += ar * b[l].im + ai * b[l].re;
      }
      dc s = cmul(alpha, d);
      C[(size_t)j * ldc + i].re += s.re; C[(size_t)j * ldc + i].im += s.im;
    }
}

/* any other combination: op(X)(r, c) element access, plain loops */
static inline dc zop(char t, const dc *X, int ld, int r, int c) {
  if (t == 'N') return X[(size_t)c * ld + r];
  dc x = X[(size_t)r * ld + c];
  if (t == 'C') x.im = -x.im;
  return x;
}

void zgemm_(const char *ta, const char *tb, const int *M, const int *N, const int *K, const dc *alpha,
            const dc *A, const int *lda, const dc *B, const int *ldb, const dc *beta, dc *C, const int *ldc,
            size_t la, size_t lb) {
  (void)la; (void)lb;
  int m = *M, n = *N, k = *K;
  char a = up(*ta), b = up(*tb);
  if (m == 0 || n == 0) return;
  zscale(m, n, *beta, C, *ldc);
  if (k == 0 || (alpha->re == 0 && alpha->im == 0)) return;
  if (a == 'N' && b == 'N') zgemm_nn(m, n, k, *alpha, A, *lda, B, *ldb, C, *ldc);
  else if ((a == 'C' || a == 'T') && b == 'N') zgemm_tn(a == 'C', m, n, k, *alpha, A, *lda, B, *ldb, C, *ldc);
  else
    for (int j = 0; j < n; j++)
      for (int i = 0; i < m; i++) {
        dc d = { 0, 0 };
        for (int l = 0; l < k; l++) { dc t = cmul(zop(a, A, *lda, i, l), zop(b, B, *ldb, l, j)); d.re += t.re; d.im += t.im; }
        dc s = cmul(*alpha, d);
        C[(size_t)j * *ldc + i].re += s.re; C[(size_t)j * *ldc + i].im += s.im;
      }
}

/* ------------------------------------------------------------------ real */

static void dgemm_nn(int m, int n, int k, double alpha, const double *A, int lda, const double *B, int ldb, double *C, int ldc) {
  for (int j = 0; j < n; j++) {
    double *c = C + (size_t)j * ldc;
    const double *b = B + (size_t)j * ldb;
    int l = 0;
#ifdef __wasm_simd128__
    for (; l + 3 < k; l += 4) {
      const double *a0 = A + (size_t)l * lda, *a1 = a0 + lda, *a2 = a1 + lda, *a3 = a2 + lda;
      v128_t s0 = wasm_f64x2_splat(alpha * b[l]), s1 = wasm_f64x2_splat(alpha * b[l + 1]);
      v128_t s2 = wasm_f64x2_splat(alpha * b[l + 2]), s3 = wasm_f64x2_splat(alpha * b[l + 3]);
      int i = 0;
      for (; i + 1 < m; i += 2) {
        v128_t acc = wasm_v128_load(c + i);
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_v128_load(a0 + i), s0));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_v128_load(a1 + i), s1));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_v128_load(a2 + i), s2));
        acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_v128_load(a3 + i), s3));
        wasm_v128_store(c + i, acc);
      }
      for (; i < m; i++) c[i] += alpha * (a0[i] * b[l] + a1[i] * b[l + 1] + a2[i] * b[l + 2] + a3[i] * b[l + 3]);
    }
#endif
    for (; l < k; l++) {
      double s = alpha * b[l];
      if (s == 0) continue;
      const double *a = A + (size_t)l * lda;
      for (int i = 0; i < m; i++) c[i] += s * a[i];
    }
  }
}

static double ddot_cols(int k, const double *a, const double *b) {
  int l = 0;
  double d = 0;
#ifdef __wasm_simd128__
  v128_t acc = wasm_f64x2_splat(0), acc2 = acc;
  for (; l + 3 < k; l += 4) {
    acc = wasm_f64x2_add(acc, wasm_f64x2_mul(wasm_v128_load(a + l), wasm_v128_load(b + l)));
    acc2 = wasm_f64x2_add(acc2, wasm_f64x2_mul(wasm_v128_load(a + l + 2), wasm_v128_load(b + l + 2)));
  }
  acc = wasm_f64x2_add(acc, acc2);
  d = wasm_f64x2_extract_lane(acc, 0) + wasm_f64x2_extract_lane(acc, 1);
#endif
  for (; l < k; l++) d += a[l] * b[l];
  return d;
}

static inline double dop(char t, const double *X, int ld, int r, int c) { return t == 'N' ? X[(size_t)c * ld + r] : X[(size_t)r * ld + c]; }

void dgemm_(const char *ta, const char *tb, const int *M, const int *N, const int *K, const double *alpha,
            const double *A, const int *lda, const double *B, const int *ldb, const double *beta, double *C, const int *ldc,
            size_t la, size_t lb) {
  (void)la; (void)lb;
  int m = *M, n = *N, k = *K;
  char a = up(*ta), b = up(*tb);
  if (m == 0 || n == 0) return;
  if (*beta != 1)
    for (int j = 0; j < n; j++) {
      double *c = C + (size_t)j * *ldc;
      if (*beta == 0) memset(c, 0, sizeof(double) * m);
      else for (int i = 0; i < m; i++) c[i] *= *beta;
    }
  if (k == 0 || *alpha == 0) return;
  if (a == 'N' && b == 'N') dgemm_nn(m, n, k, *alpha, A, *lda, B, *ldb, C, *ldc);
  else if (a != 'N' && b == 'N')
    for (int j = 0; j < n; j++)
      for (int i = 0; i < m; i++) C[(size_t)j * *ldc + i] += *alpha * ddot_cols(k, A + (size_t)i * *lda, B + (size_t)j * *ldb);
  else
    for (int j = 0; j < n; j++)
      for (int i = 0; i < m; i++) {
        double d = 0;
        for (int l = 0; l < k; l++) d += dop(a, A, *lda, i, l) * dop(b, B, *ldb, l, j);
        C[(size_t)j * *ldc + i] += *alpha * d;
      }
}
