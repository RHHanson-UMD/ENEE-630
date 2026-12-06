// Original educational engine: estimating the autocorrelation sequence of a
// real, zero-mean, wide-sense stationary discrete-time process from N samples.
//
// Conventions used here:
//   r_x[k] = E{ x[n] x*[n-k] } = E{ x[n+k] x*[n] }   (real data here, so the conjugate is the identity)
//   AR(1): A(z) = 1 + a1 z^-1 with a1 = -a, i.e. pole at z = a (the model field `a` holds the pole).
//   biased    r̂[k] = (1/N)       Σ_{n=0}^{N-|k|-1} x[n+|k|] x[n],  |k| <= N-1
//   unbiased  r̃[k] = (1/(N-|k|)) Σ_{n=0}^{N-|k|-1} x[n+|k|] x[n]   (supplemental comparison)
//   frequency f in cycles/sample; DTFT P(f) = Σ_k r[k] e^{-j2πfk}; periodogram |Σ x[n] e^{-j2πfn}|² / N.
//   Indices are zero-based. The sample mean is NOT subtracted (models are zero-mean).
// No DOM access; every function is deterministic given its arguments.
import {seededUniform} from './periodogram-engine.js';

export const LIMITS = Object.freeze({minN: 2, maxN: 256, maxToeplitz: 48, maxTrials: 400});

const isNum = v => typeof v === 'number' && Number.isFinite(v);

/** Validate a process model. kinds: white, ar1, harmonic. */
export function validateModel(model) {
  if (!model || typeof model !== 'object') throw new RangeError('Model must be an object.');
  const {kind} = model;
  if (kind === 'white') {
    if (!isNum(model.sigma2) || model.sigma2 <= 0 || model.sigma2 > 100) throw new RangeError('Noise variance must be in (0, 100].');
  } else if (kind === 'ar1') {
    if (!isNum(model.a) || Math.abs(model.a) >= 1) throw new RangeError('The AR(1) pole a must satisfy |a| < 1 for a stationary process.');
    if (!isNum(model.sigma2) || model.sigma2 <= 0 || model.sigma2 > 100) throw new RangeError('Innovation variance must be in (0, 100].');
  } else if (kind === 'harmonic') {
    if (!isNum(model.amp) || model.amp < 0 || model.amp > 10) throw new RangeError('Amplitude must be in [0, 10].');
    if (!isNum(model.f0) || model.f0 < 0 || model.f0 > 0.5) throw new RangeError('Frequency must be in [0, 0.5] cycles/sample.');
    if (!isNum(model.sigma2) || model.sigma2 < 0 || model.sigma2 > 100) throw new RangeError('Noise variance must be in [0, 100].');
  } else throw new RangeError('Unknown model kind.');
  return model;
}

/** True autocorrelation r[k] (k any integer). */
export function trueAcf(model, k) {
  validateModel(model);
  if (!Number.isInteger(k)) throw new RangeError('Lag must be an integer.');
  const m = Math.abs(k);
  if (model.kind === 'white') return m === 0 ? model.sigma2 : 0;
  if (model.kind === 'ar1') return model.sigma2 * model.a ** m / (1 - model.a * model.a);
  // A cos(2π f0 n + φ), φ ~ Uniform[0, 2π), plus independent white noise.
  return model.amp * model.amp / 2 * Math.cos(2 * Math.PI * model.f0 * m) + (m === 0 ? model.sigma2 : 0);
}

/** True PSD: continuous part at f, plus spectral lines (each ±f0 carries A²/4; at f0 = 0 or 0.5 a single line carries A²/2). */
export function truePsd(model, f) {
  validateModel(model);
  if (!isNum(f)) throw new RangeError('Frequency must be finite.');
  if (model.kind === 'white') return {density: model.sigma2, lines: []};
  if (model.kind === 'ar1') {
    const {a, sigma2} = model;
    return {density: sigma2 / (1 - 2 * a * Math.cos(2 * Math.PI * f) + a * a), lines: []};
  }
  const P = model.amp * model.amp;
  const edge = model.f0 === 0 || model.f0 === 0.5;
  const lines = P === 0 ? [] : edge ? [{f: model.f0, power: P / 2}] : [{f: -model.f0, power: P / 4}, {f: model.f0, power: P / 4}];
  return {density: model.sigma2, lines};
}

