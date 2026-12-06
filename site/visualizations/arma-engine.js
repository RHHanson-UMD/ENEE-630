/** Shaping white noise with poles and zeros: PSDs, white noise through an LTI system, MA and AR design, Yule–Walker
 *  from the exact ACF, and ARMA(1,1) as MA(∞) or AR(∞). Original models for ENEE 630 Lectures 11–13. Pure functions, no DOM.
 *
 *  Conventions: x[n] = −Σ_{k≥1} a[k]x[n−k] + Σ_k b[k]v[n−k], with a[0] = b[0] = 1 and v white with variance σ²,
 *  so H(z) = B(z)/A(z) and P_x(ω) = σ²|B(e^{jω})|²/|A(e^{jω})|². r[k] = E[x[n]x[n−k]] (real processes here).
 */
import { createUniform } from './polyphase-engine.js';

const cmul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
export const polar = (r, th) => [r * Math.cos(th), r * Math.sin(th)];

// ---------------------------------------------------------------- polynomials in z⁻¹

/** Real coefficients [1, c1, c2, …] of Π(1 − ρ_k z⁻¹) over the given roots, each listed with its conjugate when complex. */
export function polyFromRoots(roots) {
  let c = [[1, 0]];
  for (const z of roots) { const next = Array.from({ length: c.length + 1 }, () => [0, 0]); c.forEach((v, i) => { next[i][0] += v[0]; next[i][1] += v[1]; const m = cmul(v, z); next[i + 1][0] -= m[0]; next[i + 1][1] -= m[1]; }); c = next; }
  return c.map(v => (Math.abs(v[0]) < 1e-15 ? 0 : v[0]));
}
/** Conjugate pairs {r, theta} (theta in radians) plus real roots → the root list. */
export function rootsFromPairs(pairs = [], reals = []) {
  return [...pairs.flatMap(({ r, theta }) => (Math.abs(Math.sin(theta)) < 1e-12 ? [polar(r, theta)] : [polar(r, theta), polar(r, -theta)])), ...reals.map(x => [x, 0])];
}
/** C(e^{jω}) = Σ c[k] e^{−jωk}. */
export function freq(c, w) { let re = 0, im = 0; c.forEach((v, k) => { re += v * Math.cos(w * k); im -= v * Math.sin(w * k); }); return [re, im]; }
export const mag2 = (c, w) => { const [a, b] = freq(c, w); return a * a + b * b; };
export const psd = (b, a, s2, w) => (s2 * mag2(b, w)) / mag2(a, w);

/** Impulse response of B/A, length L. */
export function impulse(b, a, L) {
  const h = new Array(L).fill(0);
  for (let n = 0; n < L; n++) { let s = n < b.length ? b[n] : 0; for (let k = 1; k < a.length && k <= n; k++) s -= a[k] * h[n - k]; h[n] = s; }
  return h;
}
/** Power series of num/den to K + 1 terms (den[0] = 1). */
export const seriesDivide = (num, den, K) => impulse(num, den, K + 1);

// ---------------------------------------------------------------- ACF three ways

/** r[k] = σ² Σ_n h[n]h[n+k]: the time-domain route r = h * h̃ * r_v with r_v = σ²δ. */
export function acfFromImpulse(b, a, s2, K, L = 6000) {
  const h = impulse(b, a, L + K);
  return Array.from({ length: K + 1 }, (_, k) => { let s = 0; for (let n = 0; n < L; n++) s += h[n] * h[n + k]; return s2 * s; });
}
/** r[k] = (1/2π) ∫ P(ω) e^{jωk} dω, by the trapezoid rule on a uniform grid (spectrally accurate for smooth periodic P). */
export function acfFromPsd(b, a, s2, K, M = 8192) {
  const P = Array.from({ length: M }, (_, i) => psd(b, a, s2, (2 * Math.PI * i) / M));
  return Array.from({ length: K + 1 }, (_, k) => P.reduce((s, p, i) => s + p * Math.cos((2 * Math.PI * i * k) / M), 0) / M);
}
export function normals(seed) {
  const u = createUniform(seed >>> 0); let spare = null;
  return () => { if (spare != null) { const s = spare; spare = null; return s; } const x = Math.max(u(), 1e-12), y = u(), r = Math.sqrt(-2 * Math.log(x)); spare = r * Math.sin(2 * Math.PI * y); return r * Math.cos(2 * Math.PI * y); };
}
/** A seeded realization of length N, after a burn-in long enough for the start-up to be negligible. */
export function simulate(b, a, s2, N, seed, burn = 2000) {
  const g = normals(seed), sd = Math.sqrt(s2), v = new Array(N + burn), x = new Array(N + burn).fill(0);
  for (let n = 0; n < N + burn; n++) { v[n] = sd * g(); let s = 0; for (let k = 0; k < b.length && k <= n; k++) s += b[k] * v[n - k]; for (let k = 1; k < a.length && k <= n; k++) s -= a[k] * x[n - k]; x[n] = s; }
  return x.slice(burn);
}
export function sampleAcf(x, K) { const N = x.length; return Array.from({ length: K + 1 }, (_, k) => { let s = 0; for (let n = k; n < N; n++) s += x[n] * x[n - k]; return s / N; }); }
export const stable = a => rootsOfMonic(a).every(z => Math.hypot(...z) < 1 - 1e-9);

