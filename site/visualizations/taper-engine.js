/** Pure engine: tapering a random-process periodogram trades local and global bias,
 *  while the variance stays about (E P̂(f))^2 whatever the taper or record length (Gaussian process,
 *  f away from 0 and 1/2), and E P̂(f) → P(f) for a continuous spectrum as N grows.
 *
 *  Conventions (frequencies in cycles/sample, unit sampling interval):
 *    tapered estimate   P̂(f) = (1/N) |Σ_{n=0}^{N-1} h[n] x[n] e^{-j2πfn}|²
 *    taper scaling      Σ h[n]² = N, so a white process with variance σ² gives E P̂(f) = σ²
 *    expected value     E P̂(f) = (1/N) ∫_{-1/2}^{1/2} |H(f - f')|² P(f') df'
 *                              = (1/N) Σ_{|τ|<N} r(τ) c_h(τ) e^{-j2πfτ},  c_h(τ) = Σ_n h[n] h[n+τ]
 *  Processes are AR(p): x[n] = Σ a_k x[n-k] + w[n], w white with variance σ².
 *  No DOM access; deterministic given the arguments.
 */
import {seededUniform} from './periodogram-engine.js';
import {fftInPlace as fft, arAcf, arPsd, COURSE_AR2, COURSE_AR4, taperValue, scaleToEnergy} from './spectral-core.js'; // fft: in-place radix-2, X[k] = Σ x[n]e^{−j2πkn/L}

export const LIMITS = Object.freeze({lengths: [64, 128, 256, 512], maxTrials: 400});
export const TAPERS = Object.freeze(['rectangular', 'bartlett', 'hann', 'hamming', 'parzen']);
export const TAPER_LABELS = Object.freeze({rectangular: 'rectangular', bartlett: 'Bartlett', hann: 'Hann', hamming: 'Hamming', parzen: 'Parzen'});
export const PROCESSES = Object.freeze({
  white: Object.freeze({label: 'White noise', a: Object.freeze([]), sigma2: 1}),
  ar2: Object.freeze({label: 'AR(2)', a: COURSE_AR2, sigma2: 1}),
  ar4: Object.freeze({label: 'AR(4)', a: COURSE_AR4, sigma2: 1}),
});

function checkN(N) {
  if (!Number.isInteger(N) || N < 2 || N > 4096) throw new RangeError('Record length N must be an integer from 2 to 4096.');
}
function getProcess(name) {
  const p = PROCESSES[name];
  if (!p) throw new RangeError(`Unknown process "${name}".`);
  return p;
}

/** Taper with peak value 1 (the shape drawn on the slides), symmetric over n = 0..N-1. */
export function rawTaper(name, N) {
  checkN(N);
  const h = new Float64Array(N);
  for (let n = 0; n < N; n++) h[n] = taperValue(name, n, N); // shared shapes (spectral-core.js)
  return h;
}

/** Taper scaled so that Σ h² = N. */
export function taper(name, N) {
  return scaleToEnergy(rawTaper(name, N));
}

/** True power spectral density σ² / |1 - Σ a_k e^{-j2πfk}|² (shared arPsd in spectral-core.js). */
export function truePsd(processName, f) {
  const {a, sigma2} = getProcess(processName);
  return arPsd(a, sigma2, f);
}

/** Exact autocorrelation r(0..maxLag) from the Yule–Walker equations, then the AR recursion
 *  (shared arAcf in spectral-core.js). */
export function trueAcf(processName, maxLag) {
  const {a, sigma2} = getProcess(processName);
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new RangeError('maxLag must be a non-negative integer.');
  return arAcf(a, sigma2, maxLag);
}

/** Taper autocorrelation c_h(τ) = Σ_n h[n] h[n+τ], τ = 0..N-1. */
export function taperAcf(h) {
  const N = h.length, c = new Float64Array(N);
  for (let t = 0; t < N; t++) { let s = 0; for (let n = 0; n + t < N; n++) s += h[n] * h[n + t]; c[t] = s; }
  return c;
}