function gaussian(uniform) {
  const u = Math.max(uniform(), Number.MIN_VALUE);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniform());
}

function checkN(N) {
  if (!Number.isInteger(N) || N < LIMITS.minN || N > LIMITS.maxN) throw new RangeError(`Record length N must be an integer from ${LIMITS.minN} to ${LIMITS.maxN}.`);
}
function checkSeed(seed) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be an unsigned 32-bit integer.');
}

/** One stationary realization x[0..N-1]. AR(1) starts from its stationary law, so there is no transient. */
export function generate(model, N, seed) {
  validateModel(model); checkN(N); checkSeed(seed);
  const u = seededUniform(seed);
  const x = new Array(N);
  if (model.kind === 'white') {
    const s = Math.sqrt(model.sigma2);
    for (let n = 0; n < N; n++) x[n] = s * gaussian(u);
  } else if (model.kind === 'ar1') {
    const s = Math.sqrt(model.sigma2);
    x[0] = s / Math.sqrt(1 - model.a * model.a) * gaussian(u);
    for (let n = 1; n < N; n++) x[n] = model.a * x[n - 1] + s * gaussian(u);
  } else {
    const phi = 2 * Math.PI * u(), s = Math.sqrt(model.sigma2);
    for (let n = 0; n < N; n++) x[n] = model.amp * Math.cos(2 * Math.PI * model.f0 * n + phi) + s * gaussian(u);
  }
  return x;
}

function checkData(x) {
  if (!Array.isArray(x) || x.length < 1 || x.length > LIMITS.maxN || x.some(v => !isNum(v))) throw new RangeError(`Data must be 1 to ${LIMITS.maxN} finite numbers.`);
}

/** Estimated autocorrelation for lags 0..maxLag (default N-1). Negative lags follow from r[-k] = r[k]. */
export function acfEstimate(x, normalization = 'biased', maxLag = x?.length - 1) {
  checkData(x);
  if (normalization !== 'biased' && normalization !== 'unbiased') throw new RangeError('Normalization must be "biased" or "unbiased".');
  const N = x.length;
  if (!Number.isInteger(maxLag) || maxLag < 0 || maxLag > N - 1) throw new RangeError('maxLag must be an integer from 0 to N-1.');
  const r = new Array(maxLag + 1);
  for (let k = 0; k <= maxLag; k++) {
    let s = 0;
    for (let n = 0; n < N - k; n++) s += x[n + k] * x[n];
    r[k] = s / (normalization === 'biased' ? N : N - k);
  }
  return r;
}

/** Expected value of each estimator for a zero-mean model: E r̂[k] = (1 - |k|/N) r[k] and E r̃[k] = r[k]. */
export function expectedEstimate(model, N, normalization, k) {
  checkN(N);
  if (!Number.isInteger(k) || Math.abs(k) > N - 1) throw new RangeError('Lag must satisfy |k| <= N-1.');
  const r = trueAcf(model, k);
  return normalization === 'biased' ? (1 - Math.abs(k) / N) * r : r;
}

/** Correlogram: DTFT of a symmetric lag sequence r[0..L], P(f) = r[0] + 2 Σ_{k>=1} r[k] cos(2πfk). */
export function correlogram(r, f) {
  if (!Array.isArray(r) || r.length < 1 || r.some(v => !isNum(v)) || !isNum(f)) throw new RangeError('Correlogram needs finite lags and frequency.');
  let s = r[0];
  for (let k = 1; k < r.length; k++) s += 2 * r[k] * Math.cos(2 * Math.PI * f * k);
  return s;
}

/** Periodogram |Σ_n x[n] e^{-j2πfn}|² / N, computed directly from the data (no lags). */
export function periodogram(x, f) {
  checkData(x);
  if (!isNum(f)) throw new RangeError('Frequency must be finite.');
  let re = 0, im = 0;
  for (let n = 0; n < x.length; n++) { re += x[n] * Math.cos(2 * Math.PI * f * n); im -= x[n] * Math.sin(2 * Math.PI * f * n); }
  return (re * re + im * im) / x.length;
}

