/** Taming periodogram variance: the raw and tapered periodograms, Welch averaging and multitaper (DPSS) estimates,
 *  with their exact expected values and seeded Monte Carlo variances. Original models for ENEE 630.
 *  Pure functions, no DOM.
 *
 *  Conventions (as spectral-core.js): x[n] = Σ_k a_k x[n−k] + w[n], f in cycles/sample, X(f) = Σ_n x[n]e^{−j2πfn}.
 *  The page writes the minus-sign form x[n] = −Σ_k a_k x[n−k] + w[n], A(z) = 1 + Σ_k a_k z^{−k}; its coefficients are
 *  the negatives of the internal ones, and the page shows only poles, so nothing displayed depends on the sign.
 *  A taper h of length L is scaled so that Σ h[n]² = L, and its periodogram is |Σ h[n]x[n]e^{−j2πfn}|²/L.
 *  A DPSS taper v has Σ v[n]² = 1, and its eigenspectrum is |Σ v[n]x[n]e^{−j2πfn}|².
 */
import { arPsd, arAcf, fftInPlace, taperValue } from './spectral-core.js';
import { createUniform } from './polyphase-engine.js';

export const N = 512, NFFT = 1024, TRIALS = 200;
export const BAND = [0.05, 0.45];

// ---------------------------------------------------------------- processes

/** AR coefficients (spectral-core sign) from conjugate pole pairs {r, f}: A(z) = Π(1 − 2r cos 2πf z⁻¹ + r² z⁻²). */
export function arFromPoles(pairs) {
  let c = [1];
  for (const { r, f } of pairs) { const q = [1, -2 * r * Math.cos(2 * Math.PI * f), r * r], n = new Array(c.length + 2).fill(0); c.forEach((v, i) => q.forEach((w, j) => { n[i + j] += v * w; })); c = n; }
  return c.slice(1).map(v => -v);
}
export const PROCESSES = {
  mild: { label: 'AR(2): one broad peak (poles 0.8 at f = ±0.2)', pairs: [{ r: 0.8, f: 0.2 }], sigma2: 1 },
  peaky: { label: 'AR(4): two sharp peaks (poles 0.97 at f = ±0.11 and 0.9 at f = ±0.3)', pairs: [{ r: 0.97, f: 0.11 }, { r: 0.9, f: 0.3 }], sigma2: 1 },
};
export function process(key) { const P = PROCESSES[key]; if (!P) throw new RangeError(`Unknown process ${key}.`); const a = arFromPoles(P.pairs); return { key, label: P.label, a, sigma2: P.sigma2, psd: f => arPsd(a, P.sigma2, f) }; }

function normals(seed) {
  const u = createUniform(seed >>> 0); let spare = null;
  return () => { if (spare != null) { const s = spare; spare = null; return s; } const r = Math.sqrt(-2 * Math.log(Math.max(u(), 1e-300))), t = 2 * Math.PI * u(); spare = r * Math.sin(t); return r * Math.cos(t); };
}
/** A seeded record of length n after a 3000-sample burn-in. */
export function record(P, n, seed) {
  const g = normals(seed), sd = Math.sqrt(P.sigma2), p = P.a.length, x = new Float64Array(n + 3000);
  for (let t = 0; t < x.length; t++) { let s = sd * g(); for (let i = 1; i <= p && t - i >= 0; i++) s += P.a[i - 1] * x[t - i]; x[t] = s; }
  return x.slice(3000);
}

// ---------------------------------------------------------------- tapers

export const TAPERS = { rectangular: 'Rectangular', hann: 'Hann', hamming: 'Hamming' };
/** A taper of length L scaled to Σh² = L. */
export function taper(kind, L) {
  if (!TAPERS[kind]) throw new RangeError(`Unknown taper ${kind}.`);
  const h = Array.from({ length: L }, (_, n) => (L === 1 ? 1 : taperValue(kind, n, L))), s = Math.sqrt(L / h.reduce((a, v) => a + v * v, 0));
  return h.map(v => v * s);
}

/** The first K discrete prolate spheroidal sequences of length n and half-bandwidth W = NW/n, from the tridiagonal
 *  matrix that commutes with the sinc kernel: Sturm bisection for its K largest eigenvalues, then inverse iteration. */
