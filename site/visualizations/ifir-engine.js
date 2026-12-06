/** Cheaper filters: filter length against specifications, interpolated FIR (IFIR) design, and multistage decimation
 *  (ENEE 630 Lectures 6–7). Original specifications. Pure functions, no DOM.
 *
 *  Conventions: ω in rad/sample at the rate where the filter runs; lowpass specs are a passband [0, ω_p] with ripple δ_p,
 *  a stopband [ω_s, π] with ripple δ_s, and a transition width Δω = ω_s − ω_p. Filters are linear-phase FIR designed
 *  with a Kaiser window; "length" N is the number of taps and "multiplies" ignore coefficient symmetry.
 */

// ---------------------------------------------------------------- length estimates

export const atten = d => -20 * Math.log10(d);
/** Kaiser's window formula: order ≈ (A − 7.95)/(2.285 Δω), A = −20 log₁₀ δ with δ = min(δ_p, δ_s). */
export const kaiserLength = (dw, dp, ds) => Math.ceil((atten(Math.min(dp, ds)) - 7.95) / (2.285 * dw)) + 1;
/** Bellanger's estimate for an optimal (equiripple) design: N ≈ (2/3) log₁₀(1/(10 δ_p δ_s)) · 2π/Δω. */
export const bellangerLength = (dw, dp, ds) => Math.ceil((2 / 3) * Math.log10(1 / (10 * dp * ds)) * (2 * Math.PI) / dw);
export function kaiserBeta(A) { return A > 50 ? 0.1102 * (A - 8.7) : A >= 21 ? 0.5842 * (A - 21) ** 0.4 + 0.07886 * (A - 21) : 0; }
/** Modified Bessel function I₀ by its power series. */
export function besselI0(x) { let s = 1, t = 1; for (let k = 1; k < 300; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < 1e-17 * s) break; } return s; }

// ---------------------------------------------------------------- Kaiser-window lowpass design

/** Zero-phase amplitude A(ω) = Σ h[n] cos(ω(n − (N−1)/2)) of a symmetric filter. */
export function amplitude(h, w) { const c = (h.length - 1) / 2; let s = 0; for (let n = 0; n < h.length; n++) s += h[n] * Math.cos(w * (n - c)); return s; }
const grid = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
/** Largest passband and stopband deviation of a zero-phase response function on dense grids. */
export function ripples(Aw, wp, ws, n = 2001) {
  let dp = 0, ds = 0;
  for (const w of grid(0, wp, n)) dp = Math.max(dp, Math.abs(Aw(w) - 1));
  for (const w of grid(ws, Math.PI, n)) ds = Math.max(ds, Math.abs(Aw(w)));
  return { dp, ds };
}
// ---------------------------------------------------------------- FFT sampling of the amplitude

export const K_FFT = 32768;
/** In-place radix-2 complex FFT. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
/** A(ω_k) at ω_k = 2πk/K for k = 0…K−1, from one zero-padded FFT: A = Re(H(e^{jω}) e^{jωc}), c = (N − 1)/2. */
export function sampledAmplitude(h, K = K_FFT) {
  const re = new Float64Array(K), im = new Float64Array(K); h.forEach((v, i) => { re[i] = v; }); fft(re, im);
  const c = (h.length - 1) / 2, A = new Float64Array(K);
  for (let k = 0; k < K; k++) { const w = (2 * Math.PI * k) / K; A[k] = re[k] * Math.cos(w * c) - im[k] * Math.sin(w * c); }
  return A;
}
/** Ripples of a sampled amplitude on [0, ω_p] and [ω_s, π], plus exact values at the band edges. */
function sampledRipples(at, K, wp, ws, edge) {
  let dp = 0, ds = 0; const kp = Math.floor((wp * K) / (2 * Math.PI)), ks = Math.ceil((ws * K) / (2 * Math.PI));
  for (let k = 0; k <= kp; k++) dp = Math.max(dp, Math.abs(at(k) - 1));
  for (let k = ks; k <= K / 2; k++) ds = Math.max(ds, Math.abs(at(k)));
  return { dp: Math.max(dp, Math.abs(edge(wp) - 1)), ds: Math.max(ds, Math.abs(edge(ws))) };
}

