/** Two-channel filter banks: distortion and alias terms, alias cancellation, QMF, linear phase,
 *  polyphase perfect reconstruction and a first-order all-pass. Original models for ENEE 630
 *  Lectures 7–9. Pure functions, no DOM.
 *
 *  Polynomials in z⁻¹ are arrays: p[k] is the coefficient of z^(−k).
 */
import { parseTaps, conv, downsample, upsample, maxAbsDiff, createUniform, randomInput } from './polyphase-engine.js';

export { parseTaps, maxAbsDiff, randomInput, createUniform };

// ---------------------------------------------------------------- polynomial helpers

export function add(a, b) { const n = Math.max(a.length, b.length); return Array.from({ length: n }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0)); }
export const scale = (a, c) => a.map(v => v * c);
export const sub = (a, b) => add(a, scale(b, -1));
/** P(−z): flip the sign of every odd-power coefficient. */
export const modulate = a => a.map((v, n) => (n % 2 ? -v : v));
/** Remove trailing coefficients with |v| ≤ tol (keeps at least one). */
export function trimEnd(a, tol = 0) { let n = a.length; while (n > 1 && Math.abs(a[n - 1]) <= tol) n--; return a.slice(0, n); }
/** Largest |coefficient|. */
export const maxAbs = a => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** If p is c·z^(−m) up to tol (relative to max |p|), return { c, m }; else null. */
export function monomial(p, tol = 1e-10) {
  const big = maxAbs(p); if (big === 0) return null;
  const idx = p.map((v, i) => [v, i]).filter(([v]) => Math.abs(v) > tol * Math.max(1, big));
  return idx.length === 1 ? { c: idx[0][0], m: idx[0][1] } : null;
}

/** H(e^{jω}) as [re, im]. */
export function freq(h, w) {
  let re = 0, im = 0;
  for (let n = 0; n < h.length; n++) { re += h[n] * Math.cos(w * n); im -= h[n] * Math.sin(w * n); }
  return [re, im];
}
export const mag = (h, w) => Math.hypot(...freq(h, w));
/** Group delay −dφ/dω = Re{ Σ n h[n] e^{−jωn} / H(e^{jω}) }; null where |H| is tiny. */
export function groupDelay(h, w) {
  const [hr, hi] = freq(h, w), d = hr * hr + hi * hi;
  if (d < 1e-18 * Math.max(1, maxAbs(h)) ** 2) return null;
  let nr = 0, ni = 0;
  for (let n = 0; n < h.length; n++) { nr += n * h[n] * Math.cos(w * n); ni -= n * h[n] * Math.sin(w * n); }
  return (nr * hr + ni * hi) / d;
}
/** Sampled response on [0, top]: magnitude, unwrapped phase and group delay. */
export function response(h, points = 256, top = Math.PI) {
  const w = Array.from({ length: points }, (_, i) => (top * i) / (points - 1));
  const m = w.map(x => mag(h, x)), ph = [], gd = w.map(x => groupDelay(h, x));
  let prev = 0;
  w.forEach((x, i) => { const [re, im] = freq(h, x); let p = Math.atan2(im, re); if (i) { while (p - prev > Math.PI) p -= 2 * Math.PI; while (p - prev < -Math.PI) p += 2 * Math.PI; } ph.push(p); prev = p; });
  return { w, mag: m, phase: ph, gd };
}

// ---------------------------------------------------------------- the two-channel bank

/** X̂(z) = T(z)X(z) + A(z)X(−z), with T = ½(F0H0 + F1H1) and A = ½(F0H0(−z) + F1H1(−z)). */
export function distortionAlias({ H0, H1, F0, F1 }) {
  const T = scale(add(conv(F0, H0), conv(F1, H1)), 0.5);
  const A = scale(add(conv(F0, modulate(H0)), conv(F1, modulate(H1))), 0.5);
  return { T, A };
}
/** The alias-cancelling synthesis pair F0 = H1(−z), F1 = −H0(−z). */
export const aliasCancelling = (H0, H1) => ({ F0: modulate(H1), F1: scale(modulate(H0), -1) });
/** QMF: H1(z) = H0(−z). */
export const qmfPartner = H0 => modulate(H0);
/** W(z) = H0(z)H1(−z), and T(z) = ½[W(z) − W(−z)]: the odd-power part of W. */
export function wAndT(H0, H1) {
  const W = conv(H0, modulate(H1)), T = scale(sub(W, modulate(W)), 0.5);
  return { W, T };
}
/** Build a bank from analysis filters and a synthesis choice ('cancel' or 'naive', where naive means F_k = H_k). */
export function makeBank(H0, H1, synthesis = 'cancel') {
  const F = synthesis === 'cancel' ? aliasCancelling(H0, H1) : { F0: H0.slice(), F1: H1.slice() };
  return { H0, H1, ...F };
}