export function dpss(n, NW, K) {
  const W = NW / n;
  if (!(Number.isInteger(K) && K >= 1 && K <= Math.floor(2 * NW))) throw new RangeError(`K must be from 1 to ${Math.floor(2 * NW)}.`);
  const d = Array.from({ length: n }, (_, i) => ((n - 1 - 2 * i) / 2) ** 2 * Math.cos(2 * Math.PI * W)), e = Array.from({ length: n }, (_, i) => (i === 0 ? 0 : (i * (n - i)) / 2));
  const count = x => { let c = 0, q = d[0] - x; if (q < 0) c++; for (let i = 1; i < n; i++) { q = d[i] - x - (e[i] * e[i]) / (q === 0 ? 1e-300 : q); if (q < 0) c++; } return c; }; // eigenvalues below x
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { const r = Math.abs(e[i]) + Math.abs(i + 1 < n ? e[i + 1] : 0); lo = Math.min(lo, d[i] - r); hi = Math.max(hi, d[i] + r); }
  const vectors = [];
  for (let k = 0; k < K; k++) {
    const target = n - 1 - k; let a = lo, b = hi; // the (target)-th smallest, i.e. the k-th largest
    for (let it = 0; it < 200 && b - a > 1e-13 * Math.max(1, Math.abs(a)); it++) { const m = (a + b) / 2; if (count(m) <= target) a = m; else b = m; }
    const mu = (a + b) / 2 + 1e-10 * Math.max(1, Math.abs(a));
    let v = Array.from({ length: n }, (_, i) => 1 + 0.01 * Math.sin(i * (k + 1)));
    for (let it = 0; it < 6; it++) {
      // solve (T − μI)y = v by the Thomas algorithm
      const c = new Array(n), y = new Array(n); let den = d[0] - mu; c[0] = e[1] / den; y[0] = v[0] / den;
      for (let i = 1; i < n; i++) { den = d[i] - mu - e[i] * c[i - 1]; if (Math.abs(den) < 1e-300) den = 1e-300; c[i] = i + 1 < n ? e[i + 1] / den : 0; y[i] = (v[i] - e[i] * y[i - 1]) / den; }
      for (let i = n - 2; i >= 0; i--) y[i] -= c[i] * y[i + 1];
      for (const u of vectors) { const dot = y.reduce((s, yi, i) => s + yi * u[i], 0); for (let i = 0; i < n; i++) y[i] -= dot * u[i]; }
      const nrm = Math.sqrt(y.reduce((s, yi) => s + yi * yi, 0)); v = y.map(yi => yi / nrm);
    }
    // sign: even tapers sum positive; odd tapers start positive in their first half-weighted moment
    const sgn = k % 2 === 0 ? Math.sign(v.reduce((s, x) => s + x, 0)) : Math.sign(v.reduce((s, x, i) => s + x * (n - 1 - 2 * i), 0));
    vectors.push(v.map(x => x * (sgn || 1)));
  }
  return { W, vectors, lambdas: vectors.map(v => concentration(v, W)) };
}
/** λ = vᵀAv with A[m][n] = sin(2πW(m − n))/(π(m − n)), A[n][n] = 2W: the fraction of energy in |f| ≤ W. */
export function concentration(v, W) {
  const n = v.length, kern = Array.from({ length: n }, (_, k) => (k === 0 ? 2 * W : Math.sin(2 * Math.PI * W * k) / (Math.PI * k)));
  let s = 0; for (let i = 0; i < n; i++) { let t = 0; for (let j = 0; j < n; j++) t += kern[Math.abs(i - j)] * v[j]; s += v[i] * t; }
  return s;
}

// ---------------------------------------------------------------- estimators on the grid f_k = k/NFFT, k = 0..NFFT/2

const GRID = Array.from({ length: NFFT / 2 + 1 }, (_, k) => k / NFFT);
export const grid = () => GRID;
function powerOf(y, nfft = NFFT) { const re = new Float64Array(nfft), im = new Float64Array(nfft); y.forEach((v, i) => { re[i] = v; }); fftInPlace(re, im); return Array.from({ length: nfft / 2 + 1 }, (_, k) => re[k] * re[k] + im[k] * im[k]); }
/** |Σ h[n]x[n]e^{−j2πfn}|²/scale on the grid. */
const tapered = (x, h, scale, nfft = NFFT) => powerOf(Array.from(h, (hn, i) => hn * x[i]), nfft).map(v => v / scale);
export const periodogram = x => tapered(x, new Array(x.length).fill(1), x.length);
export const taperedPeriodogram = (x, kind) => tapered(x, taper(kind, x.length), x.length);
/** Welch: segments of length L starting every S = round(L(1 − overlap)) samples, each tapered, averaged.
 *  nfft (a power of two ≥ L) sets the grid f_k = k/nfft; the default is the common grid of the other estimators. */