/** Exact E P̂(f) for each f, via the lag-domain form. */
export function expectedTapered(processName, h, freqs) {
  const N = h.length, r = trueAcf(processName, N - 1), c = taperAcf(h);
  return freqs.map(f => {
    let s = r[0] * c[0];
    for (let t = 1; t < N; t++) s += 2 * r[t] * c[t] * Math.cos(2 * Math.PI * f * t);
    return Math.max(s / N, 0);
  });
}

/** Exact variance for a Gaussian process: Var P̂(f) = (E P̂(f))² + |Q(f)|²,
 *  Q(f) = (1/N) Σ_n Σ_m h[n] h[m] r(n−m) e^{-j2πf(n+m)}  (the "pseudo-covariance" term).
 *  Q(0) = Q(1/2) = E P̂, giving 2E²; for 0 < f < 1/2, Q is usually small and Var ≈ E² ≈ P². */
export function exactVariance(processName, h, freqs) {
  const N = h.length, r = trueAcf(processName, N - 1), E = expectedTapered(processName, h, freqs);
  return freqs.map((f, i) => {
    const vr = new Float64Array(N), vi = new Float64Array(N);
    for (let n = 0; n < N; n++) { vr[n] = h[n] * Math.cos(2 * Math.PI * f * n); vi[n] = -h[n] * Math.sin(2 * Math.PI * f * n); }
    let qr = 0, qi = 0;
    for (let n = 0; n < N; n++) {
      let sr = 0, si = 0; // (R v)[n]
      for (let m = 0; m < N; m++) { const rv = r[Math.abs(n - m)]; sr += rv * vr[m]; si += rv * vi[m]; }
      qr += vr[n] * sr - vi[n] * si; qi += vr[n] * si + vi[n] * sr;
    }
    qr /= N; qi /= N;
    return {variance: E[i] * E[i] + qr * qr + qi * qi, ratio: 1 + (qr * qr + qi * qi) / (E[i] * E[i])};
  });
}

/** |H(f)|² = |Σ h[n] e^{-j2πfn}|². */
export function kernel(h, f) {
  let re = 0, im = 0;
  for (let n = 0; n < h.length; n++) { const w = 2 * Math.PI * f * n; re += h[n] * Math.cos(w); im -= h[n] * Math.sin(w); }
  return re * re + im * im;
}

/** Side-lobe level, half-power width and equivalent noise bandwidth of a taper (widths in DFT bins 1/N). */
export function windowMetrics(h) {
  const N = h.length, K = kernelGrid(h, 64 * N), step = 1 / (64 * N), K0 = K[0];
  let i = 1, halfPower = null;
  // Walk down the main lobe to its first local minimum.
  while (i < K.length && K[i] <= K[i - 1]) {
    if (halfPower == null && K[i] <= K0 / 2) halfPower = 2 * i * step * N;
    i++;
  }
  let side = 0;
  for (; i < K.length; i++) side = Math.max(side, K[i]);
  const sum = h.reduce((a, v) => a + v, 0), sum2 = h.reduce((a, v) => a + v * v, 0);
  return {
    sidelobeDb: side > 0 ? 10 * Math.log10(side / K0) : -Infinity,
    halfPowerBins: halfPower,
    enbwBins: N * sum2 / (sum * sum),
  };
}

/** |H(k/M)|² for k = 0..M/2 by a zero-padded FFT (M rounded up to a power of two ≥ N). */
export function kernelGrid(h, M) {
  let L = 1;
  while (L < Math.max(M, h.length)) L <<= 1;
  const re = new Float64Array(L), im = new Float64Array(L);
  re.set(h);
  fft(re, im);
  return Array.from({length: L / 2 + 1}, (_, k) => re[k] * re[k] + im[k] * im[k]);
}

/** Uniform frequency grid on [0, 1/2]. */
export const frequencyGrid = (count = 257) => Array.from({length: count}, (_, i) => 0.5 * i / (count - 1));

