// Shared spectral utilities for the ENEE 630 lessons (course-local; not learning-core). Issue #40.
// Pure and deterministic; no DOM access.
//
// Convention: X[k] = Σ_{n=0}^{L−1} x[n] e^{−j2πkn/L} (negative exponent, no 1/L scaling, k and n from 0),
// the forward DFT used by every periodogram in these lessons.
// AR model: x[n] = Σ_{k=1}^{p} a_k x[n−k] + w[n], w white with variance σ², real-valued; frequency f in
// cycles/sample.
// Tapers: symmetric over n = 0..N−1 with peak value 1 before scaling (L = N − 1). Each engine keeps its
// own validation and its own list of allowed tapers; this module only evaluates the shapes.

/** AR coefficient vectors of the shared test processes, shared so the lessons cannot drift apart. */
export const COURSE_AR2 = Object.freeze([0.75, -0.5]);
export const COURSE_AR4 = Object.freeze([2.7607, -3.8106, 2.6535, -0.9238]);

/** AR power spectral density P(f) = σ² / |1 − Σ_k a_k e^{−j2πfk}|². No validation (engines check names). */
export function arPsd(a, sigma2, f) {
  let re = 1, im = 0;
  a.forEach((ak, i) => { const w = 2 * Math.PI * f * (i + 1); re -= ak * Math.cos(w); im += ak * Math.sin(w); });
  return sigma2 / (re * re + im * im);
}

/** Exact AR autocorrelation r[0..maxLag] as a Float64Array: the Yule–Walker equations
 *  r[k] − Σ_i a_i r[|k−i|] = σ² δ_k, k = 0..p, solved for r[0..p] by Gauss–Jordan elimination with
 *  partial pivoting, then the recursion r[k] = Σ_i a_i r[k−i] for k > p. maxLag must be a nonnegative
 *  integer; the engines validate it with their own messages. Operation order matches the two engine
 *  copies it replaces, so results are bit-for-bit identical (test/spectral-core.test.mjs). */
export function arAcf(a, sigma2, maxLag) {
  const p = a.length, r = new Float64Array(maxLag + 1);
  if (p === 0) { r[0] = sigma2; return r; }
  const M = Array.from({length: p + 1}, () => new Array(p + 2).fill(0));
  for (let k = 0; k <= p; k++) {
    M[k][k] += 1;
    for (let i = 1; i <= p; i++) M[k][Math.abs(k - i)] -= a[i - 1];
  }
  M[0][p + 1] = sigma2;
  for (let c = 0; c <= p; c++) {
    let piv = c;
    for (let r2 = c + 1; r2 <= p; r2++) if (Math.abs(M[r2][c]) > Math.abs(M[piv][c])) piv = r2;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r2 = 0; r2 <= p; r2++) if (r2 !== c) { const m = M[r2][c] / M[c][c]; for (let j = c; j <= p + 1; j++) M[r2][j] -= m * M[c][j]; }
  }
  const head = M.map((row, i) => row[p + 1] / row[i]);
  for (let k = 0; k <= Math.min(p, maxLag); k++) r[k] = head[k];
  for (let k = p + 1; k <= maxLag; k++) { let s = 0; for (let i = 1; i <= p; i++) s += a[i - 1] * r[k - i]; r[k] = s; }
  return r;
}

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

/** Value of a peak-1 taper at sample n of N (symmetric, L = N − 1). No validation of n or N: callers
 *  check their own domains. Unknown kinds throw RangeError('Unknown taper "kind".').
 *  Arithmetic is in exactly the operation order of the engine copies it replaces (see the frozen
 *  copies in test/spectral-core.test.mjs). */
export function taperValue(kind, n, N) {
  const L = N - 1;
  switch (kind) {
    case 'rectangular': return 1;
    case 'bartlett': return 1 - Math.abs(2 * n / L - 1);
    case 'hann': return 0.5 - 0.5 * Math.cos(2 * Math.PI * n / L);
    case 'hamming': return 0.54 - 0.46 * Math.cos(2 * Math.PI * n / L);
    case 'parzen': { const u = Math.abs(2 * n / L - 1); return u <= 0.5 ? 1 - 6 * u * u + 6 * u ** 3 : 2 * (1 - u) ** 3; }
    default: throw new RangeError(`Unknown taper "${kind}".`);
  }
}

/** Scale a taper so that Σ h[n]² = N (N = h.length); returns a new array of the same type. */
export function scaleToEnergy(h) {
  const s = Math.sqrt(h.length / h.reduce((a, v) => a + v * v, 0));
  return h.map(v => v * s);
}