/** M x M symmetric Toeplitz matrix T[i][j] = r[|i-j|]. */
export function toeplitz(r, M) {
  if (!Array.isArray(r) || !Number.isInteger(M) || M < 1 || M > r.length || M > LIMITS.maxToeplitz) throw new RangeError(`Toeplitz size must be 1..min(${LIMITS.maxToeplitz}, available lags).`);
  return Array.from({length: M}, (_, i) => Array.from({length: M}, (_, j) => r[Math.abs(i - j)]));
}

/** Eigenvalues of a real symmetric matrix by cyclic Jacobi rotations, sorted ascending.
 *  Converges quadratically; stops when the off-diagonal Frobenius norm is below 1e-14 of the total. */
export function symmetricEigenvalues(A) {
  const n = A.length;
  if (!n || A.some(row => row.length !== n || row.some(v => !isNum(v)))) throw new RangeError('Matrix must be square and finite.');
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (Math.abs(A[i][j] - A[j][i]) > 1e-12 * (1 + Math.abs(A[i][j]))) throw new RangeError('Matrix must be symmetric.');
  const a = A.map(row => row.slice());
  const total = Math.sqrt(a.flat().reduce((s, v) => s + v * v, 0)) || 1;
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (Math.sqrt(off) <= 1e-14 * total) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
    }
  }
  return a.map((row, i) => row[i]).sort((x, y) => x - y);
}

/** Ensemble mean and standard deviation of each estimator at lags 0..maxLag over independent realizations. */
export function ensembleStats(model, N, trials, seed, maxLag) {
  validateModel(model); checkN(N); checkSeed(seed);
  if (!Number.isInteger(trials) || trials < 2 || trials > LIMITS.maxTrials) throw new RangeError(`Realizations must be 2..${LIMITS.maxTrials}.`);
  if (!Number.isInteger(maxLag) || maxLag < 0 || maxLag > N - 1) throw new RangeError('maxLag must be 0..N-1.');
  const acc = {biased: [], unbiased: []};
  for (const key of Object.keys(acc)) acc[key] = {s: new Array(maxLag + 1).fill(0), s2: new Array(maxLag + 1).fill(0)};
  for (let t = 0; t < trials; t++) {
    // Seeds spaced by a large odd constant give well-separated streams.
    const x = generate(model, N, (seed + Math.imul(t + 1, 0x9E3779B1)) >>> 0);
    for (const key of ['biased', 'unbiased']) {
      const r = acfEstimate(x, key, maxLag);
      for (let k = 0; k <= maxLag; k++) { acc[key].s[k] += r[k]; acc[key].s2[k] += r[k] * r[k]; }
    }
  }
  const out = {};
  for (const key of ['biased', 'unbiased']) {
    const mean = acc[key].s.map(v => v / trials);
    const sd = acc[key].s2.map((v, k) => Math.sqrt(Math.max(0, (v - trials * mean[k] * mean[k]) / (trials - 1))));
    out[key] = {mean, sd};
  }
  return out;
}

/** Everything the lesson displays for one realization, in one call. */
export function analyze(x, {toeplitzSize = Math.min(16, x.length), freqCount = 257} = {}) {
  checkData(x);
  if (x.length < 2) throw new RangeError('Need at least two samples.');
  if (!Number.isInteger(freqCount) || freqCount < 3 || freqCount > 2049) throw new RangeError('freqCount must be 3..2049.');
  const biased = acfEstimate(x, 'biased'), unbiased = acfEstimate(x, 'unbiased');
  const M = Math.min(toeplitzSize, x.length, LIMITS.maxToeplitz);
  const eigB = symmetricEigenvalues(toeplitz(biased, M)), eigU = symmetricEigenvalues(toeplitz(unbiased, M));
  const freqs = Array.from({length: freqCount}, (_, i) => 0.5 * i / (freqCount - 1));
  const corrB = freqs.map(f => correlogram(biased, f)), corrU = freqs.map(f => correlogram(unbiased, f));
  // Round-off scales: |T|₂ ≤ |r[0]| + 2Σ_{1≤k<M}|r[k]| bounds the Toeplitz eigenvalues, and the same l1 sum over
  // all lags bounds the correlogram. Computed values within 1e-12 of these scales are numerically zero.
  const l1 = (r, m) => r.slice(0, m).reduce((s, v, k) => s + (k ? 2 : 1) * Math.abs(v), 0);
  const tolEigU = 1e-12 * l1(unbiased, M), tolCorrU = 1e-12 * l1(unbiased, unbiased.length);
  let worstRatio = 0;
  for (let k = 1; k < unbiased.length; k++) if (unbiased[0] > 0) worstRatio = Math.max(worstRatio, Math.abs(unbiased[k]) / unbiased[0]);
  return {N: x.length, M, biased, unbiased, eigB, eigU, freqs, corrB, corrU,
    minCorrB: Math.min(...corrB), minCorrU: Math.min(...corrU), worstUnbiasedRatio: worstRatio, tolEigU, tolCorrU};
}

