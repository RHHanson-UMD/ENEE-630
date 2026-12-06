/** Innovations of a WSS process: Gram–Schmidt on u(0), …, u(N−1), the factorization R = L D Lᵀ, the link to forward
 *  prediction errors, and linear MMSE estimation as a sum of separate projections onto the innovations.
 *  Original real-valued processes for ENEE 630. Pure functions, no DOM.
 *
 *  Conventions: real data, so Lᴴ = Lᵀ. α(n) = u(n) − û(n | 𝒴_{n−1}), 𝒴_{n−1} = span{u(0), …, u(n−1)}; D = diag(E[α(n)²]);
 *  u = L α with L unit lower-triangular (time-ordered vector). White driving noise v has variance 1.
 */
import { normals } from './kalman-engine.js';

export const MAX_N = 10, MIN_N = 3;

/** Original presets. AR(2): A(z) = 1 + a₁z⁻¹ + a₂z⁻², u(n) = −a₁u(n−1) − a₂u(n−2) + v(n). The arrays below store the
 *  feedback coefficients c₁ = −a₁ = p₁ + p₂ and c₂ = −a₂ = −p₁p₂, so u(n) = c₁u(n−1) + c₂u(n−2) + v(n).
 *  ARMA(1,1): u(n) − p·u(n−1) = v(n) + q·v(n−1). */
export const PRESETS = {
  ar2c: { label: 'AR(2), poles 0.7e^{±j0.55π}', kind: 'ar2', poles: { r: 0.7, theta: 0.55 * Math.PI } },
  ar2r: { label: 'AR(2), real poles 0.8 and −0.5', kind: 'ar2', real: [0.8, -0.5] },
  arma: { label: 'ARMA(1,1), pole −0.5 and zero −0.8', kind: 'arma', p: -0.5, q: 0.8 },
};
export function coefficients(key) {
  const P = PRESETS[key]; if (!P) throw new RangeError(`Unknown preset ${key}.`);
  if (P.kind === 'arma') return { a: [P.p], b: [1, P.q] };
  const [c1, c2] = P.real ? [P.real[0] + P.real[1], -P.real[0] * P.real[1]] : [2 * P.poles.r * Math.cos(P.poles.theta), -P.poles.r * P.poles.r];
  return { a: [c1, c2], b: [1] };
}

/** r[0..K], closed form. */
export function acf(key, K) {
  const P = PRESETS[key], r = new Array(K + 1).fill(0);
  if (P.kind === 'arma') {
    const { p, q } = P; r[0] = (1 + 2 * p * q + q * q) / (1 - p * p); if (K >= 1) r[1] = ((1 + p * q) * (p + q)) / (1 - p * p);
    for (let k = 2; k <= K; k++) r[k] = p * r[k - 1];
    return r;
  }
  const [c1, c2] = coefficients(key).a;
  r[0] = (1 - c2) / ((1 + c2) * ((1 - c2) ** 2 - c1 * c1)); if (K >= 1) r[1] = (c1 * r[0]) / (1 - c2);
  for (let k = 2; k <= K; k++) r[k] = c1 * r[k - 1] + c2 * r[k - 2];
  return r;
}
/** Impulse response h[0..L−1] of B(z)/A(z) (used by the tests as an independent route to r). */
export function impulse(key, L) {
  const { a, b } = coefficients(key), h = new Array(L).fill(0);
  for (let n = 0; n < L; n++) { let s = n < b.length ? b[n] : 0; for (let k = 0; k < a.length; k++) if (n - 1 - k >= 0) s += a[k] * h[n - 1 - k]; h[n] = s; }
  return h;
}
export const toeplitz = (r, N) => Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => r[Math.abs(i - j)]));

/** Gram–Schmidt in inner-product form. C[n][k] = E[u(n)α(k)] = r[n−k] − Σ_{j<k} L[k][j]·C[n][j];
 *  D[k] = C[k][k]; L[n][k] = C[n][k] / D[k]. Returns the unit lower-triangular L and D. */