function windowed(N, wc, beta) {
  const c = (N - 1) / 2, I = besselI0(beta);
  return Array.from({ length: N }, (_, n) => { const t = n - c, ideal = t === 0 ? wc / Math.PI : Math.sin(wc * t) / (Math.PI * t), r = N > 1 ? (2 * n) / (N - 1) - 1 : 0; return ideal * besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / I; });
}
/** A Kaiser-window lowpass meeting (ω_p, ω_s, δ_p, δ_s) on a dense grid. Starts at Kaiser's formula; if the measured
 *  ripple is too large, raises the design attenuation by 0.25 dB and tries again. */
export function designLowpass(wp, ws, dp, ds) {
  if (!(0 <= wp && wp < ws && ws <= Math.PI)) throw new RangeError('Need 0 ≤ ω_p < ω_s ≤ π.');
  const target = Math.min(dp, ds), wc = (wp + ws) / 2;
  for (let extra = 0; extra < 40; extra += 0.25) {
    const A = atten(target) + extra, N = Math.ceil((A - 7.95) / (2.285 * (ws - wp))) + 1, h = windowed(N, wc, kaiserBeta(A)), S = sampledAmplitude(h), R = sampledRipples(k => S[k], K_FFT, wp, ws, w => amplitude(h, w));
    if (R.dp <= dp && R.ds <= ds) return { h, N, A, beta: kaiserBeta(A), samples: S, ...R };
  }
  throw new RangeError('No Kaiser design met the specification.');
}

// ---------------------------------------------------------------- IFIR

export const IFIR_SPECS = {
  narrow: { label: 'Narrow lowpass: ω_p = 0.05π, ω_s = 0.065π, δ_p = 0.008, δ_s = 0.0005 (66 dB)', wp: 0.05 * Math.PI, ws: 0.065 * Math.PI, dp: 0.008, ds: 0.0005 },
  wider: { label: 'Wider lowpass: ω_p = 0.12π, ω_s = 0.15π, δ_p = 0.02, δ_s = 0.003 (50.5 dB)', wp: 0.12 * Math.PI, ws: 0.15 * Math.PI, dp: 0.02, ds: 0.003 },
  deep: { label: 'Deep stopband: ω_p = 0.04π, ω_s = 0.055π, δ_p = 0.005, δ_s = 0.0001 (80 dB)', wp: 0.04 * Math.PI, ws: 0.055 * Math.PI, dp: 0.005, ds: 0.0001 },
};
/** The largest stretch with M·ω_s < π, so G(z) has a valid stopband. */
export const maxStretch = S => Math.ceil(Math.PI / S.ws) - 1;
/** H(z) = G(z^M) I(z). G: (Mω_p, Mω_s); I: passband [0, ω_p], stopband from 2π/M − ω_s (the first image of G's passband
 *  starts there). Each takes part of δ_p and all of δ_s; the split is tightened until the cascade meets the spec. */
export function ifir(S, M) {
  if (!(Number.isInteger(M) && M >= 1 && M <= maxStretch(S))) throw new RangeError(`M must be an integer from 1 to ${maxStretch(S)}.`);
  const direct = designLowpass(S.wp, S.ws, S.dp, S.ds);
  if (M === 1) return { M, direct, G: direct, I: null, total: direct.N, cascade: { dp: direct.dp, ds: direct.ds }, iStop: null };
  const iStop = (2 * Math.PI) / M - S.ws;
  for (let f = 0.5; f > 0.05; f *= 0.92) {
    const G = designLowpass(M * S.wp, M * S.ws, f * S.dp, S.ds * (1 - f)), I = designLowpass(S.wp, iStop, f * S.dp, S.ds * (1 - f));
    const cascade = sampledRipples(k => G.samples[(M * k) % K_FFT] * I.samples[k], K_FFT, S.wp, S.ws, w => amplitude(G.h, M * w) * amplitude(I.h, w));
    if (cascade.dp <= S.dp && cascade.ds <= S.ds) return { M, direct, G, I, total: G.N + I.N, cascade, iStop };
  }
  throw new RangeError('No ripple split met the cascade specification.');
}
/** Total multiplies per output sample for every stretch, and the cheapest. */
export function ifirSweep(S) { const rows = []; for (let M = 1; M <= maxStretch(S); M++) { const r = ifir(S, M); rows.push({ M, NG: r.G.N, NI: r.I ? r.I.N : 0, total: r.total }); } return { rows, best: rows.reduce((a, b) => (b.total < a.total ? b : a)) }; }

// ---------------------------------------------------------------- multistage decimation