/** Parse user-typed data: numbers separated by commas, spaces or semicolons. */
export function parseSequence(text) {
  if (typeof text !== 'string') throw new RangeError('Enter numbers separated by commas or spaces.');
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 64) throw new RangeError('Enter between 2 and 64 numbers.');
  const x = parts.map(Number);
  if (x.some(v => !Number.isFinite(v) || Math.abs(v) > 1e6)) throw new RangeError('Every entry must be a finite number with magnitude at most 1e6.');
  return x;
}

/** Original practice problem: a short integer sequence; answers for lags 1 and 2. */
export function practiceProblem(seed) {
  checkSeed(seed);
  const u = seededUniform(seed);
  const N = 4 + Math.floor(u() * 2); // 4 or 5 samples
  let x;
  do { x = Array.from({length: N}, () => Math.floor(u() * 7) - 3); } while (x.every(v => v === 0));
  const b = acfEstimate(x, 'biased', 2), ub = acfEstimate(x, 'unbiased', 2);
  return {x, answers: {r0: b[0], b1: b[1], u1: ub[1], b2: b[2], u2: ub[2]}};
}

export function checkNumeric(expected, given) {
  const s = typeof given === 'string' ? given.trim() : given;
  if (s === '' || s == null) return {ok: false};
  // Accept simple fractions such as 7/3.
  let g = Number(s);
  if (typeof s === 'string' && /^-?\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(s)) { const [p, q] = s.split('/').map(Number); g = q === 0 ? NaN : p / q; }
  if (!Number.isFinite(g)) return {ok: false};
  return {ok: Math.abs(g - expected) <= Math.max(0.01, 0.005 * Math.abs(expected))};
}

/** Step-through derivation of why the 1/N estimate is positive semidefinite, with live numbers for data x. */
export function derivationSteps(x, toeplitzSize = Math.min(16, x.length)) {
  const a = analyze(x, {toeplitzSize, freqCount: 257});
  const fmt = v => (Math.abs(v) < 5e-10 ? 0 : v).toFixed(4);
  const f0 = 0.1, pB = correlogram(a.biased, f0), pX = periodogram(x, f0), pU = correlogram(a.unbiased, f0);
  const show = r => r.slice(0, 3).map(fmt).join(', ');
  return [
    {title: 'Estimate the lags', formula: `r̂[0..2] = ${show(a.biased)}   (1/N)     r̃[0..2] = ${show(a.unbiased)}   (1/(N−k))`,
      detail: `Both estimators add the same N − k products x[n+k]x[n]; only the divisor differs. With N = ${a.N}, the last lag k = ${a.N - 1} averages a single product.`},
    {title: 'Recognize a deterministic autocorrelation', formula: 'r̂[k] = (1/N) Σ_n x[n+k] x[n],  x[n] = 0 outside 0..N−1',
      detail: 'Zero-padding outside the record turns the 1/N estimate into the autocorrelation of a finite-energy sequence, divided by N. Every true autocorrelation has a nonnegative DTFT.'},
    {title: 'Its DTFT is the periodogram', formula: `Σ_k r̂[k] e^{−j2πfk} = |X(f)|² / N;  at f = 0.1: ${fmt(pB)} = ${fmt(pX)}`,
      detail: 'Correlation in time is multiplication by the conjugate in frequency: X(f)X*(f)/N. The left value comes from the lags and the right value from the data directly. They agree, and both are nonnegative for every f.'},
    {title: 'Nonnegative spectrum ⇒ PSD Toeplitz matrix', formula: `uᵀ T u = ∫ P̂(f) |U(f)|² df ≥ 0;  smallest eigenvalue (M = ${a.M}) = ${fmt(a.eigB[0])}`,
      detail: 'For any vector u with DTFT U(f), the Toeplitz quadratic form equals a frequency integral of the spectrum weighted by |U(f)|². A nonnegative spectrum makes every eigenvalue nonnegative; it is strictly positive whenever x is not identically zero.'},
    {title: 'The unbiased estimate loses the guarantee', formula: `r̃[k] = r̂[k] · N/(N−|k|);  P̃(0.1) = ${fmt(pU)},  min P̃ = ${fmt(a.minCorrU)},  smallest eigenvalue = ${fmt(a.eigU[0])}`,
      detail: 'Multiplying the lags by N/(N−|k|) multiplies by a window that grows toward the end of the record. Its DTFT is not nonnegative, so the correlogram can dip below zero and the Toeplitz matrix can have negative eigenvalues, an impossible "negative power".'},
    {title: 'The price of each choice', formula: 'E r̂[k] = (1 − |k|/N) r[k]     E r̃[k] = r[k]     spread: the ensemble bands in the autocorrelation plot',
      detail: 'The 1/N estimate is biased toward zero at large lags (a triangular, Bartlett window) but its spread stays small. For the random models, the shaded mean ± 1 SD bands in the autocorrelation plot show this by Monte Carlo over the ensemble realizations: the orange 1/(N−k) band widens toward the largest lags, where the fewest products are averaged, while the green 1/N band stays narrow. For a fixed k both bias terms vanish as N → ∞, but consistency also needs the variance to vanish, which wide-sense stationarity alone does not give: it needs an ergodicity condition, such as a Gaussian process with Σ r[k]² < ∞ (true for the white and AR(1) models). The random-phase sinusoid is ergodic for 0 < f₀ < ½ but not at f₀ = 0 or ½, where r̂[k] tends to A²cos²φ·(±1)^k (plus σ² at k = 0) instead of r[k].'},
  ];
}