export function gramSchmidt(r, N) {
  const C = Array.from({ length: N }, () => new Array(N).fill(0)), L = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (i === j ? 1 : 0))), D = new Array(N).fill(0);
  for (let k = 0; k < N; k++) {
    for (let n = k; n < N; n++) { let s = r[n - k]; for (let j = 0; j < k; j++) s -= L[k][j] * C[n][j]; C[n][k] = s; }
    D[k] = C[k][k]; if (!(D[k] > 1e-12 * r[0])) throw new RangeError('R is singular: an innovation has zero variance.');
    for (let n = k + 1; n < N; n++) L[n][k] = C[n][k] / D[k];
  }
  return { L, D };
}
/** L D Lᵀ. */
export const ldlt = (L, D) => L.map((row, i) => L.map((_, j) => row.reduce((s, v, k) => s + v * D[k] * L[j][k], 0)));
/** L⁻¹ by forward substitution (unit diagonal). Row n holds the order-n forward prediction-error filter, reversed. */
export function unitLowerInverse(L) {
  const N = L.length, X = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => (i === j ? 1 : 0)));
  for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) { let s = 0; for (let k = j; k < i; k++) s += L[i][k] * X[k][j]; X[i][j] = -s; }
  return X;
}
/** α = L⁻¹u by the recursion α(n) = u(n) − Σ_{k<n} L[n][k] α(k). */
export function innovations(u, L) { const a = []; for (let n = 0; n < u.length; n++) { let s = u[n]; for (let k = 0; k < n; k++) s -= L[n][k] * a[k]; a.push(s); } return a; }
/** Order-m forward prediction-error coefficients [1, a_{m,1}, …, a_{m,m}] read from row m of L⁻¹. */
export const predictorFromRow = (Linv, m) => Array.from({ length: m + 1 }, (_, k) => Linv[m][m - k]);

/** One stationary realization u(0..N−1): start from zero and discard a 120-sample burn-in (the slowest pole, 0.8, leaves 0.8¹²⁰ ≈ 2.5e−12 of the start). */
export function path(key, N, rand) {
  const { a, b } = coefficients(key), B = 120, u = [], v = [];
  for (let n = 0; n < N + B; n++) {
    const vn = rand(); v.push(vn); let s = 0;
    b.forEach((bk, k) => { if (n - k >= 0) s += bk * v[n - k]; });
    a.forEach((ak, k) => { if (n - 1 - k >= 0) s += ak * u[n - 1 - k]; }); u.push(s);
  }
  return u.slice(B);
}
export function checkSeed(seed) { if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('The seed must be a whole number from 0 to 4294967295.'); }
/** M independent realizations of length N (fixed seed). */
export function realizations(key, N, M, seed) { checkSeed(seed); const rand = normals(seed); return Array.from({ length: M }, () => path(key, N, rand)); }
/** Sample correlation-coefficient matrix of the rows of X (each row one realization). */
export function sampleCorr(X) {
  const M = X.length, N = X[0].length, mu = Array.from({ length: N }, (_, j) => X.reduce((s, x) => s + x[j], 0) / M);
  const C = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => X.reduce((s, x) => s + (x[i] - mu[i]) * (x[j] - mu[j]), 0) / M));
  return { C, rho: C.map((row, i) => row.map((c, j) => c / Math.sqrt(C[i][i] * C[j][j]))) };
}
export const maxOffDiag = A => Math.max(...A.flatMap((row, i) => row.filter((_, j) => j !== i).map(Math.abs)));

/** Independent solve of A w = b (Gaussian elimination with partial pivoting). */
export function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = c + 1; i < n; i++) { const f = M[i][c] / M[c][c]; for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
  }
  const w = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * w[j]; w[i] = s / M[i][i]; }
  return w;
}

/** Estimate d = u(T), T = N − 1 + s, from u(0..n) for every n = 0..N−1, two ways.
 *  Direct: w = R_{n+1}⁻¹ p_n with p_n[k] = E[d u(k)] = r[T − k].
 *  Innovations: g_k = E[d α(k)] = Σ_j L⁻¹[k][j] r[T − j]; d̂_n = Σ_{k≤n} (g_k / D_k) α(k); MSE_n = r[0] − Σ_{k≤n} g_k² / D_k. */
