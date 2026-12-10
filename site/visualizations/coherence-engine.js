/** Coherence of measurement matrices and greedy recovery from compressed samples. Original models for ENEE 630.
 *  Pure functions, no DOM. Real matrices are arrays of rows; a complex matrix is { re, im }, two arrays of rows.
 *
 *  Coherence: μ(X) = max over i ≠ j of |x_iᴴx_j|/(‖x_i‖‖x_j‖), so it does not depend on the column norms.
 *  Welch bound: every N × ℓ matrix (ℓ > N ≥ 1) has μ(X) ≥ √((ℓ − N)/(N(ℓ − 1))).
 *  Coherence condition: s < ½(1 + 1/μ(X)).
 *  DFT convention: W has entries e^{−j2πkn/ℓ}/√ℓ (row k, column n), so the unitary inverse W* has entries
 *  e^{+j2πnk/ℓ}/√ℓ (row n, column k). A partial inverse DFT keeps a set of rows n of W*; its columns are indexed by
 *  the frequency bin k = 0, …, ℓ − 1.
 */
import { createUniform, gaussian, coherence, solve, transpose, matMul, matVec } from './sparse-engine.js';

/** Welch bound √((ℓ − N)/(N(ℓ − 1))) for N × ℓ matrices, 1 ≤ N ≤ ℓ, ℓ ≥ 2. */
export function welchBound(N, l) {
  if (!Number.isInteger(N) || !Number.isInteger(l) || l < 2 || N < 1 || N > l) throw new RangeError('Need whole numbers with 1 ≤ N ≤ ℓ and ℓ ≥ 2.');
  return Math.sqrt((l - N) / (N * (l - 1)));
}

/** The coherence condition's sparsity limit ½(1 + 1/μ): every s strictly below it is covered. */
export function sparsityLimit(mu) {
  if (!(mu > 0) || !(mu <= 1)) throw new RangeError('The coherence must satisfy 0 < μ ≤ 1.');
  return 0.5 * (1 + 1 / mu);
}
/** Largest whole s with s < ½(1 + 1/μ). */
export const largestCoveredS = mu => Math.ceil(sparsityLimit(mu)) - 1;