/** dB summary of the expected estimate against the truth. */
export function biasSummary(processName, h, freqs = frequencyGrid(257)) {
  const E = expectedTapered(processName, h, freqs), P = freqs.map(f => truePsd(processName, f));
  const db = E.map((e, i) => 10 * Math.log10(e / P[i]));
  let worst = 0, at = 0;
  db.forEach((d, i) => { if (Math.abs(d) > Math.abs(worst)) { worst = d; at = freqs[i]; } });
  return {freqs, expected: E, truth: P, errorDb: db, worstDb: worst, worstAt: at};
}

/** Name the dominant bias: 'small' (≤ 2 dB everywhere), 'local' (worst error within three
 *  half-power widths of a spectral peak: main-lobe smoothing) or 'leakage' (far from every peak). */
export function classifyBias(summary, h) {
  if (Math.abs(summary.worstDb) <= 2) return 'small';
  const {truth, freqs} = summary, peaks = [];
  for (let i = 0; i < truth.length; i++) {
    const left = i === 0 ? -Infinity : truth[i - 1], right = i === truth.length - 1 ? -Infinity : truth[i + 1];
    if (truth[i] > left && truth[i] >= right) peaks.push(freqs[i]);
  }
  const reach = 3 * windowMetrics(h).halfPowerBins / h.length;
  return peaks.some(p => Math.abs(p - summary.worstAt) <= reach) ? 'local' : 'leakage';
}

// ---- Simulation ----
function gaussianSource(seed) {
  const u = seededUniform(seed);
  return () => Math.sqrt(-2 * Math.log(Math.max(u(), 1e-300))) * Math.cos(2 * Math.PI * u());
}

/** Seeded AR realization of length N after a burn-in long enough for the AR(4) poles. */
export function simulate(processName, N, seed, burnIn = 4000) {
  const {a, sigma2} = getProcess(processName);
  checkN(N);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a whole number from 0 to 4294967295.');
  const g = gaussianSource(seed), sd = Math.sqrt(sigma2), p = a.length, total = N + burnIn;
  const x = new Float64Array(total);
  for (let n = 0; n < total; n++) {
    let s = sd * g();
    for (let i = 1; i <= p && n - i >= 0; i++) s += a[i - 1] * x[n - i];
    x[n] = s;
  }
  return x.slice(burnIn);
}

/** Tapered periodogram at f_k = k/M, k = 0..M/2 (M a power of two ≥ N; zero padding only refines the grid). */
export function taperedPeriodogram(x, h, M) {
  const N = x.length;
  if (h.length !== N) throw new RangeError('Taper and data lengths differ.');
  if (!Number.isInteger(M) || M < N || (M & (M - 1)) !== 0) throw new RangeError('M must be a power of two ≥ N.');
  const re = new Float64Array(M), im = new Float64Array(M);
  for (let n = 0; n < N; n++) re[n] = h[n] * x[n];
  fft(re, im);
  return Array.from({length: M / 2 + 1}, (_, k) => (re[k] * re[k] + im[k] * im[k]) / N);
}

/** Direct DTFT evaluation (reference for tests). */
export function taperedPeriodogramAt(x, h, f) {
  let re = 0, im = 0;
  for (let n = 0; n < x.length; n++) { const w = 2 * Math.PI * f * n; re += h[n] * x[n] * Math.cos(w); im -= h[n] * x[n] * Math.sin(w); }
  return (re * re + im * im) / x.length;
}

/** Ensemble of independent records: per-frequency mean and variance of P̂ on the grid k/(2N),
 *  plus the same statistics at any extra frequencies (evaluated directly, not snapped to the grid). */
