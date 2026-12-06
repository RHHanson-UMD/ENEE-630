/** M-channel maximally decimated filter banks: alias components, the polyphase condition R(z)E(z) = c z^{−m₀} I,
 *  paraunitary FIR banks built from rotations and delays, a uniform DFT bank (polyphase plus DFT), and the first-order
 *  all-pass section (ENEE 630 Lecture 9). Original filters. Pure functions, no DOM.
 *
 *  Conventions: W = e^{−j2π/M}. Analysis filters H_k, decimate by M, expand by M, synthesis filters F_k. Type-1 analysis
 *  polyphase E_{k,l}(z) = Σ_n h_k[nM + l] z^{−n}; type-2 synthesis polyphase R_{l,k}(z) = Σ_n f_k[nM + M − 1 − l] z^{−n}.
 */
import { randomInput } from './polyphase-engine.js';

// ---------------------------------------------------------------- polynomials and matrices of polynomials (in z⁻¹)

export function conv(a, b) { const y = new Array(a.length + b.length - 1).fill(0); a.forEach((u, i) => b.forEach((v, j) => { y[i + j] += u * v; })); return y; }
export const addP = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));
export function matMulP(A, B) { return A.map(row => B[0].map((_, j) => row.reduce((acc, a, k) => addP(acc, conv(a, B[k][j])), [0]))); }
const constM = V => V.map(r => r.map(v => [v]));
/** Λ(z) = diag(1, …, 1, z⁻¹). */
const lambda = M => Array.from({ length: M }, (_, i) => Array.from({ length: M }, (_, j) => (i !== j ? [0] : i === M - 1 ? [0, 1] : [1])));
/** Largest deviation of a polynomial matrix from c·z^{−m}·I, with c and m read from entry (0, 0). */
export function prError(P) {
  const d = P[0][0], m = d.reduce((best, v, i) => (Math.abs(v) > Math.abs(d[best]) ? i : best), 0), c = d[m]; let err = 0;
  P.forEach((row, i) => row.forEach((p, j) => p.forEach((v, n) => { err = Math.max(err, Math.abs(v - (i === j && n === m ? c : 0))); })));
  return { c, m, err };
}

// ---------------------------------------------------------------- orthogonal building blocks

/** The orthonormal DCT-II matrix: row k is the k-th basis vector. */
export function dct(M) { return Array.from({ length: M }, (_, k) => Array.from({ length: M }, (_, n) => Math.sqrt((k ? 2 : 1) / M) * Math.cos((Math.PI * k * (2 * n + 1)) / (2 * M)))); }
/** A product of Givens rotations in planes (i, i+1), with angles θ·(1 + i/M) (degrees). */
export function rotations(M, deg) {
  let V = Array.from({ length: M }, (_, i) => Array.from({ length: M }, (_, j) => +(i === j)));
  for (let i = 0; i < M - 1; i++) {
    const t = (deg * (1 + i / M) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    V = V.map(row => { const r = row.slice(); r[i] = c * row[i] - s * row[i + 1]; r[i + 1] = s * row[i] + c * row[i + 1]; return r; });
  }
  return V;
}
const matMul = (A, B) => A.map(row => B[0].map((_, j) => row.reduce((s, a, k) => s + a * B[k][j], 0)));

// ---------------------------------------------------------------- banks

export const PRESETS = {
  pu3: { label: 'Paraunitary, M = 3, one delay stage', M: 3, stages: 1, kind: 'pu' },
  pu4: { label: 'Paraunitary, M = 4, two delay stages', M: 4, stages: 2, kind: 'pu' },
  pu6q: { label: 'Paraunitary, M = 6, synthesis rounded to two decimals', M: 6, stages: 1, kind: 'pu', round: 2 },
  dft5: { label: 'DFT bank, M = 5, Kaiser prototype with 20 taps (not PR)', M: 5, kind: 'dft', taps: 20 },
};
/** E(z) = V_K Λ(z) V_{K−1} ⋯ Λ(z) V₀ with V₀ = rotations(θ)·DCT and V_i = rotations(θ·(i + 1)) after each delay. */
export function paraunitaryE(M, stages, deg) {
  let E = constM(matMul(rotations(M, deg), dct(M)));
  for (let s = 1; s <= stages; s++) E = matMulP(constM(rotations(M, deg * (s + 1) + 17 * s)), matMulP(lambda(M), E));
  return E;
}
/** Analysis filters from a type-1 polyphase matrix: h_k[nM + l] = E_{k,l}[n]. */
export function filtersFromE(E) {
  const M = E.length, L = Math.max(...E.flat().map(p => p.length)) * M;
  return E.map(row => { const h = new Array(L).fill(0); row.forEach((p, l) => p.forEach((v, n) => { h[n * M + l] = v; })); return h; });
}
/** Type-1 analysis polyphase and type-2 synthesis polyphase matrices from the filters. */
export function analysisPolyphase(H, M) { return H.map(h => Array.from({ length: M }, (_, l) => h.filter((_, i) => i % M === l))); }
export function synthesisPolyphase(F, M) {
  return Array.from({ length: M }, (_, l) => F.map(f => { const L = Math.ceil(f.length / M) * M, g = [...f, ...new Array(L - f.length).fill(0)]; return Array.from({ length: L / M }, (_, n) => g[n * M + M - 1 - l]); }));
}
/** Kaiser-window lowpass prototype with cutoff π/M (β = 6). */
export function prototype(M, N) {
  const c = (N - 1) / 2, I0 = x => { let s = 1, t = 1; for (let k = 1; k < 200; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < 1e-17 * s) break; } return s; }, b = 6, wc = Math.PI / M;
  return Array.from({ length: N }, (_, n) => { const t = n - c, r = (2 * n) / (N - 1) - 1; return (t === 0 ? wc / Math.PI : Math.sin(wc * t) / (Math.PI * t)) * I0(b * Math.sqrt(Math.max(0, 1 - r * r))) / I0(b); });
}
/** A bank: real paraunitary (with time-reversed synthesis, optionally rounded) or the complex DFT bank. */
export function makeBank(key, deg = 25) {
  const P = PRESETS[key], M = P.M;
  if (P.kind === 'pu') {
    const H = filtersFromE(paraunitaryE(M, P.stages, deg)), round = v => (P.round ? Math.round(v * 10 ** P.round) / 10 ** P.round : v);
    return { key, M, complex: false, H: H.map(h => h.map(v => [v, 0])), F: H.map(h => h.slice().reverse().map(v => [round(v), 0])) };
  }
  const p = prototype(M, P.taps), H = Array.from({ length: M }, (_, k) => p.map((v, n) => [v * Math.cos((2 * Math.PI * k * n) / M), v * Math.sin((2 * Math.PI * k * n) / M)]));
  return { key, M, complex: true, p, H, F: H.map(h => h.slice().reverse().map(([re, im]) => [M * re, -M * im])) };
}

