/** The short-time Fourier transform and the spectrogram of an original synthetic signal: a linear chirp, a short tone
 *  burst and a step change in noise level (ENEE 630 Lecture 21). Pure functions, no DOM.
 *
 *  Conventions: f in cycles/sample; frame m starts at s_m = mH − (L − H) so that every sample is covered by L/H frames,
 *  with x[n] = 0 outside 0 ≤ n < N. X_m[k] = Σ_{i=0}^{L−1} w[i]x[s_m + i]e^{−j2πki/K} (K ≥ L, zero-padded).
 *  The window w is a symmetric taper of length L (spectral-core.js) scaled so that Σ w[i]² = H: then the overlap sum
 *  c[n] = Σ_m w[n − s_m]² averages 1, and the frame energies E_m = (1/K)Σ_k |X_m[k]|² sum to Σ_n c[n]x[n]².
 *  The spectrogram shown is |X_m[k]|²/Σw², in dB.
 */
import { fftInPlace, taperValue } from './spectral-core.js';
import { createUniform } from './polyphase-engine.js';

export const N = 2048, K = 512;
export const SIGNAL = Object.freeze({ f0: 0.05, f1: 0.4, burst: { f: 0.15, start: 1400, length: 32, amp: 1.5 }, noise: { before: 0.05, after: 0.3, step: 1024 } });
export const WINDOWS = { rectangular: 'Rectangular', hann: 'Hann', hamming: 'Hamming' };
export const instFreq = n => SIGNAL.f0 + (SIGNAL.f1 - SIGNAL.f0) * n / N;
export const sweepRate = (SIGNAL.f1 - SIGNAL.f0) / N; // cycles/sample per sample
export const burstCenter = SIGNAL.burst.start + (SIGNAL.burst.length - 1) / 2;

function normals(seed) {
  const u = createUniform(seed >>> 0); let spare = null;
  return () => { if (spare != null) { const s = spare; spare = null; return s; } const r = Math.sqrt(-2 * Math.log(Math.max(u(), 1e-300))), t = 2 * Math.PI * u(); spare = r * Math.sin(t); return r * Math.cos(t); };
}
/** The signal's three parts, separately, and their sum. */
export function signal(seed, parts = { chirp: true, burst: true, noise: true }) {
  const g = normals(seed), { f0, f1, burst: B, noise: Z } = SIGNAL, x = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    let v = 0;
    if (parts.chirp) v += Math.cos(2 * Math.PI * (f0 * n + (f1 - f0) * n * n / (2 * N)));
    if (parts.burst && n >= B.start && n < B.start + B.length) v += B.amp * Math.cos(2 * Math.PI * B.f * (n - B.start));
    const z = g(); if (parts.noise) v += (n < Z.step ? Z.before : Z.after) * z;
    x[n] = v;
  }
  return x;
}

/** The window of length L, scaled to Σw² = H. */
export function windowOf(kind, L, H) {
  if (!WINDOWS[kind]) throw new RangeError(`Unknown window ${kind}.`);
  if (!(Number.isInteger(L) && L >= 2 && (L & (L - 1)) === 0 && Number.isInteger(H) && H >= 1 && L % H === 0)) throw new RangeError('L must be a power of two and H must divide L.');
  const w = Array.from({ length: L }, (_, i) => taperValue(kind, i, L)), s = Math.sqrt(H / w.reduce((a, v) => a + v * v, 0));
  return w.map(v => v * s);
}
export const frameStarts = (L, H) => { const out = []; for (let s = H - L; s <= N - H; s += H) out.push(s); return out; };
/** Overlap sum c[n] = Σ_m w[n − s_m]² for 0 ≤ n < N. */
export function overlapSum(kind, L, H) {
  const w = windowOf(kind, L, H), c = new Float64Array(N);
  for (const s of frameStarts(L, H)) for (let i = 0; i < L; i++) { const n = s + i; if (n >= 0 && n < N) c[n] += w[i] * w[i]; }
  return c;
}

/** STFT power: frames × (K/2 + 1) values |X_m[k]|², plus frame energies and centres. kk is the FFT length (≥ L). */
export function stft(x, kind, L, H, kk = Math.max(K, L)) {
  const w = windowOf(kind, L, H), starts = frameStarts(L, H), power = [], energy = [];
  for (const s of starts) {
    const re = new Float64Array(kk), im = new Float64Array(kk);
    for (let i = 0; i < L; i++) { const n = s + i; if (n >= 0 && n < x.length) re[i] = w[i] * x[n]; }
    fftInPlace(re, im);
    let e = 0; for (let k = 0; k < kk; k++) e += re[k] * re[k] + im[k] * im[k];
    energy.push(e / kk);
    power.push(Array.from({ length: kk / 2 + 1 }, (_, k) => re[k] * re[k] + im[k] * im[k]));
  }
  return { starts, centers: starts.map(s => s + (L - 1) / 2), power, energy, kk, w };
}
/** The spectrogram in power units |X_m[k]|²/Σw² on the grid f_k = k/K. */
export function spectrogram(x, kind, L, H) {
  const S = stft(x, kind, L, H, Math.max(K, L)), norm = S.w.reduce((a, v) => a + v * v, 0);
  return { ...S, freqs: Array.from({ length: S.kk / 2 + 1 }, (_, k) => k / S.kk), P: S.power.map(row => row.map(v => v / norm)) };
}

// ---------------------------------------------------------------- resolution