// ---------------------------------------------------------------- the five requirements

/** Subband test: H0 passes [0, 0.35π] and stops [0.65π, π] by at least 12 dB; H1 the mirror. */
export const SUBBAND = { pass: 0.35, stop: 0.65, attenDb: 12 };
function bandRatio(h, lowPass) {
  const pts = 64, ref = [], stop = [];
  for (let i = 0; i <= pts; i++) {
    const a = (Math.PI * i) / pts, m = mag(h, a), inPass = lowPass ? a <= SUBBAND.pass * Math.PI : a >= (1 - SUBBAND.pass) * Math.PI;
    const inStop = lowPass ? a >= SUBBAND.stop * Math.PI : a <= (1 - SUBBAND.stop) * Math.PI;
    if (inPass) ref.push(m); if (inStop) stop.push(m);
  }
  const p = Math.min(...ref), s = Math.max(...stop);
  return p === 0 ? Infinity : s / p;
}
/** Is t linear phase: symmetric or antisymmetric after trimming zero ends? */
export function isLinearPhase(t, tol = 1e-10) {
  const big = maxAbs(t); if (big === 0) return false;
  let a = 0, b = t.length - 1; while (Math.abs(t[a]) <= tol * big) a++; while (Math.abs(t[b]) <= tol * big) b--;
  const core = t.slice(a, b + 1), sym = core.every((v, i) => Math.abs(v - core[core.length - 1 - i]) <= tol * big), anti = core.every((v, i) => Math.abs(v + core[core.length - 1 - i]) <= tol * big);
  return sym || anti;
}
/** Amplitude ripple of |T| over [0, π] in dB (max/min); Infinity if |T| reaches 0. */
export function rippleDb(T, points = 513) {
  const r = response(T, points).mag, lo = Math.min(...r), hi = Math.max(...r);
  return lo <= 1e-12 * Math.max(1, hi) ? Infinity : 20 * Math.log10(hi / lo);
}
export function requirements(bank) {
  const { T, A } = distortionAlias(bank), tol = 1e-10 * Math.max(1, maxAbs(T));
  const aliasFree = maxAbs(A) <= tol, ripple = rippleDb(T);
  const lpRatio = bandRatio(bank.H0, true), hpRatio = bandRatio(bank.H1, false), limit = 10 ** (-SUBBAND.attenDb / 20);
  const qmf = maxAbsDiff(bank.H1, qmfPartner(bank.H0)) <= 1e-12 * Math.max(1, maxAbs(bank.H0));
  const mono = aliasFree ? monomial(T) : null;
  return {
    aliasFree, amplitude: ripple <= 1e-6, phase: isLinearPhase(T), subband: lpRatio <= limit && hpRatio <= limit, efficient: qmf,
    pr: Boolean(mono), prForm: mono, rippleDb: ripple, lpAttenDb: -20 * Math.log10(lpRatio), hpAttenDb: -20 * Math.log10(hpRatio), T, A,
  };
}

// ---------------------------------------------------------------- time-domain banks

/** Direct form: filter, ↓2, ↑2, filter, sum. */
export function bankDirect(bank, x) {
  const branch = (h, f) => conv(f, upsample(downsample(conv(h, x), 2), 2));
  return add(branch(bank.H0, bank.F0), branch(bank.H1, bank.F1));
}
/** Type I analysis components: E_k0[n] = h_k[2n], E_k1[n] = h_k[2n + 1]. */
export const analysisPolyphase = (H0, H1) => [H0, H1].map(h => [h.filter((_, i) => i % 2 === 0), h.length > 1 ? h.filter((_, i) => i % 2 === 1) : [0]]);
/** Synthesis components with F_k(z) = z⁻¹R_0k(z²) + R_1k(z²): R_1k[n] = f_k[2n], R_0k[n] = f_k[2n + 1]. Returns R[j][k]. */
export function synthesisPolyphase(F0, F1) {
  const odd = f => (f.length > 1 ? f.filter((_, i) => i % 2 === 1) : [0]), even = f => f.filter((_, i) => i % 2 === 0);
  return [[odd(F0), odd(F1)], [even(F0), even(F1)]];
}
/** Polyphase form: every filter runs at the low rate. */
export function bankPolyphase(bank, x) {
  const E = analysisPolyphase(bank.H0, bank.H1), R = synthesisPolyphase(bank.F0, bank.F1);
  const x0 = x.filter((_, i) => i % 2 === 0), x1 = [0, ...x.filter((_, i) => i % 2 === 1)];
  const v = E.map(([e0, e1]) => add(conv(e0, x0), conv(e1, x1)));
  const w = R.map(row => add(conv(row[0], v[0]), conv(row[1], v[1])));
  const n = Math.max(2 * w[1].length, 2 * w[0].length + 1), y = new Array(n).fill(0);
  w[1].forEach((val, m) => { y[2 * m] += val; }); w[0].forEach((val, m) => { y[2 * m + 1] += val; });
  return y;
}