/** Roots of 1 + c1 z⁻¹ + … (as roots in z of z^p + c1 z^{p−1} + …) by Durand–Kerner. */
export function rootsOfMonic(c) {
  const p = c.length - 1; if (p === 0) return [];
  let z = Array.from({ length: p }, (_, i) => polar(0.9, (2 * Math.PI * i) / p + 0.4));
  const evalP = w => { let s = [1, 0]; for (let k = 1; k <= p; k++) { s = cmul(s, w); s[0] += c[k]; } return s; };
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    z = z.map((zi, i) => { let d = [1, 0]; z.forEach((zj, j) => { if (j !== i) d = cmul(d, [zi[0] - zj[0], zi[1] - zj[1]]); }); const f = evalP(zi), q = d[0] ** 2 + d[1] ** 2, step = [(f[0] * d[0] + f[1] * d[1]) / q, (f[1] * d[0] - f[0] * d[1]) / q]; moved = Math.max(moved, Math.hypot(...step)); return [zi[0] - step[0], zi[1] - step[1]]; });
    if (moved < 1e-15) break;
  }
  return z;
}
/** The mirror of a root ρ in P_x(z): 1/ρ*. */
export const mirror = ([re, im]) => { const q = re * re + im * im; return [re / q, im / q]; };

// ---------------------------------------------------------------- design cards

/** Notch: zeros at ρe^{±jω_t}; B(z) = 1 − 2ρ cos ω_t z⁻¹ + ρ² z⁻². */
export const notch = (wt, rho) => [1, -2 * rho * Math.cos(wt), rho * rho];
/** Boost: poles at ρe^{±jω_b}; A(z) = 1 − 2ρ cos ω_b z⁻¹ + ρ² z⁻². */
export const boost = (wb, rho) => { if (!(rho < 1)) throw new RangeError('Poles must lie inside the unit circle.'); return [1, -2 * rho * Math.cos(wb), rho * rho]; };

// ---------------------------------------------------------------- Yule–Walker

/** Original AR presets, by pole locations. */
export const AR_PRESETS = {
  ar2: { label: 'AR(2): poles 0.85e^{±j0.4π}', roots: rootsFromPairs([{ r: 0.85, theta: 0.4 * Math.PI }]), s2: 1.3 },
  ar3: { label: 'AR(3): poles −0.6 and 0.8e^{±j0.15π}', roots: rootsFromPairs([{ r: 0.8, theta: 0.15 * Math.PI }], [-0.6]), s2: 0.7 },
  ar4: { label: 'AR(4): poles 0.9e^{±j0.7π} and 0.55e^{±j0.25π}', roots: rootsFromPairs([{ r: 0.9, theta: 0.7 * Math.PI }, { r: 0.55, theta: 0.25 * Math.PI }]), s2: 2 },
};
export const arPreset = key => { const P = AR_PRESETS[key]; if (!P) throw new RangeError(`Unknown preset ${key}.`); return { key, label: P.label, a: polyFromRoots(P.roots), s2: P.s2, roots: P.roots }; };
/** Solve R a = −[r1..rp] (R Toeplitz from r0..r_{p−1}) by Gaussian elimination; σ² = r[0] + Σ a[k]r[k]. */
export function yuleWalker(r, p) {
  const M = Array.from({ length: p }, (_, i) => [...Array.from({ length: p }, (_, j) => r[Math.abs(i - j)]), -r[i + 1]]);
  for (let c = 0; c < p; c++) {
    let piv = c; for (let i = c + 1; i < p; i++) if (Math.abs(M[i][c]) > Math.abs(M[piv][c])) piv = i;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let i = 0; i < p; i++) if (i !== c) { const f = M[i][c] / M[c][c]; for (let j = c; j <= p; j++) M[i][j] -= f * M[c][j]; }
  }
  const coef = M.map((row, i) => row[p] / row[i]), a = [1, ...coef];
  return { a, s2: r[0] + coef.reduce((s, v, i) => s + v * r[i + 1], 0) };
}

