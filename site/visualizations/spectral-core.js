// Shared spectral utilities for the ENEE 630 lessons (course-local; not learning-core). Issue #40.
// Pure and deterministic; no DOM access.
//
// Convention: X[k] = Σ_{n=0}^{L−1} x[n] e^{−j2πkn/L} (negative exponent, no 1/L scaling, k and n from 0),
// the forward DFT used by every periodogram in these lessons. This first step moves only the FFT; the
// AR autocorrelation and taper definitions are consolidated separately after their conventions are
// compared (see #40).

/** In-place iterative radix-2 decimation-in-time FFT of the complex sequence re + j·im.
 *  L = re.length must be a power of two (callers guarantee it; no check here, as in the original
 *  taper-engine.js copy). Arithmetic and operation order are those of the two copies it replaces,
 *  so results are bit-for-bit identical (test/spectral-core.test.mjs). */
export function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** FFT of a real sequence x (length a power of two, checked). Returns new {re, im} Float64Arrays. */
export function fftReal(x) {
  const n = x.length;
  if (n & (n - 1)) throw new RangeError('FFT length must be a power of two.');
  const re = Float64Array.from(x), im = new Float64Array(n);
  fftInPlace(re, im);
  return {re, im};
}