// ---------------------------------------------------------------- 2×2 polynomial matrices

const pmMul = (P, Q) => [0, 1].map(i => [0, 1].map(j => add(conv(P[i][0], Q[0][j]), conv(P[i][1], Q[1][j]))));
export const matMul = pmMul;
export const det = M => sub(conv(M[0][0], M[1][1]), conv(M[0][1], M[1][0]));
export const adj = M => [[M[1][1].slice(), scale(M[0][1], -1)], [scale(M[1][0], -1), M[0][0].slice()]];
/** Elementary factors. Shears have determinant 1, the delay z⁻¹, the butterfly −2. */
export function factorMatrix(f) {
  const c = f.c ?? [0];
  switch (f.type) {
    case 'lower': return [[[1], [0]], [c.slice(), [1]]];
    case 'upper': return [[[1], c.slice()], [[0], [1]]];
    case 'delay': return [[[1], [0]], [[0], [0, 1]]];
    case 'butterfly': return [[[1], [1]], [[1], [-1]]];
    default: throw new RangeError(`Unknown factor ${f.type}.`);
  }
}
export const FACTOR_LIMIT = 8;
/** E(z) = F_1 F_2 ⋯ F_n, the listed factors multiplied left to right. */
export function buildE(factors) {
  if (!Array.isArray(factors) || factors.length === 0) throw new RangeError('Add at least one factor.');
  if (factors.length > FACTOR_LIMIT) throw new RangeError(`At most ${FACTOR_LIMIT} factors.`);
  return factors.map(factorMatrix).reduce((P, Q) => pmMul(P, Q));
}
/** Analysis filters from E: h_k[2n] = E_k0[n], h_k[2n + 1] = E_k1[n]. */
export function filtersFromE(E) {
  return E.map(([e0, e1]) => { const n = Math.max(e0.length, e1.length), h = new Array(2 * n).fill(0); e0.forEach((v, i) => { h[2 * i] = v; }); e1.forEach((v, i) => { h[2 * i + 1] = v; }); return trimEnd(h); });
}
/** Synthesis filters from R with F_k(z) = z⁻¹R_0k(z²) + R_1k(z²). */
export function filtersFromR(R) {
  return [0, 1].map(k => { const r0 = R[0][k], r1 = R[1][k], n = Math.max(r0.length, r1.length), f = new Array(2 * n).fill(0); r1.forEach((v, i) => { f[2 * i] = v; }); r0.forEach((v, i) => { f[2 * i + 1] = v; }); return trimEnd(f); });
}
/** The full polyphase-PR analysis for a list of factors. */
export function polyphasePR(factors) {
  const E = buildE(factors), d = trimEnd(det(E), 1e-14), mono = monomial(d);
  if (!mono) return { E, det: d, fir: false };
  const R = adj(E), P = pmMul(R, E), [H0, H1] = filtersFromE(E), [F0, F1] = filtersFromR(R);
  return { E, det: d, fir: true, R, P, c: mono.c, m: mono.m, bank: { H0, H1, F0, F1 }, delay: 2 * mono.m + 1 };
}
/** Roots of Σ d[k] z^(−k) in the z-plane (Durand–Kerner), after removing pure-delay factors. */
export function detRoots(d) {
  let a = 0, b = d.length - 1; const big = maxAbs(d);
  while (a < b && Math.abs(d[a]) <= 1e-14 * big) a++; while (b > a && Math.abs(d[b]) <= 1e-14 * big) b--;
  const c = d.slice(a, b + 1).map(v => v / d[a]), K = c.length - 1; if (K < 1) return [];
  let z = Array.from({ length: K }, (_, i) => [0.4 * Math.cos(2.1 * i + 0.3) + 0.9 * Math.cos(i), 0.9 * Math.sin(2.1 * i + 0.3)]);
  const mul = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]], div = (p, q) => { const s = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / s, (p[1] * q[0] - p[0] * q[1]) / s]; };
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    z = z.map((zi, i) => {
      let p = [1, 0]; for (let k = 1; k <= K; k++) p = [p[0] * zi[0] - p[1] * zi[1] + c[k], p[0] * zi[1] + p[1] * zi[0]];
      let q = [1, 0]; z.forEach((zj, j) => { if (j !== i) q = mul(q, [zi[0] - zj[0], zi[1] - zj[1]]); });
      const step = div(p, q); moved = Math.max(moved, Math.hypot(...step)); return [zi[0] - step[0], zi[1] - step[1]];
    });
    if (moved < 1e-14) break;
  }
  return z;
}
/** A random FIR E(z) (entries of length 2), for contrast: its determinant is generally not a monomial. */
export function randomE(seed) {
  const r = createUniform(seed), e = () => [Math.round((2 * r() - 1) * 10) / 10 || 0.3, Math.round((2 * r() - 1) * 10) / 10 || -0.2];
  return [[e(), e()], [e(), e()]];
}