// ---------------------------------------------------------------- the alias components

const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
/** Σ_n h[n] e^{−jωn} for complex taps. */
export function dtftC(h, w) { let re = 0, im = 0; h.forEach(([a, b], n) => { const c = Math.cos(w * n), s = Math.sin(w * n); re += a * c + b * s; im += b * c - a * s; }); return [re, im]; }
/** A_l(e^{jω}) = (1/M) Σ_k H_k(e^{j(ω − 2πl/M)}) F_k(e^{jω}); A₀ is the distortion function, A_l (l ≥ 1) multiplies X(e^{j(ω − 2πl/M)}). */
export function aliasComponents(bank, points = 256) {
  const { M, H, F } = bank, ws = Array.from({ length: points }, (_, i) => (2 * Math.PI * i) / points);
  return Array.from({ length: M }, (_, l) => ws.map(w => { let s = [0, 0]; for (let k = 0; k < M; k++) { const v = cmul(dtftC(H[k], w - (2 * Math.PI * l) / M), dtftC(F[k], w)); s = [s[0] + v[0], s[1] + v[1]]; } return [s[0] / M, s[1] / M]; }));
}
export function aliasSummary(bank, points = 256) {
  const A = aliasComponents(bank, points), energy = A.slice(1).reduce((t, row) => t + row.reduce((u, [a, b]) => u + a * a + b * b, 0) / points, 0);
  const T = A[0].map(([a, b]) => Math.hypot(a, b)); return { A, energy, tMin: Math.min(...T), tMax: Math.max(...T) };
}

// ---------------------------------------------------------------- running the bank

