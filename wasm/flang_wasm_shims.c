/*
 * ABI shims for building Quantum ESPRESSO with the r-wasm flang
 * (ghcr.io/r-wasm/flang-wasm, flang 23.x targeting wasm32-unknown-emscripten).
 *
 * That compiler has two ABI quirks that native targets tolerate but wasm does
 * not (wasm-ld turns every call with a mismatching signature into a trap):
 *
 *  1. Runtime calls: the patch "Use i32 for long in MLIR" makes the compiler
 *     lower the host type `long` as i32. On the Linux host std::int64_t and
 *     std::uint64_t are `long`, so every flang-runtime entry point with a
 *     64-bit integer parameter or result is called with an i32 instead.
 *     INQUIRE keyword hashes (uint64 base-26 packings) arrive truncated to
 *     their low 32 bits.
 *
 *  2. BIND(C) calls: character dummies (`character(kind=c_char) :: s(*)`)
 *     still get a trailing hidden length argument, and c_size_t/c_long are
 *     8 bytes on the Fortran side while they are 4 bytes in wasm32 C.
 *
 * tools/wasm-fc rewrites every reference to an affected symbol X in
 * Fortran-compiled code to __wrap_X (with the signature flang emits), which
 * forwards to the genuine X. The list of wrapped symbols is in wrap.syms.
 * (wasm-ld --wrap cannot be used: it turns the mismatch into a trap first.)
 */
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#include <malloc.h>
#include <emscripten/heap.h>

typedef void *Cookie;

/* ---------------------------------------------------------------- 1. runtime */

/* SYSTEM_CLOCK: always answer with the default-kind clock, so that count,
 * rate and max stay mutually consistent and fit the i32 the caller expects. */
int64_t _FortranASystemClockCount(int kind);
int64_t _FortranASystemClockCountRate(int kind);
int64_t _FortranASystemClockCountMax(int kind);
int32_t __wrap__FortranASystemClockCount(int kind) { return (int32_t)_FortranASystemClockCount(4); }
int32_t __wrap__FortranASystemClockCountRate(int kind) { return (int32_t)_FortranASystemClockCountRate(4); }
int32_t __wrap__FortranASystemClockCountMax(int kind) { return (int32_t)_FortranASystemClockCountMax(4); }

int64_t _FortranASize(const void *desc, const char *file, int line);
int64_t _FortranASizeDim(const void *desc, int dim, const char *file, int line);
int32_t __wrap__FortranASize(const void *desc, const char *file, int line) {
  return (int32_t)_FortranASize(desc, file, line);
}
int32_t __wrap__FortranASizeDim(const void *desc, int dim, const char *file, int line) {
  return (int32_t)_FortranASizeDim(desc, dim, file, line);
}

void _FortranADescriptorAt(void *storage, int64_t offset, void *desc);
void _FortranAValueAt(void *storage, int64_t offset, void *desc);
void __wrap__FortranADescriptorAt(void *storage, int32_t offset, void *desc) {
  _FortranADescriptorAt(storage, offset, desc);
}
void __wrap__FortranAValueAt(void *storage, int32_t offset, void *desc) {
  _FortranAValueAt(storage, offset, desc);
}

bool _FortranAioOutputInteger64(Cookie, int64_t);
bool _FortranAioSetRec(Cookie, int64_t);
bool _FortranAioSetPos(Cookie, int64_t);
bool __wrap__FortranAioOutputInteger64(Cookie c, int32_t v) { return _FortranAioOutputInteger64(c, v); }
bool __wrap__FortranAioSetRec(Cookie c, int32_t v) { return _FortranAioSetRec(c, v); }
bool __wrap__FortranAioSetPos(Cookie c, int32_t v) { return _FortranAioSetPos(c, v); }