/** Seeded random ordering of 0, …, ℓ − 1 (Fisher–Yates). */
export function rowOrder(l, seed) {
  const u = createUniform(seed >>> 0), idx = [...Array(l).keys()];
  for (let i = l - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}

/** Rows n ∈ rows of the unitary inverse DFT of size ℓ: entry (i, k) = e^{+j2π n_i k/ℓ}/√ℓ. */
export function partialInverseDFT(rows, l) {
  const c = 1 / Math.sqrt(l);
  return { re: rows.map(n => Array.from({ length: l }, (_, k) => c * Math.cos(2 * Math.PI * ((n * k) % l) / l))),
    im: rows.map(n => Array.from({ length: l }, (_, k) => c * Math.sin(2 * Math.PI * ((n * k) % l) / l))) };
}

/** Coherence of a complex matrix { re, im }. */
export function complexCoherence(A) {
  const N = A.re.length, l = A.re[0].length;
  const col = j => ({ re: A.re.map(r => r[j]), im: A.im.map(r => r[j]) });
  const cols = Array.from({ length: l }, (_, j) => col(j));
  const ns = cols.map(c => Math.sqrt(c.re.reduce((s, v, i) => s + v * v + c.im[i] * c.im[i], 0)));
  if (ns.some(v => !(v > 0))) return NaN;
  let mu = 0;
  for (let a = 0; a < l; a++) for (let b = a + 1; b < l; b++) {
    let re = 0, im = 0; const p = cols[a], q = cols[b];
    for (let i = 0; i < N; i++) { re += p.re[i] * q.re[i] + p.im[i] * q.im[i]; im += p.re[i] * q.im[i] - p.im[i] * q.re[i]; }
    mu = Math.max(mu, Math.hypot(re, im) / (ns[a] * ns[b]));
  }
  return mu;
}

// ---------------------------------------------------------------- the coherence figure

export const DESIGN = { l: 64, nMin: 8, nMax: 48, gaussSeed: 1, rowSeed: 1 };
/** Seeded nMax × ℓ Gaussian matrix; the N-row matrix of the figure is its first N rows. */
export function gaussianRows(nMax = DESIGN.nMax, l = DESIGN.l, seed = DESIGN.gaussSeed) {
  const g = gaussian(seed);
  return Array.from({ length: nMax }, () => Array.from({ length: l }, g));
}
/** For every N in nMin..nMax: the Welch bound, μ of the first N Gaussian rows (columns normalized), and μ of the
 *  partial inverse DFT that keeps the first N rows of one seeded ordering. */
export function coherenceCurve({ l = DESIGN.l, nMin = DESIGN.nMin, nMax = DESIGN.nMax, gaussSeed = DESIGN.gaussSeed, rowSeed = DESIGN.rowSeed } = {}) {
  const G = gaussianRows(nMax, l, gaussSeed), order = rowOrder(l, rowSeed), out = [];
  for (let N = nMin; N <= nMax; N++) out.push({ N, welch: welchBound(N, l), gauss: coherence(G.slice(0, N)).mu, dft: complexCoherence(partialInverseDFT(order.slice(0, N), l)) });
  return out;
}

// ---------------------------------------------------------------- OMP on complex data

const cvec = A => ({ mul: (x) => ({ re: A.re.map((r, i) => r.reduce((s, v, k) => s + v * x.re[k] - A.im[i][k] * x.im[k], 0)),
  im: A.re.map((r, i) => r.reduce((s, v, k) => s + v * x.im[k] + A.im[i][k] * x.re[k], 0)) }) });
/** A x for complex A = { re, im } and x = { re, im }. */
export const cMatVec = (A, x) => cvec(A).mul(x);
const cnorm = v => Math.sqrt(v.re.reduce((s, a, i) => s + a * a + v.im[i] * v.im[i], 0));

/** Least squares over complex z of ‖y − A_S z‖, through the equivalent real problem in (Re z, Im z). */
function cls(A, y, S) {
  const Ar = A.re.map(r => S.map(j => r[j])), Ai = A.im.map(r => S.map(j => r[j]));
  const M = [...Ar.map((r, i) => [...r, ...Ai[i].map(v => -v)]), ...Ai.map((r, i) => [...r, ...Ar[i]])];
  const b = [...y.re, ...y.im], Mt = transpose(M), w = solve(matMul(Mt, M), matVec(Mt, b)), k = S.length;
  return { re: w.slice(0, k), im: w.slice(k) };
}

/** OMP for complex A and y: correlations c_j = x_jᴴr (columns normalized for the selection), select the largest |c_j|
 *  outside S (ties to the smallest index), refit by least squares on S, update r. Stops after maxIter selections or
 *  once ‖r‖ ≤ tol. Returns the selections in order, θ̂ and ‖r‖ after each iteration. */
export function ompComplex(A, y, { maxIter, tol = 0 } = {}) {
  const N = A.re.length, l = A.re[0].length, cap = maxIter ?? Math.min(N, l);
  const ns = Array.from({ length: l }, (_, j) => Math.sqrt(A.re.reduce((s, r, i) => s + r[j] * r[j] + A.im[i][j] * A.im[i][j], 0)));
  const S = [], rnorms = [cnorm(y)];
  let r = { re: y.re.slice(), im: y.im.slice() }, theta = { re: new Array(l).fill(0), im: new Array(l).fill(0) };
  for (let k = 1; k <= cap && cnorm(r) > tol; k++) {
    let best = -Infinity, j = -1;
    for (let c = 0; c < l; c++) {
      if (S.includes(c)) continue;
      let re = 0, im = 0; for (let i = 0; i < N; i++) { re += A.re[i][c] * r.re[i] + A.im[i][c] * r.im[i]; im += A.re[i][c] * r.im[i] - A.im[i][c] * r.re[i]; }
      const v = Math.hypot(re, im) / ns[c]; if (v > best + 1e-12) { best = v; j = c; }
    }
    if (j < 0) break;
    S.push(j);
    const z = cls(A, y, S);
    theta = { re: new Array(l).fill(0), im: new Array(l).fill(0) };
    S.forEach((c, t) => { theta.re[c] = z.re[t]; theta.im[c] = z.im[t]; });
    const Ax = cMatVec(A, theta); r = { re: y.re.map((v, i) => v - Ax.re[i]), im: y.im.map((v, i) => v - Ax.im[i]) };
    rnorms.push(cnorm(r));
  }
  return { support: S, theta, rnorms };
}

// ---------------------------------------------------------------- compressed sampling of three tones

/** θ₀ over ℓ = 64 frequency bins: three tones with real amplitudes. The signal is x = W*θ₀. */
export const TONES = [{ k: 6, a: 1 }, { k: 23, a: -0.7 }, { k: 45, a: 0.5 }];
export function toneTheta(l = DESIGN.l, tones = TONES) {
  const re = new Array(l).fill(0); for (const t of tones) re[t.k] = t.a; return { re, im: new Array(l).fill(0) };
}
/** Samples x[n] at the first N times of the seeded ordering: ỹ = W̃*θ₀; then OMP with s = 3 iterations. */
export function toneRecovery(N, { l = DESIGN.l, rowSeed = DESIGN.rowSeed, tones = TONES } = {}) {
  if (!Number.isInteger(N) || N < 1 || N > l) throw new RangeError(`N must be a whole number from 1 to ${l}.`);
  const rows = rowOrder(l, rowSeed).slice(0, N), A = partialInverseDFT(rows, l), theta0 = toneTheta(l, tones), y = cMatVec(A, theta0);
  const run = ompComplex(A, y, { maxIter: tones.length }), want = tones.map(t => t.k).sort((a, b) => a - b);
  const got = run.support.slice().sort((a, b) => a - b), mu = complexCoherence(A);
  const err = Math.sqrt(theta0.re.reduce((s, v, k) => s + (v - run.theta.re[k]) ** 2 + (theta0.im[k] - run.theta.im[k]) ** 2, 0));
  return { N, rows, A, theta0, y, run, want, got, exact: got.join() === want.join(), err, mu, limit: sparsityLimit(mu), covered: tones.length < sparsityLimit(mu) };
}