export function ensemble(processName, taperName, N, trials, seed, extra = []) {
  if (!LIMITS.lengths.includes(N)) throw new RangeError(`N must be one of ${LIMITS.lengths.join(', ')}.`);
  if (!Number.isInteger(trials) || trials < 2 || trials > LIMITS.maxTrials) throw new RangeError(`Trials must be 2..${LIMITS.maxTrials}.`);
  const h = taper(taperName, N), M = 2 * N, K = M / 2 + 1;
  const sum = new Float64Array(K), sum2 = new Float64Array(K);
  const xs = new Float64Array(extra.length), xs2 = new Float64Array(extra.length);
  let first = null;
  for (let t = 0; t < trials; t++) {
    const x = simulate(processName, N, (seed + Math.imul(t, 2654435761)) >>> 0);
    const P = taperedPeriodogram(x, h, M);
    if (t === 0) first = P;
    for (let k = 0; k < K; k++) { sum[k] += P[k]; sum2[k] += P[k] * P[k]; }
    extra.forEach((f, j) => { const v = taperedPeriodogramAt(x, h, f); xs[j] += v; xs2[j] += v * v; });
  }
  const freqs = Array.from({length: K}, (_, k) => k / M);
  const mean = Array.from(sum, s => s / trials);
  const variance = Array.from(sum2, (s, k) => Math.max(0, (s - trials * mean[k] ** 2) / (trials - 1)));
  const stats = (s, s2) => { const m = s / trials; return {mean: m, variance: Math.max(0, (s2 - trials * m * m) / (trials - 1))}; };
  return {freqs, mean, variance, first, h, extra: extra.map((f, j) => ({f, ...stats(xs[j], xs2[j])}))};
}

/** Average of Var/E² over interior frequencies (≈ 1 for any taper for a Gaussian process;
 *  at f = 0 and ½ the ratio is 2 for real data). */
export function normalizedVariance(processName, ens, margin = 0.05) {
  const E = expectedTapered(processName, ens.h, ens.freqs);
  let s = 0, n = 0;
  ens.freqs.forEach((f, k) => { if (f > margin && f < 0.5 - margin) { s += ens.variance[k] / (E[k] * E[k]); n++; } });
  return s / n;
}