// ---------------------------------------------------------------- linear phase and designs

/** An original lowpass: Hann-windowed ideal response with cutoff ωc (default π/2), normalised to H(1) = 1. */
export function windowedLowpass(length, cutoff = Math.PI / 2) {
  if (!Number.isInteger(length) || length < 2 || length > 40) throw new RangeError('Length must be 2..40.');
  const c = (length - 1) / 2;
  const h = Array.from({ length }, (_, n) => { const t = n - c, ideal = t === 0 ? cutoff / Math.PI : Math.sin(cutoff * t) / (Math.PI * t), win = 0.5 - 0.5 * Math.cos((2 * Math.PI * (n + 1)) / (length + 1)); return ideal * win; });
  const s = h.reduce((a, b) => a + b, 0); return h.map(v => v / s);
}
/** The same design with the cutoff tuned by bisection so that |H0(e^{jπ/2})|² = ½,
 *  which makes |H0|² + |H1|² = 1 at the crossover of the QMF pair. */
export function crossoverLowpass(length) {
  let lo = 0.4 * Math.PI, hi = 0.75 * Math.PI;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (mag(windowedLowpass(length, mid), Math.PI / 2) ** 2 < 0.5) lo = mid; else hi = mid; }
  return windowedLowpass(length, (lo + hi) / 2);
}
/** |T(e^{jπ/2})| for the QMF bank built on H0 with alias-cancelling synthesis. */
export function tAtHalfPi(H0) { const { T } = distortionAlias(makeBank(H0, qmfPartner(H0))); return mag(T, Math.PI / 2); }

export const PRESETS = {
  haar: { label: 'Haar pair: 1, 1', H0: [1, 1] },
  short: { label: 'Short symmetric, N = 2: 0.3, 0.8, 0.3', H0: [0.3, 0.8, 0.3] },
  wl8: { label: 'Windowed lowpass, 8 taps (N = 7)', H0: crossoverLowpass(8) },
  wl9: { label: 'Windowed lowpass, 9 taps (N = 8)', H0: windowedLowpass(9) },
  wl12: { label: 'Windowed lowpass, 12 taps (N = 11)', H0: crossoverLowpass(12) },
};
export const CUSTOM_H1 = [0.4, -0.9, 0.5, 0.15];

// ---------------------------------------------------------------- polyphase presets (original factor sequences)

export const FACTOR_PRESETS = {
  butterfly: { label: 'Butterfly only', factors: [{ type: 'butterfly' }] },
  lifted: { label: 'Butterfly, delay, two shears', factors: [{ type: 'butterfly' }, { type: 'delay' }, { type: 'lower', c: [0.35, -0.6] }, { type: 'upper', c: [-0.25] }] },
  longer: { label: 'Five factors', factors: [{ type: 'upper', c: [0.7] }, { type: 'delay' }, { type: 'lower', c: [-0.45, 0.2] }, { type: 'butterfly' }, { type: 'delay' }] },
};

// ---------------------------------------------------------------- first-order all-pass (beyond the lecture)