// ---- Practice interface ----
// The lesson page and the review page render, solve and grade the practice problem through these functions.
// grade(answers, raw) takes raw input/select values in PRACTICE_FIELDS order; answerKey(P) gives values that grade as correct.

/** Answer controls of the practice form, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'pr-r0', label: 'r̂[0]'},
  {id: 'pr-b1', label: 'r̂[1] (1/N)'},
  {id: 'pr-u1', label: 'r̃[1] (1/(N−1))'},
  {id: 'pr-b2', label: 'r̂[2] (1/N)'},
];

const fixedP = (v, d) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);

/** Lag sums Σ x[n+k]x[n] for k = 0, 1, 2, with the products written out. */
export function practiceSums(x) { const N = x.length; return [0, 1, 2].map(k => { let s = 0; const terms = []; for (let n = 0; n < N - k; n++) { s += x[n + k] * x[n]; const p = v => (v < 0 ? `(−${-v})` : `${v}`); terms.push(`${p(x[n + k])}·${p(x[n])}`); } return {s, terms}; }); }

/** The data line shown with the problem. */
export function problemText(P) { return `x = [${P.x.join(', ')}]   (N = ${P.x.length})`; }

/** Worked solution, one string per displayed step. */
export function solutionText(P) {
  const N = P.x.length, S = practiceSums(P.x), A = P.answers;
  return [
    `k = 0: ${S[0].terms.join(' + ')} = ${S[0].s};  r̂[0] = ${S[0].s}/${N} = ${fixedP(A.r0, 3)}.`,
    `k = 1: ${S[1].terms.join(' + ')} = ${S[1].s};  r̂[1] = ${S[1].s}/${N} = ${fixedP(A.b1, 3)},  r̃[1] = ${S[1].s}/${N - 1} = ${fixedP(A.u1, 3)}.`,
    `k = 2: ${S[2].terms.join(' + ')} = ${S[2].s};  r̂[2] = ${S[2].s}/${N} = ${fixedP(A.b2, 3)}  (r̃[2] = ${fixedP(A.u2, 3)}).`];
}

export function grade(answers, raw) { return [answers.r0, answers.b1, answers.u1, answers.b2].map((v, i) => checkNumeric(v, raw[i]).ok); }

export function answerKey(P) { const A = P.answers; return [A.r0, A.b1, A.u1, A.b2].map(String); }