// ---------------------------------------------------------------- ARMA(1,1) as MA(∞) and AR(∞)

/** x[n] = p·x[n−1] + v[n] + q·v[n−1], i.e. A = [1, −p], B = [1, q]. Original preset p = 0.7, q = 0.4. */
export const ARMA11 = { p: 0.7, q: 0.4, s2: 1 };
export const arma11 = ({ p, q, s2 } = ARMA11) => { if (!(Math.abs(p) < 1 && Math.abs(q) < 1)) throw new RangeError('Need |p| < 1 and |q| < 1.'); return { a: [1, -p], b: [1, q], s2, p, q }; };
/** MA(∞): c[0] = 1, c[k] = (p + q)p^{k−1} for k ≥ 1. */
export const maInfClosed = ({ p, q }, k) => (k === 0 ? 1 : (p + q) * p ** (k - 1));
/** AR(∞): the coefficients of A(z)/B(z); the AR(N) model keeps the first N + 1. */
export const arInf = (m, K) => seriesDivide(m.a, m.b, K);
/** Largest PSD error of the AR(N) truncation, in dB, over a grid. */
export function arTruncationError(m, N, grid = 512) {
  const g = arInf(m, N); let worst = 0;
  for (let i = 0; i <= grid; i++) { const w = (Math.PI * i) / grid, exact = psd(m.b, m.a, m.s2, w), approx = m.s2 / mag2(g, w); worst = Math.max(worst, Math.abs(10 * Math.log10(approx / exact))); }
  return worst;
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** A pole pair ρe^{±jθ} and a zero pair on the circle at e^{±jφ}: give a[1], a[2] and b[1]. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), rho = pick(r, [0.6, 0.75, 0.8, 0.9, 0.95]), thetaDeg = pick(r, [30, 60, 100, 135, 160]), phiDeg = pick(r, [20, 50, 80, 110, 170]);
  const th = (thetaDeg * Math.PI) / 180, ph = (phiDeg * Math.PI) / 180;
  return { rho, thetaDeg, phiDeg, answers: { a1: -2 * rho * Math.cos(th), a2: rho * rho, b1: -2 * Math.cos(ph) } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `A model has poles at ${P.rho}e^{±j${P.thetaDeg}°} and zeros on the unit circle at e^{±j${P.phiDeg}°}.`;
export function solutionText(P) {
  return [`A(z) = (1 − ρe^{jθ}z⁻¹)(1 − ρe^{−jθ}z⁻¹) = 1 − 2ρ cos θ z⁻¹ + ρ² z⁻², so a[1] = −2(${P.rho})cos ${P.thetaDeg}° = ${fmt(P.answers.a1, 4)} and a[2] = ${P.rho}² = ${fmt(P.answers.a2, 4)}.`,
    `B(z) = 1 − 2 cos φ z⁻¹ + z⁻², so b[1] = −2 cos ${P.phiDeg}° = ${fmt(P.answers.b1, 4)}.`,
    `Check: P_x is 0 at ω = ${P.phiDeg}° = ${fmt(P.phiDeg / 180, 3)}π, and it peaks near ω = ${P.thetaDeg}° when ρ is close to 1.`];
}
export function grade(answers, raw) {
  return ['a1', 'a2', 'b1'].map((k, i) => { const s = String(raw[i]).trim().replace(/−/g, '-'), v = Number(s); return s !== '' && Number.isFinite(v) && Math.abs(v - answers[k]) <= 1e-3; });
}
export const PRACTICE_FIELDS = [
  { id: 'ans-a1', label: 'a[1]' },
  { id: 'ans-a2', label: 'a[2]' },
  { id: 'ans-b1', label: 'b[1]' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.a1), String(P.answers.a2), String(P.answers.b1)]; }