export function estimation(r, N, s, u) {
  const T = N - 1 + s, { L, D } = gramSchmidt(r, N), Li = unitLowerInverse(L), al = innovations(u, L);
  const g = Li.map(row => row.reduce((acc, v, j) => acc + v * r[T - j], 0)), coef = g.map((gk, k) => gk / D[k]);
  const steps = []; let est = 0, mse = r[0];
  for (let n = 0; n < N; n++) {
    est += coef[n] * al[n]; mse -= (g[n] * g[n]) / D[n];
    const R = toeplitz(r, n + 1), p = Array.from({ length: n + 1 }, (_, k) => r[T - k]), w = solve(R, p);
    const direct = w.reduce((acc, wk, k) => acc + wk * u[k], 0), directMse = r[0] - w.reduce((acc, wk, k) => acc + wk * p[k], 0);
    steps.push({ n, est, mse, direct, directMse, gain: coef[n], innovation: al[n], drop: (g[n] * g[n]) / D[n] });
  }
  return { T, L, D, Li, alpha: al, g, coef, steps };
}

// ---------------------------------------------------------------- practice

function lcg(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const pick = (rnd, xs) => xs[Math.floor(rnd() * xs.length)];
/** Two samples of a WSS process with r[0], r[1] given: L[1][0] = r[1]/r[0], D₁ = r[0] − r[1]²/r[0], α(1) = u(1) − L[1][0]u(0). */
export function practiceProblem(seed) {
  const rnd = lcg(seed * 2654435761), r0 = pick(rnd, [2, 4, 5, 8]), l = pick(rnd, [0.5, -0.25, 0.75, -0.5]), u0 = pick(rnd, [-3, -2, -1, 1, 2, 3]), u1 = pick(rnd, [-2, -1, 0, 1, 2]);
  const r1 = l * r0;
  return { r0, r1, u0, u1, answers: { l10: r1 / r0, D1: r0 - (r1 * r1) / r0, alpha1: u1 - (r1 / r0) * u0 } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sgn = v => fmt(v, Number.isInteger(v) ? 0 : 2);
export const problemText = P => `A zero-mean WSS process has r[0] = ${sgn(P.r0)} and r[1] = ${sgn(P.r1)}. One realization gives u(0) = ${sgn(P.u0)} and u(1) = ${sgn(P.u1)}. Find L[1][0], the variance E[α(1)²] of the second innovation, and the value of α(1).`;
export function solutionText(P) {
  return [`α(0) = u(0), with E[α(0)²] = r[0] = ${sgn(P.r0)}. L[1][0] = E[u(1)α(0)] / E[α(0)²] = r[1] / r[0] = ${sgn(P.r1)} / ${sgn(P.r0)} = ${fmt(P.answers.l10, 4)}.`,
    `E[α(1)²] = r[0] − r[1]² / r[0] = ${sgn(P.r0)} − ${fmt(P.r1 * P.r1, 4)} / ${sgn(P.r0)} = ${fmt(P.answers.D1, 4)}, the prediction-error power of order 1.`,
    `α(1) = u(1) − L[1][0]·u(0) = ${sgn(P.u1)} − (${fmt(P.answers.l10, 4)})·(${sgn(P.u0)}) = ${fmt(P.answers.alpha1, 4)}.`];
}
export function grade(answers, raw) { return ['l10', 'D1', 'alpha1'].map((k, i) => { const s = String(raw[i]).trim().replace(/−/g, '-'), v = Number(s); return s !== '' && Number.isFinite(v) && Math.abs(v - answers[k]) <= 1e-3; }); }
export const PRACTICE_FIELDS = [
  { id: 'ans-l', label: 'L[1][0]' },
  { id: 'ans-d', label: 'E[α(1)²]' },
  { id: 'ans-a', label: 'α(1)' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.l10), String(P.answers.D1), String(P.answers.alpha1)]; }