/** A(z) = (a + z⁻¹)/(1 + a z⁻¹): |A| = 1, group delay (1 − a²)/(1 + 2a cos ω + a²). */
export function allpass(a, w) {
  if (!(Math.abs(a) < 1)) throw new RangeError('Need |a| < 1.');
  const num = [a + Math.cos(w), -Math.sin(w)], den = [1 + a * Math.cos(w), -a * Math.sin(w)];
  const m = Math.hypot(...num) / Math.hypot(...den), phase = Math.atan2(num[1], num[0]) - Math.atan2(den[1], den[0]);
  return { mag: m, phase, gd: (1 - a * a) / (1 + 2 * a * Math.cos(w) + a * a) };
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** A QMF practice problem: integer H0 of length 3 or 4 with taps of both signs (so the T coefficients
 *  involve cancellation), the H1 tap, a T coefficient, and |T(e^{jπ/2})|. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), len = pick(r, [3, 4]);
  let H0;
  do H0 = Array.from({ length: len }, () => pick(r, [-3, -2, -1, 1, 2, 3])); while (H0.every(v => v > 0) || H0.every(v => v < 0));
  const H1 = qmfPartner(H0), { T } = distortionAlias(makeBank(H0, H1)), k = pick(r, [...Array(len).keys()]);
  const odd = T.map((v, i) => [v, i]).filter(([, i]) => i % 2 === 1), [tv, ti] = odd[Math.floor(r() * odd.length)];
  return { H0, k, ti, answers: { h1: H1[k], t: tv, half: mag(T, Math.PI / 2) } };
}

// ---------------------------------------------------------------- practice: prompt, solution and grading (plain text, no DOM)
const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const num = v => (Number.isInteger(v) ? minus(String(v)) : minus(String(+v.toFixed(4))));
/** A polynomial in z⁻¹ as text, coefficients rounded to d decimals, e.g. [0.35, −0.6] → "0.35 − 0.6z⁻¹". */
export function polyText(p, d = 3) {
  const sup = n => String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  const terms = p.map((v, k) => [+v.toFixed(d), k]).filter(([v]) => v !== 0);
  if (!terms.length) return '0';
  return terms.map(([v, k], i) => {
    const a = Math.abs(v), coef = k && a === 1 ? '' : String(a), z = k === 0 ? '' : k === 1 ? 'z⁻¹' : `z⁻${sup(k)}`;
    return `${i === 0 ? (v < 0 ? '−' : '') : v < 0 ? ' − ' : ' + '}${coef}${z}`;
  }).join('');
}
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(p) {
  return `a QMF bank with alias-cancelling synthesis has H₀ taps [${p.H0.map(num).join(', ')}]. Give h₁[${p.k}], the coefficient of z^−${p.ti} in T(z), and |T(e^{jπ/2})|.`;
}
export function solutionText(p) {
  const sq = []; for (let n = 0; n < 2 * p.H0.length - 1; n++) { let s = 0; for (let i = 0; i <= n; i++) s += (p.H0[i] ?? 0) * (p.H0[n - i] ?? 0); sq.push(s); }
  return [`H₁(z) = H₀(−z) flips the sign of every odd-indexed tap, so h₁[${p.k}] = ${p.k % 2 ? '−' : ''}h₀[${p.k}] = ${num(p.answers.h1)}.`,
    `With F₀ = H₀ and F₁ = −H₁, T(z) = ½[H₀²(z) − H₀²(−z)] keeps the odd powers of H₀²(z) = ${polyText(sq)}. The coefficient of z^−${p.ti} is ${num(p.answers.t)}.`,
    `|T(e^{jπ/2})| = |Σ t[k] (−j)^k| over the odd k, which here is ${fmt(p.answers.half, 4)}.`];
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  { id: 'ans-h1', label: 'h₁ tap' },
  { id: 'ans-t', label: 'Coefficient of T' },
  { id: 'ans-half', label: '|T(e^{jπ/2})|' },
];
/** One boolean per field: a nonempty number within 1e-9 (h₁ tap, T coefficient) or 0.005 (|T(e^{jπ/2})|). */
export function grade(answers, raw) {
  return [[answers.h1, 1e-9], [answers.t, 1e-9], [answers.half, 0.005]].map(([want, tol], i) => {
    const s = String(raw[i] ?? '').trim(), v = Number(s.replace('−', '-'));
    return s !== '' && Math.abs(v - want) <= tol;
  });
}
/** Raw answers that grade as fully correct. */
export function answerKey(p) { return [p.answers.h1, p.answers.t, p.answers.half].map(String); }