export const M_CHOICES = [8, 10, 16, 20, 25, 32, 40];
/** Ordered factorizations of M into 1–3 factors ≥ 2. */
export function factorizations(M) {
  const out = [[M]];
  for (let a = 2; a < M; a++) if (M % a === 0) { out.push([a, M / a]); for (let b = 2; b < M / a; b++) if ((M / a) % b === 0) out.push([a, b, M / a / b]); }
  return out;
}
/** Stage i runs at input rate F_{i−1} = 1/(M₁⋯M_{i−1}) (input rate 1) and keeps the band [0, f_p]; it must stop
 *  [F_i − f_s, F_{i−1}/2], whose content would alias into [0, f_s] after all decimations (f_s = 1/(2M): no aliasing into the
 *  output band). Normalized to stage i's rate: Δω_i = 2π(F_i − f_s − f_p)/F_{i−1}. The passband ripple is split evenly. */
export function stagePlan(factors, fp, dp, ds) {
  const M = factors.reduce((a, b) => a * b, 1), fs = 1 / (2 * M);
  if (!(fp > 0 && fp < fs)) throw new RangeError('The passband edge must lie in (0, 1/(2M)).');
  let Fin = 1; const stages = factors.map(m => {
    const Fout = Fin / m, stopEdge = Fout - fs, dw = (2 * Math.PI * (stopEdge - fp)) / Fin, N = kaiserLength(dw, dp / factors.length, ds);
    const st = { m, Fin, Fout, wp: (2 * Math.PI * fp) / Fin, ws: (2 * Math.PI * stopEdge) / Fin, dw, N, rate: N * Fout }; Fin = Fout; return st;
  });
  return { factors, stages, rate: stages.reduce((a, s) => a + s.rate, 0), length: stages.reduce((a, s) => a + s.N, 0) };
}
/** Every factorization, sorted by multiplies per input sample; single stage reported separately. */
export function optimize(M, fp, dp, ds) {
  const plans = factorizations(M).map(f => stagePlan(f, fp, dp, ds)).sort((a, b) => a.rate - b.rate || a.factors.length - b.factors.length);
  return { plans, best: plans[0], single: plans.find(p => p.factors.length === 1) };
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
function lcg(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
/** Kaiser lengths for a direct design, for G with stretch M, and for I. Band edges in units of π. */
export function practiceProblem(seed) {
  const r = lcg(seed * 2654435761), wp = pick(r, [0.04, 0.06, 0.08]), gap = pick(r, [0.01, 0.02]), ws = +(wp + gap).toFixed(2), M = pick(r, [2, 4, 5]), A = pick(r, [40, 50, 70]);
  const d = 10 ** (-A / 20), L = dw => kaiserLength(dw * Math.PI, d, d);
  return { wp, ws, M, A, answers: { direct: L(ws - wp), G: L(M * (ws - wp)), I: L(2 / M - ws - wp) } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `A lowpass needs ω_p = ${P.wp}π, ω_s = ${P.ws}π and ${P.A} dB in both bands. With Kaiser’s formula N = ⌈(A − 7.95)/(2.285 Δω)⌉ + 1, find N for a direct design, and for G and I of an IFIR design with M = ${P.M}.`;
export function solutionText(P) {
  const d = +(P.ws - P.wp).toFixed(2), g = +(P.M * d).toFixed(2), i = +(2 / P.M - P.ws - P.wp).toFixed(4);
  return [`Direct: Δω = ${d}π, so N = ⌈${fmt(P.A - 7.95, 2)}/(2.285·${d}π)⌉ + 1 = ${P.answers.direct}.`,
    `G is designed for the stretched edges ${P.M}ω_p and ${P.M}ω_s, so Δω = ${g}π and N_G = ${P.answers.G}.`,
    `I passes [0, ω_p] and stops from 2π/M − ω_s = ${fmt(2 / P.M - P.ws, 2)}π, so Δω = ${i}π and N_I = ${P.answers.I}. Together ${P.answers.G + P.answers.I} multiplies against ${P.answers.direct}.`];
}
export function grade(answers, raw) { return ['direct', 'G', 'I'].map((k, i) => { const s = String(raw[i]).trim(); return /^\d+$/.test(s) && +s === answers[k]; }); }
export const PRACTICE_FIELDS = [
  { id: 'ans-direct', label: 'Direct N' },
  { id: 'ans-G', label: 'N_G' },
  { id: 'ans-I', label: 'N_I' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.direct), String(P.answers.G), String(P.answers.I)]; }