const ccv = (h, x) => { const y = Array.from({ length: h.length + x.length - 1 }, () => [0, 0]); h.forEach((a, i) => x.forEach((b, j) => { const v = cmul(a, b); y[i + j][0] += v[0]; y[i + j][1] += v[1]; })); return y; };
/** Analysis, ↓M, ↑M, synthesis, sum: the direct route, with the subband signals. */
export function runBank(bank, x) {
  const { M, H, F } = bank, xc = x.map(v => [v, 0]); let y = null; const subbands = [];
  H.forEach((h, k) => {
    const v = ccv(h, xc), d = v.filter((_, n) => n % M === 0); subbands.push(d);
    const u = v.map((s, n) => (n % M === 0 ? s : [0, 0])), w = ccv(F[k], u); y = y ? y.map((s, n) => [s[0] + (w[n]?.[0] ?? 0), s[1] + (w[n]?.[1] ?? 0)]) : w;
  });
  return { y: y.map(s => s[0]), yi: y.map(s => s[1]), subbands };
}
/** The DFT bank's subbands by polyphase filtering plus an M-point DFT: x_k[m] = Σ_r e^{j2πkr/M} Σ_l p[lM + r] x[(m − l)M − r]. */
export function dftBankPolyphase(p, M, x, count) {
  const out = Array.from({ length: M }, () => []), at = n => (n >= 0 && n < x.length ? x[n] : 0);
  for (let m = 0; m < count; m++) {
    const u = Array.from({ length: M }, (_, r) => { let s = 0; for (let l = 0; l * M + r < p.length; l++) s += p[l * M + r] * at((m - l) * M - r); return s; });
    for (let k = 0; k < M; k++) { let re = 0, im = 0; u.forEach((v, r) => { re += v * Math.cos((2 * Math.PI * k * r) / M); im += v * Math.sin((2 * Math.PI * k * r) / M); }); out[k].push([re, im]); }
  }
  return out;
}
/** Real multiplies per block of M input samples: every filter at the full rate; only the kept outputs; polyphase plus a direct DFT. */
export const dftCounts = (M, N) => ({ fullRate: 2 * M * M * N, kept: 2 * M * N, polyphase: N + 2 * M * M });
export { randomInput };
/** Best c and delay d with y[n] ≈ c·x[n − d], and the worst deviation over the fully overlapped range. */
export function reconstruction(x, y) {
  let best = { d: 0, c: 0 }; for (let d = 0; d < y.length - x.length + 1; d++) { let num = 0, den = 0; x.forEach((v, n) => { num += y[n + d] * v; den += v * v; }); const c = num / den; if (Math.abs(c) > Math.abs(best.c)) best = { d, c }; }
  let err = 0; x.forEach((v, n) => { err = Math.max(err, Math.abs(y[n + best.d] - best.c * v)); }); return { ...best, err };
}

// ---------------------------------------------------------------- the first-order all-pass section

/** A(z) = (a + z⁻¹)/(1 + a z⁻¹), |a| < 1: |A(e^{jω})| = 1, phase and group delay. */
export function allpass(a, w) {
  const num = [a + Math.cos(w), -Math.sin(w)], den = [1 + a * Math.cos(w), -a * Math.sin(w)], d2 = den[0] ** 2 + den[1] ** 2;
  const v = [(num[0] * den[0] + num[1] * den[1]) / d2, (num[1] * den[0] - num[0] * den[1]) / d2];
  return { mag: Math.hypot(v[0], v[1]), phase: Math.atan2(v[1], v[0]), delay: (1 - a * a) / (1 + 2 * a * Math.cos(w) + a * a) };
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
function lcg(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
/** A uniform DFT bank with M channels and an N-tap prototype: multiplies per block, and the centre of channel k. */
export function practiceProblem(seed) {
  const r = lcg(seed * 2654435761), M = pick(r, [4, 6, 8]), N = pick(r, [24, 32, 48]), k = 1 + Math.floor(r() * (M - 1)), C = dftCounts(M, N);
  return { M, N, k, answers: { kept: C.kept, polyphase: C.polyphase, centre: (2 * k) / M } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `A uniform DFT bank has M = ${P.M} channels and a ${P.N}-tap real prototype. Counting real multiplies per block of M input samples (a complex tap on a real sample costs 2), give the cost of direct filtering that computes only the kept outputs, the cost of polyphase filtering plus a direct M-point DFT, and the centre frequency of channel k = ${P.k} in units of π.`;
export function solutionText(P) {
  return [`Direct: each of the M complex filters needs N taps × 2 real multiplies for each kept output, one per block: 2MN = 2·${P.M}·${P.N} = ${P.answers.kept}.`,
    `Polyphase: the M components of the real prototype have N taps in total, on real samples: N = ${P.N}. The DFT of M real values to M complex outputs costs 2M² = ${2 * P.M * P.M}. Total ${P.answers.polyphase}.`,
    `H_k(z) = P(zW^k) is centred at 2πk/M = ${fmt(P.answers.centre, 4)}π.`];
}
export function grade(answers, raw) {
  const s = raw.map(v => String(v).trim().replace(/−/g, '-'));
  return [/^\d+$/.test(s[0]) && +s[0] === answers.kept, /^\d+$/.test(s[1]) && +s[1] === answers.polyphase, s[2] !== '' && Number.isFinite(+s[2]) && Math.abs(+s[2] - answers.centre) <= 1e-3];
}
export const PRACTICE_FIELDS = [
  { id: 'ans-kept', label: 'Direct, kept outputs only' },
  { id: 'ans-poly', label: 'Polyphase + direct DFT' },
  { id: 'ans-centre', label: 'Centre of channel k, in units of π' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.kept), String(P.answers.polyphase), String(P.answers.centre)]; }
