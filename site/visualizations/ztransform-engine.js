/** Poles, zeros and the region of convergence: rational z-transforms, their inverse for every ROC, stability, the DTFT,
 *  Parseval and convolution (ENEE 630 Lectures 1–2). Original pole-zero sets. Pure functions, no DOM.
 *
 *  Conventions: H(z) = B(z⁻¹)/A(z⁻¹) with B(w) = Π_k (1 − z_k w) and A(w) = Π_i (1 − p_i w), w = z⁻¹, gain 1.
 *  A pole or zero is given by radius r and angle θ in degrees: θ = 0 or 180 is one real root; 0 < θ < 180 is the conjugate
 *  pair r e^{±jθ}, so every h[n] is real. ω is in rad/sample and the DTFT is H(e^{jω}).
 */

// ---------------------------------------------------------------- complex numbers

const C = (re, im = 0) => ({ re, im });
const add = (a, b) => C(a.re + b.re, a.im + b.im), sub = (a, b) => C(a.re - b.re, a.im - b.im);
const mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a, b) => { const d = b.re * b.re + b.im * b.im; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const abs = a => Math.hypot(a.re, a.im);
const polar = (r, t) => C(r * Math.cos(t), r * Math.sin(t));
const cpow = (a, n) => { const r = abs(a), t = Math.atan2(a.im, a.re); return polar(r ** n, t * n); };
export const cx = { C, add, sub, mul, div, abs, polar, cpow };

// ---------------------------------------------------------------- systems

export const PRESETS = {
  straddle: { label: 'Real poles at 0.55 and −1.3, zero at −0.35', poles: [{ r: 0.55, t: 0 }, { r: 1.3, t: 180 }], zeros: [{ r: 0.35, t: 180 }] },
  bandpass: { label: 'Pole pair 0.85∠±60°, zeros at +1 and −1', poles: [{ r: 0.85, t: 60 }], zeros: [{ r: 1, t: 0 }, { r: 1, t: 180 }] },
  outside: { label: 'Poles at 0.4 and 1.15, zero pair 0.7∠±120°', poles: [{ r: 0.4, t: 0 }, { r: 1.15, t: 0 }], zeros: [{ r: 0.7, t: 120 }] },
  fir: { label: 'FIR: zero pair 0.6∠±72° and a zero at 1.6 (poles only at z = 0)', poles: [], zeros: [{ r: 0.6, t: 72 }, { r: 1.6, t: 0 }] },
};
const isPair = e => e.t > 0 && e.t < 180;
/** The complex roots of a list of elements (pairs expanded). */
export function roots(elems) { const out = []; for (const e of elems) { const t = (e.t * Math.PI) / 180; if (isPair(e)) out.push(polar(e.r, t), polar(e.r, -t)); else out.push(C(e.t === 180 ? -e.r : e.r)); } return out; }
/** Real coefficients [1, c₁, …, c_M] of Π(1 − ρ w) in powers of w = z⁻¹. */
export function poly(rs) {
  let c = [C(1)];
  for (const r of rs) { const n = c.map(() => C(0)).concat([C(0)]); c.forEach((v, i) => { n[i] = add(n[i], v); n[i + 1] = sub(n[i + 1], mul(v, r)); }); c = n; }
  return c.map(v => v.re);
}
export function system(def) {
  const p = roots(def.poles), z = roots(def.zeros);
  for (let i = 0; i < p.length; i++) { if (abs(p[i]) < 1e-9) throw new RangeError('Poles must be away from z = 0; z = 0 poles come from the numerator degree.'); for (let j = 0; j < i; j++) if (abs(sub(p[i], p[j])) < 1e-6) throw new RangeError('Poles must be distinct.'); }
  return { def, p, z, a: poly(p), b: poly(z), originPoles: Math.max(0, z.length - p.length), originZeros: Math.max(0, p.length - z.length) };
}
/** H at a complex point z (w = 1/z). */
export function H(S, zz) { const w = div(C(1), zz); const ev = c => c.reduceRight((acc, v) => add(mul(acc, w), C(v)), C(0)); return div(ev(S.b), ev(S.a)); }

// ---------------------------------------------------------------- the ROC

/** The ROC choices: open rings between consecutive distinct pole radii (from 0 to ∞). */
export function rings(S) {
  const r = [...new Set(S.p.map(v => +abs(v).toFixed(12)))].sort((x, y) => x - y), edges = [0, ...r, Infinity];
  return edges.slice(0, -1).map((lo, i) => ({ lo, hi: edges[i + 1], index: i }));
}
export function describe(S, ring) {
  const R = rings(S), last = ring.index === R.length - 1, first = ring.index === 0;
  const kind = S.p.length === 0 ? 'finite' : last ? 'right-sided' : first ? 'left-sided' : 'two-sided';
  return { kind, causal: last, stable: ring.lo < 1 && 1 < ring.hi, fir: S.p.length === 0 };
}
/** A radius inside the ring, used for contour sampling and z-domain checks. */
/** Near the edge for the outer rings, so ρⁿ stays moderate (no cancellation) while aliasing ~ (ρ/|p|)^{±M} vanishes. */
export const ringRadius = ring => (ring.hi === Infinity ? (ring.lo === 0 ? 1 : 1.1 * ring.lo) : ring.lo === 0 ? 0.9 * ring.hi : Math.sqrt(ring.lo * ring.hi));

// ---------------------------------------------------------------- inverse transforms

/** Partial fractions: B/A = Σ_k q_k w^k + Σ_i A_i/(1 − p_i w). Returns q (real) and the residues A_i. */
export function partialFractions(S) {
  const N = S.a.length - 1, M = S.b.length - 1; let q = [], rem = S.b.slice();
  if (M >= N) { // polynomial division in w, from the highest power down
    q = new Array(M - N + 1).fill(0); rem = S.b.slice();
    for (let k = M - N; k >= 0; k--) { const c = rem[k + N] / S.a[N]; q[k] = c; for (let j = 0; j <= N; j++) rem[k + j] -= c * S.a[j]; }
    rem = rem.slice(0, N);
  }
  const res = S.p.map((pi, i) => { const w = div(C(1), pi); const num = rem.reduceRight((acc, v) => add(mul(acc, w), C(v)), C(0)); let den = C(1); S.p.forEach((pj, j) => { if (j !== i) den = mul(den, sub(C(1), div(pj, pi))); }); return div(num, den); });
  return { q, res };
}
/** h[n] for n = n0..n1 by partial fractions for the chosen ring. */
export function inverse(S, ring, n0, n1) {
  const { q, res } = partialFractions(S), out = [];
  for (let n = n0; n <= n1; n++) {
    let v = C(n >= 0 && n < q.length ? q[n] : 0);
    S.p.forEach((pi, i) => { const inside = abs(pi) <= ring.lo + 1e-12; if (inside && n >= 0) v = add(v, mul(res[i], cpow(pi, n))); if (!inside && n < 0) v = sub(v, mul(res[i], cpow(pi, n))); });
    out.push(v.re);
  }
  return out;
}
/** h[n] by sampling the inverse contour integral on |z| = ρ inside the ring (M-point rule; aliasing error ~ ratio^M). */
export function contour(S, ring, n0, n1, M = 4096) {
  // For n < 0 sample near the outer edge, for n ≥ 0 near the inner edge: ρⁿ then stays moderate, so the sum does not cancel.
  const mid = ringRadius(ring), rhoNeg = Number.isFinite(ring.hi) ? Math.max(mid, 0.95 * ring.hi) : mid, rhoPos = ring.lo > 0 ? Math.min(mid, 1.05 * ring.lo) : mid;
  const sample = rho => Array.from({ length: M }, (_, k) => H(S, polar(rho, (2 * Math.PI * k) / M))), vNeg = sample(rhoNeg), vPos = rhoPos === rhoNeg ? vNeg : sample(rhoPos);
  const out = [];
  for (let n = n0; n <= n1; n++) { const rho = n < 0 ? rhoNeg : rhoPos, vals = n < 0 ? vNeg : vPos; let s = C(0); vals.forEach((v, k) => { s = add(s, mul(v, polar(rho ** n, (2 * Math.PI * k * n) / M))); }); out.push(s.re / M); }
  return out;
}
/** Long division: forward recursion for the causal ROC, backward for the innermost (anticausal) ring. */
export function longDivision(S, ring, n0, n1) {
  const R = rings(S), N = S.a.length - 1, M = S.b.length - 1, b = n => (n >= 0 && n <= M ? S.b[n] : 0), h = new Map(), get = n => h.get(n) ?? 0;
  if (ring.index === R.length - 1) { for (let n = 0; n <= n1; n++) { let s = b(n); for (let k = 1; k <= N; k++) s -= S.a[k] * get(n - k); h.set(n, s); } }
  else if (ring.index === 0) { for (let m = M; m >= n0 - N; m--) { let s = b(m); for (let k = 0; k < N; k++) s -= S.a[k] * get(m - k); h.set(m - N, s / S.a[N]); } }
  else throw new RangeError('Long division gives one-sided sequences only.');
  return Array.from({ length: n1 - n0 + 1 }, (_, i) => get(n0 + i));
}

// ---------------------------------------------------------------- stability, DTFT, Parseval, convolution

export const SPAN = 400;
/** Partial sums Σ_{|n|≤N} |h[n]| for N = 0..nmax. */
export function partialSums(h, n0, nmax) { const out = []; let s = 0; for (let N = 0; N <= nmax; N++) { s += Math.abs(h[N - n0] ?? 0); if (N) s += Math.abs(h[-N - n0] ?? 0); out.push(s); } return out; }
export const dtft = (S, w) => H(S, polar(1, w));
/** Σ|h[n]|² over |n| ≤ SPAN and (1/2π)∫|H(e^{jω})|²dω by the M-point rule (exact for FIR once M exceeds the length). */
export function parseval(S, ring, M = 8192) {
  const h = inverse(S, ring, -SPAN, SPAN), time = h.reduce((a, v) => a + v * v, 0);
  let freq = 0; for (let k = 0; k < M; k++) { const v = dtft(S, (2 * Math.PI * k) / M); freq += v.re * v.re + v.im * v.im; }
  return { time, freq: freq / M };
}
/** Linear convolution of two finite sequences given with their first indices. */
export function convolve(h, h0, x, x0) { const y = new Array(h.length + x.length - 1).fill(0); h.forEach((hv, i) => x.forEach((xv, j) => { y[i + j] += hv * xv; })); return { y, y0: h0 + x0 }; }
/** Σ_n s[n] z^{−n} for a finite sequence starting at index s0. */
export function series(s, s0, zz) { let acc = C(0); s.forEach((v, i) => { acc = add(acc, mul(C(v), cpow(zz, -(s0 + i)))); }); return acc; }
export const INPUT = { x: [1, 2, -1, 0.5], x0: 0 };
/** y = h ∗ x against the product H(z)X(z) at points on the ring's radius. */
export function convolutionCheck(S, ring) {
  const h = inverse(S, ring, -SPAN, SPAN), { y, y0 } = convolve(h, -SPAN, INPUT.x, INPUT.x0), rho = ringRadius(ring);
  let worst = 0;
  for (let k = 0; k < 16; k++) { const zz = polar(rho, (2 * Math.PI * k) / 16 + 0.1), lhs = series(y, y0, zz), rhs = mul(H(S, zz), series(INPUT.x, INPUT.x0, zz)); worst = Math.max(worst, abs(sub(lhs, rhs)) / Math.max(1, abs(rhs))); }
  return { y, y0, worst };
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
function lcg(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
/** H(z) = 1/((1 − a z⁻¹)(1 − b z⁻¹)) on the ring |a| < |z| < |b|: h[0], h[2] and h[−1]. */
export function practiceProblem(seed) {
  const r = lcg(seed * 2654435761), a = pick(r, [0.4, -0.6, 0.75, -0.3]), b = pick(r, [1.25, -2.2, 3, -1.6]);
  const A = a / (a - b), B = b / (b - a), h = n => (n >= 0 ? A * a ** n : -B * b ** n);
  return { a, b, answers: { h0: h(0), h2: h(2), hm1: h(-1) } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const signed = v => (v < 0 ? `+ ${fmt(-v, 2)}` : `− ${fmt(v, 2)}`);
export const problemText = P => `H(z) = 1/((1 ${signed(P.a)}z⁻¹)(1 ${signed(P.b)}z⁻¹)) with ROC ${fmt(Math.abs(P.a), 2)} < |z| < ${fmt(Math.abs(P.b), 2)}. Find h[0], h[2] and h[−1].`;
export function solutionText(P) {
  const A = P.a / (P.a - P.b), B = P.b / (P.b - P.a);
  return [`Partial fractions: H(z) = A/(1 ${signed(P.a)}z⁻¹) + B/(1 ${signed(P.b)}z⁻¹) with A = a/(a − b) = ${fmt(A, 4)} and B = b/(b − a) = ${fmt(B, 4)}, where a = ${fmt(P.a, 2)}, b = ${fmt(P.b, 2)}.`,
    `The ROC lies outside |a|, so the a-term is right-sided: A·aⁿ for n ≥ 0. It lies inside |b|, so the b-term is left-sided: −B·bⁿ for n ≤ −1.`,
    `h[0] = A = ${fmt(P.answers.h0, 4)}; h[2] = A·a² = ${fmt(P.answers.h2, 4)}; h[−1] = −B·b⁻¹ = ${fmt(P.answers.hm1, 4)}. The ROC contains |z| = 1, so this system is stable.`];
}
export function grade(answers, raw) { return ['h0', 'h2', 'hm1'].map((k, i) => { const s = String(raw[i]).trim().replace(/−/g, '-'), v = Number(s); return s !== '' && Number.isFinite(v) && Math.abs(v - answers[k]) <= 1e-3; }); }
export const PRACTICE_FIELDS = [
  { id: 'ans-h0', label: 'h[0]' },
  { id: 'ans-h2', label: 'h[2]' },
  { id: 'ans-hm1', label: 'h[−1]' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.h0), String(P.answers.h2), String(P.answers.hm1)]; }