/* INQUIRE keywords, hashed as in flang/Runtime/io-api.h:HashInquiryKeyword */
static const char *const inquiry_keywords[] = {
    "ACCESS", "ACTION", "ASYNCHRONOUS", "BLANK", "CARRIAGECONTROL", "CONVERT",
    "DECIMAL", "DELIM", "DIRECT", "DISPOSE", "ENCODING", "FORM", "FORMATTED",
    "NAME", "PAD", "POSITION", "READ", "READWRITE", "ROUND", "SEQUENTIAL",
    "SIGN", "STREAM", "UNFORMATTED", "WRITE", "EXIST", "NAMED", "OPENED",
    "PENDING", "ID", "NEXTREC", "NUMBER", "POS", "RECL", "SIZE"};

static uint64_t hash_keyword(const char *p) {
  uint64_t hash = 1;
  for (; *p; ++p) hash = 26 * hash + (uint64_t)(*p - 'A');
  return hash;
}

static uint64_t untruncate_hash(int32_t h) {
  for (size_t i = 0; i < sizeof inquiry_keywords / sizeof *inquiry_keywords; ++i) {
    uint64_t full = hash_keyword(inquiry_keywords[i]);
    if ((uint32_t)full == (uint32_t)h) return full;
  }
  return (uint32_t)h;
}

bool _FortranAioInquireCharacter(Cookie, uint64_t, char *, size_t);
bool _FortranAioInquireLogical(Cookie, uint64_t, bool *);
bool _FortranAioInquireInteger64(Cookie, uint64_t, int64_t *, int kind);
bool __wrap__FortranAioInquireCharacter(Cookie c, int32_t h, char *s, size_t n) {
  return _FortranAioInquireCharacter(c, untruncate_hash(h), s, n);
}
bool __wrap__FortranAioInquireLogical(Cookie c, int32_t h, bool *v) {
  return _FortranAioInquireLogical(c, untruncate_hash(h), v);
}
bool __wrap__FortranAioInquireInteger64(Cookie c, int32_t h, int64_t *v, int kind) {
  return _FortranAioInquireInteger64(c, untruncate_hash(h), v, kind);
}

/* ------------------------------------------------------ 2. BIND(C) callees */
/* Trailing `int` parameters are the spurious hidden character lengths. */

int remove(const char *);
int rename(const char *, const char *);
int chmod(const char *, unsigned);
int chdir(const char *);
int mkdir(const char *, unsigned);
int rmdir(const char *);
char *getcwd(char *, size_t);
int __wrap_remove(const char *p, int l) { return remove(p); }
int __wrap_rename(const char *a, const char *b, int la, int lb) { return rename(a, b); }
int __wrap_chmod(const char *p, int mode, int l) { return chmod(p, (unsigned)mode); }
int __wrap_chdir(const char *p, int l) { return chdir(p); }
int __wrap_mkdir(const char *p, int mode, int l) { return mkdir(p, (unsigned)mode); }
int __wrap_rmdir(const char *p, int l) { return rmdir(p); }
char *__wrap_getcwd(char *buf, int64_t size, int l) { return getcwd(buf, (size_t)size); }

/* QE's own C helpers (UtilXlib, Modules) */
int c_mkdir_safe(const char *);
int copy(const char *, const char *);
void get_md5(const char *, char *, int *);
double eval_infix(int *, const char *, int);
void open_socket(int *, int *, int *, const char *);
int __wrap_c_mkdir_safe(const char *p, int l) { return c_mkdir_safe(p); }
int __wrap_copy(const char *a, const char *b, int la, int lb) { return copy(a, b); }
void __wrap_get_md5(const char *f, char *m, int *err, int lf, int lm) { get_md5(f, m, err); }
double __wrap_eval_infix(int *ierr, const char *s, int n, int l) { return eval_infix(ierr, s, n); }
void __wrap_open_socket(int *fd, int *inet, int *port, const char *host, int l) {
  open_socket(fd, inet, port, host);
}
/* memusage.c reads /proc, which does not exist here: report the wasm heap instead (kB). */
int64_t __wrap_c_getMemUsage(void) { return (int64_t)mallinfo().uordblks / 1024; }
int64_t __wrap_c_getMemAvail(void) {
  return ((int64_t)emscripten_get_heap_max() - (int64_t)mallinfo().uordblks) / 1024;
}