// ---- Teaching helpers ----
export function derivationSteps(processName, taperName, N, probe) {
  const h = taper(taperName, N), m = windowMetrics(h);
  const E = expectedTapered(processName, h, [probe])[0], P = truePsd(processName, probe);
  const f4 = v => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4), db = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} dB`;
  const errDb = 10 * Math.log10(E / P);
  return [
    {title: 'Taper the record, then take the periodogram', formula: 'P̂(f) = (1/N) |Σₙ h[n] x[n] e^(−j2πfn)|²',
      detail: `The rectangular taper h[n] = 1 gives the ordinary periodogram. Here h is the ${TAPER_LABELS[taperName]} taper, scaled so that Σ h² = N.`},
    {title: 'Its mean smooths the true spectrum with |H|²', formula: 'E P̂(f) = (1/N) ∫ |H(f − f′)|² P(f′) df′',
      detail: 'Write |P̂|² as a double sum, take expectations to get r(n − m), and recognize a convolution in frequency. With Σ h² = N the kernel (1/N)|H|² has unit area, so a flat spectrum is estimated without bias.'},
    {title: 'Main lobe: local bias', formula: `half-power width ≈ ${m.halfPowerBins.toFixed(2)} bins of 1/N = ${(m.halfPowerBins / N).toFixed(4)} cycles/sample`,
      detail: 'Within the main lobe, nearby frequencies are averaged together: sharp peaks are blurred and close peaks merge. Tapers widen this lobe compared with the rectangle.'},
    {title: 'Side lobes: global bias (leakage)', formula: `highest side lobe = ${m.sidelobeDb.toFixed(1).replace("-", "−")} dB relative to the main lobe`,
      detail: 'Far-away strong peaks leak in through the side lobes. When the spectrum has a large dynamic range this dominates weak regions. Lower side lobes fix it.'},
    {title: 'At the probe frequency', formula: `f = ${probe.toFixed(3)}:  E P̂ = ${f4(E)},  P = ${f4(P)}  (${db(errDb)})`,
      detail: Math.abs(errDb) > 3 ? 'The mean is far from the truth here: no amount of averaging over realizations removes bias.' : 'The mean is within 3 dB of the truth at this frequency.'},
    {title: 'Variance does not shrink', formula: 'Var P̂(f) = (E P̂(f))² + |Q(f)|² ≈ (E P̂(f))² for 0 < f < 1/2  (= 2(E P̂)² at f = 0, 1/2)',
      detail: 'Exact for a Gaussian process; Q(f) is small once f is a few main-lobe widths from 0 and ½. Neither a longer record nor a better taper reduces the relative spread: each value behaves like E P̂(f) times a χ²₂/2 variable. For a continuous spectrum E P̂(f) → P(f), so Var P̂(f) → P²(f), not 0. Where leakage inflates E P̂, a taper that removes it lowers the variance too, but only along with the mean. Reducing the relative variance needs averaging (the topic that follows on the slides).'},
  ];
}

/** Practice: white noise with variance σ² and a short taper of small integers (not rescaled). */
export function practiceProblem(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a uint32.');
  const u = seededUniform(seed), pick = arr => arr[Math.floor(u() * arr.length)];
  const h = pick([[1, 2, 2, 1], [1, 3, 3, 1], [1, 2, 3, 2, 1], [1, 1, 2, 1, 1], [2, 3, 3, 2]]);
  const sigma2 = pick([1, 2, 4]);
  const N = h.length, sum = h.reduce((a, v) => a + v, 0), sum2 = h.reduce((a, v) => a + v * v, 0);
  return {h, sigma2, N, answers: {sum2, mean: sigma2 * sum2 / N, scale: Math.sqrt(N / sum2), enbw: N * sum2 / (sum * sum)}};
}

export function checkNumeric(expected, given, tol = 0.005) {
  const s = typeof given === 'string' ? given.trim() : '';
  if (!s) return false;
  let g = Number(s);
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (frac) g = Number(frac[2]) === 0 ? NaN : Number(frac[1]) / Number(frac[2]);
  return Number.isFinite(g) && Math.abs(g - expected) <= tol * Math.max(1, Math.abs(expected));
}

// ---- Practice interface ----
// The lesson page and the review page render, solve and grade the practice problem through these functions.
// grade(answers, raw) takes raw input/select values in PRACTICE_FIELDS order; answerKey(P) gives values that grade as correct.

/** Answer controls of the practice form, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'ans-sum2', label: 'Σh²'},
  {id: 'ans-mean', label: 'E P̂(f) with h as given'},
  {id: 'ans-scale', label: 'Scale c making Σ(ch)² = N'},
  {id: 'ans-enbw', label: 'ENBW = N·Σh²/(Σh)²'},
];

const fixedP = (v, d = 4) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);

/** The problem statement shown on the page. */
export function problemText(P) {
  return `White noise with variance σ² = ${P.sigma2} is tapered with h = [${P.h.join(', ')}] (N = ${P.N}, not rescaled) and P̂(f) = (1/N)|Σ h[n]x[n]e^(−j2πfn)|².`;
}

/** Worked solution, one string per displayed step. */
export function solutionText(P) {
  const A = P.answers, sum = P.h.reduce((a, v) => a + v, 0);
  return [
    `Σh² = ${P.h.map(v => `${v}²`).join(' + ')} = ${A.sum2}.`,
    `E P̂(f) = σ²·Σh²/N = ${P.sigma2}·${A.sum2}/${P.N} = ${fixedP(A.mean)} at every f (the level is off by the factor Σh²/N = ${fixedP(A.sum2 / P.N)}).`,
    `c = √(N/Σh²) = √(${P.N}/${A.sum2}) ≈ ${fixedP(A.scale)}.`,
    `ENBW = N·Σh²/(Σh)² = ${P.N}·${A.sum2}/${sum}² ≈ ${fixedP(A.enbw)} bins; scaling h by c does not change it.`,
  ];
}

export function grade(A, raw) { return [A.sum2, A.mean, A.scale, A.enbw].map((v, i) => checkNumeric(v, raw[i])); }

export function answerKey(P) { const A = P.answers; return [A.sum2, A.mean, A.scale, A.enbw].map(String); }