/** Half-power duration of w², in samples (from the continuous taper formula), and half-power main-lobe width of |W(f)|². */
export function resolution(kind, L) {
  const w2 = t => taperValue(kind, t, L) ** 2;
  let dt;
  if (kind === 'rectangular') dt = L;
  else { let a = 0, b = (L - 1) / 2; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (w2(m) < 0.5) a = m; else b = m; } dt = (L - 1) - 2 * (a + b) / 2; }
  const h = Array.from({ length: L }, (_, i) => taperValue(kind, i, L));
  const W2 = f => { let re = 0, im = 0; h.forEach((v, n) => { re += v * Math.cos(2 * Math.PI * f * n); im -= v * Math.sin(2 * Math.PI * f * n); }); return re * re + im * im; };
  const peak = W2(0); let a = 0, b = 2 / L; while (W2(b) > peak / 2) b *= 1.5;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (W2(m) > peak / 2) a = m; else b = m; }
  const df = a + b;
  return { dt, df, product: dt * df, sweep: sweepRate * L };
}

// ---------------------------------------------------------------- measurements

const overlapsBurst = (s, L) => s < SIGNAL.burst.start + SIGNAL.burst.length && s + L > SIGNAL.burst.start;
/** Chirp ridge: for frames fully inside the record and clear of the burst, argmax over 0.02 ≤ f ≤ 0.48 against the true
 *  instantaneous frequency at the frame centre. */
export function ridge(spec, L) {
  const out = [];
  spec.starts.forEach((s, m) => {
    if (s < 0 || s + L > N || overlapsBurst(s, L)) return;
    let best = -1, arg = 0; spec.freqs.forEach((f, k) => { if (f >= 0.02 && f <= 0.48 && spec.P[m][k] > best) { best = spec.P[m][k]; arg = f; } });
    out.push({ t: spec.centers[m], f: arg, truth: instFreq(spec.centers[m]) });
  });
  const errs = out.map(r => Math.abs(r.f - r.truth));
  return { points: out, mean: errs.reduce((a, v) => a + v, 0) / errs.length, max: Math.max(...errs) };
}
/** Burst in time: power at the bin nearest f_b across frames; the peak frame (searched among centres within 400 samples
 *  of the burst, where the chirp is at least 0.07 cycles/sample away from f_b) and the half-maximum duration. */
export const BURST_SEARCH = 400;
export function burstTrack(spec) {
  const k = Math.round(SIGNAL.burst.f * (spec.freqs.length - 1) * 2), track = spec.P.map(row => row[k]);
  const near = m => Math.abs(spec.centers[m] - burstCenter) <= BURST_SEARCH;
  let m0 = -1; track.forEach((v, m) => { if (near(m) && (m0 < 0 || v > track[m0])) m0 = m; });
  const half = track[m0] / 2, t = spec.centers, cross = (i, j) => t[i] + (t[j] - t[i]) * (half - track[i]) / (track[j] - track[i]);
  let lo = m0; while (lo > 0 && track[lo - 1] >= half) lo--;
  let hi = m0; while (hi < track.length - 1 && track[hi + 1] >= half) hi++;
  const left = lo > 0 ? cross(lo - 1, lo) : t[lo], right = hi < track.length - 1 ? cross(hi + 1, hi) : t[hi];
  return { track, peak: t[m0], error: Math.abs(t[m0] - burstCenter), spread: right - left };
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** Frame count, hop in time and the chirp's sweep inside one window. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), n = pick(r, [1000, 1500, 3000]), L = pick(r, [64, 100, 200]), H = pick(r, [L / 4, L / 2, L]), fs = pick(r, [8000, 16000]);
  const a = pick(r, [0.1, 0.2]), b = pick(r, [0.3, 0.45]);
  return { n, L, H, fs, a, b, answers: { frames: Math.floor((n - L) / H) + 1, ms: (1000 * H) / fs, sweep: ((b - a) * L) / n } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `A recording sampled at ${P.fs} Hz has n = ${P.n} samples. Frames of L = ${P.L} samples start every H = ${P.H} samples, and only frames that fit entirely in the record are used. (a) How many frames are there? (b) How many milliseconds apart are consecutive frames? (c) A linear chirp sweeps from ${P.a} to ${P.b} cycles/sample over the n samples; by how much does its frequency change inside one frame, in cycles/sample?`;
export function solutionText(P) {
  return [`(a) Frame starts are 0, ${P.H}, 2·${P.H}, …, up to n − L = ${P.n - P.L}: ⌊${P.n - P.L}/${P.H}⌋ + 1 = ${P.answers.frames}.`,
    `(b) H/fs = ${P.H}/${P.fs} s = ${fmt(P.answers.ms, 4)} ms.`,
    `(c) The rate is (${P.b} − ${P.a})/${P.n} per sample, so over L = ${P.L} samples the change is ${fmt(P.answers.sweep, 5)}.`];
}
export function grade(answers, raw) {
  const v = raw.map(s => { const t = String(s).trim(); return t === '' ? NaN : Number(t); });
  return [v[0] === answers.frames, Math.abs(v[1] - answers.ms) <= 1e-3 * Math.max(1, answers.ms), Math.abs(v[2] - answers.sweep) <= 1e-3 * answers.sweep + 1e-6];
}
export const PRACTICE_FIELDS = [
  { id: 'ans-frames', label: 'Frames' },
  { id: 'ans-ms', label: 'Frame spacing, ms' },
  { id: 'ans-sweep', label: 'Sweep inside one frame' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.frames), String(P.answers.ms), String(P.answers.sweep)]; }
