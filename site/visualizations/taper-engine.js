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

export const LIMITS = Object.freeze({lengths: [64, 128, 256, 512], maxTrials: 400});
export const TAPERS = Object.freeze(['rectangular', 'bartlett', 'hann', 'hamming', 'parzen']);
export const TAPER_LABELS = Object.freeze({rectangular: 'rectangular', bartlett: 'Bartlett', hann: 'Hann', hamming: 'Hamming', parzen: 'Parzen'});
export const PROCESSES = Object.freeze({
  white: Object.freeze({label: 'White noise', a: Object.freeze([]), sigma2: 1}),
  ar2: Object.freeze({label: 'AR(2)', a: Object.freeze([0.75, -0.5]), sigma2: 1}),
  ar4: Object.freeze({label: 'AR(4)', a: Object.freeze([2.7607, -3.8106, 2.6535, -0.9238]), sigma2: 1}),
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
  const h = new Float64Array(N), L = N - 1;
  for (let n = 0; n < N; n++) {
    const u = Math.abs(2 * n / L - 1); // 0 at the centre, 1 at the ends
    switch (name) {
      case 'rectangular': h[n] = 1; break;
      case 'bartlett': h[n] = 1 - u; break;
      case 'hann': h[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / L); break;
      case 'hamming': h[n] = 0.54 - 0.46 * Math.cos(2 * Math.PI * n / L); break;
      case 'parzen': h[n] = u <= 0.5 ? 1 - 6 * u * u + 6 * u ** 3 : 2 * (1 - u) ** 3; break;
      default: throw new RangeError(`Unknown taper "${name}".`);
    }
  }
  return h;
}

/** Taper scaled so that Σ h² = N. */
export function taper(name, N) {
  const h = rawTaper(name, N);
  const s = Math.sqrt(N / h.reduce((a, v) => a + v * v, 0));
  return h.map(v => v * s);
}

/** True power spectral density σ² / |1 - Σ a_k e^{-j2πfk}|². */
export function truePsd(processName, f) {
  const {a, sigma2} = getProcess(processName);
  let re = 1, im = 0;
  a.forEach((ak, i) => { const w = 2 * Math.PI * f * (i + 1); re -= ak * Math.cos(w); im += ak * Math.sin(w); });
  return sigma2 / (re * re + im * im);
}

function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Exact autocorrelation r(0..maxLag) from the Yule–Walker equations, then the AR recursion. */
export function trueAcf(processName, maxLag) {
  const {a, sigma2} = getProcess(processName), p = a.length;
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new RangeError('maxLag must be a non-negative integer.');
  const r = new Float64Array(maxLag + 1);
  if (p === 0) { r[0] = sigma2; return r; }
  // r(k) - Σ_i a_i r(|k-i|) = σ² δ_k for k = 0..p; unknowns r(0..p).
  const A = Array.from({length: p + 1}, () => new Array(p + 1).fill(0)), b = new Array(p + 1).fill(0);
  for (let k = 0; k <= p; k++) {
    A[k][k] += 1;
    for (let i = 1; i <= p; i++) A[k][Math.abs(k - i)] -= a[i - 1];
  }
  b[0] = sigma2;
  const head = solve(A, b);
  for (let k = 0; k <= Math.min(p, maxLag); k++) r[k] = head[k];
  for (let k = p + 1; k <= maxLag; k++) { let s = 0; for (let i = 1; i <= p; i++) s += a[i - 1] * r[k - i]; r[k] = s; }
  return r;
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

/** In-place radix-2 FFT. */
function fft(re, im) {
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

/** Average of Var/E² over interior frequencies (≈ 1 for any taper for a Gaussian process; the case
 *  wording on slide 22 appears reversed relative to this, see the discrepancy register). */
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