export function welchSegments(n, L, overlap) { const S = Math.max(1, Math.round(L * (1 - overlap))); const starts = []; for (let s = 0; s + L <= n; s += S) starts.push(s); return starts; }
export function welch(x, L, overlap, kind, nfft = NFFT) {
  if (!(Number.isInteger(L) && L >= 2 && L <= x.length)) throw new RangeError('L must be a whole number from 2 to N.');
  const h = taper(kind, L), starts = welchSegments(x.length, L, overlap), acc = new Array(nfft / 2 + 1).fill(0);
  for (const s of starts) tapered(x.subarray(s, s + L), h, L, nfft).forEach((v, k) => { acc[k] += v; });
  return { estimate: acc.map(v => v / starts.length), segments: starts.length };
}
/** Multitaper: the K eigenspectra and their average. */
export function multitaper(x, tapers) {
  const spectra = tapers.map(v => tapered(x, v, 1)), avg = spectra[0].map((_, k) => spectra.reduce((s, S) => s + S[k], 0) / spectra.length);
  return { spectra, estimate: avg };
}

// ---------------------------------------------------------------- expected values

/** E[|Σ h x e^{−j2πfn}|²]/scale = Σ_m r[m]·c_h[m]·e^{−j2πfm}/scale, with c_h[m] = Σ_n h[n]h[n+m] (lag-domain convolution). */
export function expectedTapered(P, h, scale, freqs = GRID) {
  const L = h.length, r = arAcf(P.a, P.sigma2, L - 1), c = Array.from({ length: L }, (_, m) => { let s = 0; for (let i = 0; i + m < L; i++) s += h[i] * h[i + m]; return s; });
  return freqs.map(f => { let s = r[0] * c[0]; for (let m = 1; m < L; m++) s += 2 * r[m] * c[m] * Math.cos(2 * Math.PI * f * m); return s / scale; });
}
/** The same expectation by frequency-domain quadrature, ∫ P(ν)|H(f − ν)|² dν / scale (an independent check). */
export function expectedByQuadrature(P, h, scale, f, M = 1 << 14) {
  let s = 0; for (let i = 0; i < M; i++) { const nu = -0.5 + (i + 0.5) / M; let re = 0, im = 0; h.forEach((hn, n) => { const t = 2 * Math.PI * (f - nu) * n; re += hn * Math.cos(t); im -= hn * Math.sin(t); }); s += P.psd(nu) * (re * re + im * im); }
  return s / M / scale;
}
export const expectedWelch = (P, L, kind, freqs) => expectedTapered(P, taper(kind, L), L, freqs);
export function expectedMultitaper(P, tapers, freqs) { const parts = tapers.map(v => expectedTapered(P, v, 1, freqs)); return parts[0].map((_, k) => parts.reduce((s, q) => s + q[k], 0) / parts.length); }

// ---------------------------------------------------------------- Monte Carlo and summaries

const inBand = k => GRID[k] >= BAND[0] && GRID[k] <= BAND[1];
/** Per-frequency sample mean and variance of an estimator over seeded trials. An estimate with n + 1 values is on the
 *  grid f_k = k/(2n), k = 0..n. Trial t uses the record seeded by (seed·7919 + t·104729) mod 2³². */
export function monteCarlo(P, estimator, trials = TRIALS, seed = 1) {
  let m = null, q = null;
  for (let t = 0; t < trials; t++) { const e = estimator(record(P, N, (seed * 7919 + t * 104729) >>> 0)); if (!m) { m = new Array(e.length).fill(0); q = new Array(e.length).fill(0); } e.forEach((v, k) => { m[k] += v; q[k] += v * v; }); }
  const mean = m.map(v => v / trials), variance = q.map((v, k) => (v - trials * mean[k] ** 2) / (trials - 1));
  return { mean, variance };
}
/** Average of Var/E² over the band: about 1 for a single periodogram, about 1/K for K roughly independent averages. */
export const normalizedVariance = mc => { const n = mc.mean.length - 1; let s = 0, c = 0; mc.mean.forEach((v, k) => { const f = k / (2 * n); if (f >= BAND[0] && f <= BAND[1]) { s += mc.variance[k] / (v * v); c++; } }); return s / c; };
/** Average |10 log₁₀(E[P̂]/P)| over the band, in dB, from the exact expected value. */
export function biasDb(P, expected) { let s = 0, c = 0; expected.forEach((v, k) => { if (inBand(k)) { s += Math.abs(10 * Math.log10(v / P.psd(GRID[k]))); c++; } }); return s / c; }
/** Full width at half maximum of |H(f)|² for a taper, in cycles/sample (the resolution cost). */
export function halfPowerWidth(h) {
  const H = f => { let re = 0, im = 0; h.forEach((v, n) => { re += v * Math.cos(2 * Math.PI * f * n); im -= v * Math.sin(2 * Math.PI * f * n); }); return re * re + im * im; };
  const peak = H(0); let a = 0, b = 2 / h.length; while (H(b) > peak / 2) b *= 1.5;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (H(m) > peak / 2) a = m; else b = m; }
  return a + b;
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** Welch bookkeeping and multitaper bandwidth: segments, the approximate variance factor, and 2W. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), n = pick(r, [256, 512, 1024]), L = pick(r, [32, 64, 128]), ov = pick(r, [0, 0.5]), NW = pick(r, [2, 3, 4]);
  const K = welchSegments(n, L, ov).length;
  return { n, L, ov, NW, answers: { segments: K, tapers: 2 * NW - 1, bandwidth: (2 * NW) / n } };
}

// ---------------------------------------------------------------- sweeps shown on the page

export const SWEEP_L = [512, 256, 128, 64, 32, 16];
/** Welch normalized variance against the number of segments, for each L in SWEEP_L (grid 2L, 200 trials). */
export function welchSweep(P, overlap, kind, trials = TRIALS, seed = 1) {
  return SWEEP_L.map(L => ({ L, segments: welchSegments(N, L, overlap).length, nv: normalizedVariance(monteCarlo(P, x => welch(x, L, overlap, kind, Math.max(64, 2 * L)).estimate, trials, seed)) }));
}
/** Multitaper normalized variance for K = 1..Kmax with the tapers of one dpss() call (200 trials). */
export function multitaperSweep(P, tapers, trials = TRIALS, seed = 1) {
  return tapers.map((_, i) => ({ K: i + 1, nv: normalizedVariance(monteCarlo(P, x => multitaper(x, tapers.slice(0, i + 1)).estimate, trials, seed)) }));
}
/** The four estimators of the comparison panel, on records of length N. */
export const COMPARE = {
  raw: { label: 'Raw periodogram', resolution: () => halfPowerWidth(new Array(N).fill(1)) },
  hann: { label: 'Hann-tapered periodogram', resolution: () => halfPowerWidth(taper('hann', N)) },
  welch: { label: 'Welch: L = 64, 50% overlap, Hann', resolution: () => halfPowerWidth(taper('hann', 64)) },
  mt: { label: 'Multitaper: NW = 4, K = 7', resolution: () => 8 / N },
};
export function compareEstimators(P, mtTapers) {
  return {
    raw: { estimate: x => periodogram(x), expected: () => expectedTapered(P, new Array(N).fill(1), N) },
    hann: { estimate: x => taperedPeriodogram(x, 'hann'), expected: () => expectedTapered(P, taper('hann', N), N) },
    welch: { estimate: x => welch(x, 64, 0.5, 'hann').estimate, expected: () => expectedWelch(P, 64, 'hann') },
    mt: { estimate: x => multitaper(x, mtTapers).estimate, expected: () => expectedMultitaper(P, mtTapers) },
  };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `A record of n = ${P.n} samples is split into Welch segments of length L = ${P.L} with ${Math.round(P.ov * 100)}% overlap (a new segment every ${Math.round(P.L * (1 - P.ov))} samples, as many as fit). How many segments are there? For a multitaper estimate on the same record with NW = ${P.NW}, give the usual number of tapers and the full bandwidth 2W = 2NW/n in cycles/sample.`;
export function solutionText(P) {
  const S = Math.round(P.L * (1 - P.ov));
  return [`Segments start at 0, ${S}, 2·${S}, …, up to the last start ≤ n − L = ${P.n - P.L}: ⌊${P.n - P.L}/${S}⌋ + 1 = ${P.answers.segments}.`,
    `K = 2NW − 1 = ${P.answers.tapers}.`,
    `2W = 2·${P.NW}/${P.n} = ${fmt(P.answers.bandwidth, 6)} cycles/sample.`];
}
export function grade(answers, raw) {
  const num = s => { const t = String(s).trim(); if (t === '') return NaN; const m = t.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/); return m ? +m[1] / +m[2] : Number(t); };
  const v = raw.map(num);
  return [v[0] === answers.segments, v[1] === answers.tapers, Number.isFinite(v[2]) && Math.abs(v[2] - answers.bandwidth) <= 1e-3 * answers.bandwidth];
}
export const PRACTICE_FIELDS = [
  { id: 'ans-seg', label: 'Welch segments' },
  { id: 'ans-k', label: 'Tapers K = 2NW − 1' },
  { id: 'ans-bw', label: 'Full bandwidth 2W' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.segments), String(P.answers.tapers), String(P.answers.bandwidth)]; }
