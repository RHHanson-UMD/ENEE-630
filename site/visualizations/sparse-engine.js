/** Sparse recovery: least squares, ridge and soft thresholding; the minimum-ℓ1 solution; spark, rank and
 *  coherence; basis pursuit as a linear program. Original models for ENEE 630 Lectures 23–24.
 *  Pure functions, no DOM. Matrices are arrays of rows.
 *
 *  Convention: the ℓ1 estimator minimizes ‖y − Xθ‖² + λ‖θ‖₁ (no ½), so its threshold is λ/2;
 *  ridge minimizes ‖y − Xθ‖² + λ‖θ‖².
 */
import { createUniform } from './polyphase-engine.js';
export { createUniform };

// ---------------------------------------------------------------- small linear algebra

export const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
export const transpose = A => A[0].map((_, j) => A.map(row => row[j]));
export const matMul = (A, B) => A.map(row => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));
export const matVec = (A, x) => A.map(row => row.reduce((s, v, k) => s + v * x[k], 0));
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm2 = a => Math.sqrt(dot(a, a));
export const norm1 = a => a.reduce((s, v) => s + Math.abs(v), 0);
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const addv = (a, b) => a.map((v, i) => v + b[i]);
export const scalev = (a, c) => a.map(v => v * c);
export const identity = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
export const column = (A, j) => A.map(r => r[j]);

/** Solve A x = b (square) by Gaussian elimination with partial pivoting. Throws if singular. */
export function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-13) throw new RangeError('Matrix is singular.');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** Row-reduce; returns { rank, pivots, R } with a relative tolerance. */
export function rref(A, tol = 1e-10) {
  const R = A.map(r => r.slice()), m = R.length, n = R[0].length, big = Math.max(1e-300, ...R.flat().map(Math.abs)), pivots = [];
  let row = 0;
  for (let c = 0; c < n && row < m; c++) {
    let p = row; for (let r = row + 1; r < m; r++) if (Math.abs(R[r][c]) > Math.abs(R[p][c])) p = r;
    if (Math.abs(R[p][c]) <= tol * big) continue;
    [R[row], R[p]] = [R[p], R[row]];
    const piv = R[row][c]; for (let k = c; k < n; k++) R[row][k] /= piv;
    for (let r = 0; r < m; r++) if (r !== row) { const f = R[r][c]; if (f) for (let k = c; k < n; k++) R[r][k] -= f * R[row][k]; }
    pivots.push(c); row++;
  }
  return { rank: pivots.length, pivots, R };
}
export const rank = (A, tol) => rref(A, tol).rank;
// ---------------------------------------------------------------- estimators

/** Soft threshold S_τ(z) = sign(z)·max(|z| − τ, 0). */
export const soft = (z, tau) => Math.sign(z) * Math.max(Math.abs(z) - tau, 0);
/** For orthonormal X (XᵀX = I): least squares z = Xᵀy, ridge z/(1 + λ), ℓ1 estimate S_{λ/2}(z). */
export function orthonormalEstimates(X, y, lambda) {
  if (!(lambda >= 0)) throw new RangeError('λ must be ≥ 0.');
  const z = matVec(transpose(X), y);
  return { ls: z, ridge: z.map(v => v / (1 + lambda)), lasso: z.map(v => soft(v, lambda / 2)) };
}
/** Least squares (XᵀX)⁻¹Xᵀy and ridge (XᵀX + λI)⁻¹Xᵀy from the normal equations. */
export function ridge(X, y, lambda) {
  const Xt = transpose(X), G = matMul(Xt, X), n = G.length;
  return solve(G.map((r, i) => r.map((v, j) => v + (i === j ? lambda : 0))), matVec(Xt, y));
}
export const leastSquares = (X, y) => ridge(X, y, 0);

/** Random orthonormal N×ℓ matrix (ℓ ≤ N), Gram–Schmidt on seeded Gaussian columns. */
export function randomOrthonormal(N, l, seed) {
  if (l > N) throw new RangeError('Need ℓ ≤ N for orthonormal columns.');
  const g = gaussian(seed), cols = [];
  while (cols.length < l) { let v = Array.from({ length: N }, g); for (const q of cols) v = sub(v, scalev(q, dot(q, v))); const nv = norm2(v); if (nv > 1e-8) cols.push(scalev(v, 1 / nv)); }
  return transpose(cols);
}
/** Seeded standard normal generator (Box–Muller). */
export function gaussian(seed) {
  const u = createUniform(seed >>> 0); let spare = null;
  return () => { if (spare != null) { const s = spare; spare = null; return s; } const a = Math.max(u(), 1e-12), b = u(), r = Math.sqrt(-2 * Math.log(a)); spare = r * Math.sin(2 * Math.PI * b); return r * Math.cos(2 * Math.PI * b); };
}

/** Section 1 model: orthonormal X (N×ℓ), sparse θ₀, noise σ, penalty λ. */
export function shrinkDemo({ N = 24, l = 16, theta0, sigma, lambda, seed }) {
  const X = randomOrthonormal(N, l, seed), g = gaussian(seed + 1), y = addv(matVec(X, theta0), Array.from({ length: N }, () => sigma * g()));
  return { X, y, ...orthonormalEstimates(X, y, lambda) };
}

/** Section 2: 2-D LS with XᵀX = Q diag(1, δ) Qᵀ. Returns the LS and ridge clouds over noise draws and their spread. */
export function noiseCloud({ delta, lambda, sigma = 0.3, draws = 200, angle = 0.5, theta0 = [1, 0.6], seed = 5 }) {
  if (!(delta > 0)) throw new RangeError('δ must be > 0.');
  const c = Math.cos(angle), s = Math.sin(angle), Q = [[c, -s], [s, c]], X = matMul(Q, [[1, 0], [0, Math.sqrt(delta)]]), Xt = transpose(X);
  // Square X (2×2) with XᵀX = diag(1, δ) in the rotated frame; noise w ~ N(0, σ²I)
  const g = gaussian(seed), ls = [], rg = [];
  const y0 = matVec(X, theta0);
  for (let i = 0; i < draws; i++) { const y = addv(y0, [sigma * g(), sigma * g()]); ls.push(leastSquares(X, y)); rg.push(ridge(X, y, lambda)); }
  const G = matMul(Xt, X);
  return { X, G, ls, ridge: rg, theta0, lsGain: 1 / delta, ridgeGain: 1 / (delta + lambda), ridgeMean: ridge(X, y0, lambda) };
}

// ---------------------------------------------------------------- basis pursuit as an LP

/** Minimize cᵀw subject to A w = b, w ≥ 0, by a two-phase tableau simplex with Bland's rule. */
export function simplex(A, b, c, { tol = 1e-10, maxIter = 5000 } = {}) {
  const m = A.length, n = A[0].length;
  const rows = A.map((r, i) => (b[i] < 0 ? [r.map(v => -v), -b[i]] : [r.slice(), b[i]]));
  // tableau: m rows × (n + m artificials + rhs)
  const T = rows.map(([r, bi], i) => [...r, ...Array.from({ length: m }, (_, k) => (k === i ? 1 : 0)), bi]);
  let basis = Array.from({ length: m }, (_, i) => n + i);
  const width = n + m;
  const pivot = (pr, pc) => {
    const pv = T[pr][pc]; for (let k = 0; k <= width; k++) T[pr][k] /= pv;
    for (let r = 0; r < m; r++) if (r !== pr) { const f = T[r][pc]; if (f) for (let k = 0; k <= width; k++) T[r][k] -= f * T[pr][k]; }
    basis[pr] = pc;
  };
  const run = (cost, allowed) => {
    for (let it = 0; it < maxIter; it++) {
      // reduced costs
      let enter = -1;
      for (let j = 0; j < width; j++) {
        if (!allowed(j) || basis.includes(j)) continue;
        let rc = cost[j]; for (let r = 0; r < m; r++) rc -= cost[basis[r]] * T[r][j];
        if (rc < -tol) { enter = j; break; } // Bland: first improving column
      }
      if (enter < 0) return 'optimal';
      let leave = -1, best = Infinity;
      for (let r = 0; r < m; r++) if (T[r][enter] > tol) { const ratio = T[r][width] / T[r][enter]; if (ratio < best - tol || (Math.abs(ratio - best) <= tol && basis[r] < basis[leave])) { best = ratio; leave = r; } }
      if (leave < 0) return 'unbounded';
      pivot(leave, enter);
    }
    throw new Error('Simplex did not converge.');
  };
  const c1 = Array.from({ length: width }, (_, j) => (j >= n ? 1 : 0));
  run(c1, () => true);
  const infeas = basis.reduce((s, j, r) => s + (j >= n ? T[r][width] : 0), 0);
  if (infeas > 1e-8 * Math.max(1, ...b.map(Math.abs))) return { status: 'infeasible' };
  // drive remaining artificials out of the basis where possible
  for (let r = 0; r < m; r++) if (basis[r] >= n) { const j = [...Array(n).keys()].find(k => Math.abs(T[r][k]) > tol && !basis.includes(k)); if (j != null) pivot(r, j); }
  const c2 = [...c, ...new Array(m).fill(0)];
  const status = run(c2, j => j < n);
  if (status !== 'optimal') return { status };
  const w = new Array(n).fill(0); basis.forEach((j, r) => { if (j < n) w[j] = T[r][width]; });
  return { status: 'optimal', w, value: dot(c, w) };
}
/** Basis pursuit: min ‖θ‖₁ s.t. Xθ = y, as min 1ᵀw s.t. [X, −X]w = y, w ≥ 0. */
export function basisPursuit(X, y) {
  const l = X[0].length, A = X.map(r => [...r, ...r.map(v => -v)]), res = simplex(A, y, new Array(2 * l).fill(1));
  if (res.status !== 'optimal') return { status: res.status };
  const theta = Array.from({ length: l }, (_, j) => res.w[j] - res.w[l + j]);
  return { status: 'optimal', theta, l1: norm1(theta) };
}
/** Brute force: the smallest ℓ1 norm over all solutions supported on linearly independent column sets. */
export function bruteForceL1(X, y) {
  const N = X.length, l = X[0].length; let best = { l1: Infinity, theta: null };
  const rec = (start, S) => {
    if (S.length && S.length <= N) {
      const A = X.map(r => S.map(j => r[j]));
      if (rank(A) === S.length) {
        // least-squares fit on the support; keep it only if it solves Xθ = y exactly
        const At = transpose(A), coef = solve(matMul(At, A), matVec(At, y)), resid = norm2(sub(matVec(A, coef), y));
        if (resid <= 1e-9 * Math.max(1, norm2(y))) { const th = new Array(l).fill(0); S.forEach((j, i) => { th[j] = coef[i]; }); const v = norm1(th); if (v < best.l1) best = { l1: v, theta: th }; }
      }
    }
    if (S.length === N) return;
    for (let j = start; j < l; j++) rec(j + 1, [...S, j]);
  };
  rec(0, []);
  return best;
}

// ---------------------------------------------------------------- spark, rank and coherence

export const SPARK_MAX_COLUMNS = 12;
/** Smallest number of linearly dependent columns, by brute force; Infinity if all columns are independent. */
export function spark(X) {
  const l = X[0].length; if (l > SPARK_MAX_COLUMNS) throw new RangeError(`Spark by brute force needs at most ${SPARK_MAX_COLUMNS} columns.`);
  for (let k = 1; k <= l; k++) {
    let found = null;
    const rec = (start, S) => {
      if (found) return;
      if (S.length === k) { if (rank(X.map(r => S.map(j => r[j]))) < k) found = S.slice(); return; }
      for (let j = start; j < l; j++) rec(j + 1, [...S, j]);
    };
    rec(0, []);
    if (found) return { spark: k, columns: found };
  }
  return { spark: Infinity, columns: null };
}
/** Mutual coherence μ(X) = max over i ≠ j of |x_iᵀx_j|/(‖x_i‖‖x_j‖). Zero columns make it undefined (NaN). */
export function coherence(X) {
  const l = X[0].length, cols = [...Array(l).keys()].map(j => column(X, j)), ns = cols.map(norm2);
  if (ns.some(v => v === 0)) return { mu: NaN, pair: null };
  let mu = 0, pair = null;
  for (let i = 0; i < l; i++) for (let j = i + 1; j < l; j++) { const v = Math.abs(dot(cols[i], cols[j])) / (ns[i] * ns[j]); if (v > mu) { mu = v; pair = [i, j]; } }
  return { mu, pair };
}
/** Everything the explorer shows. */
export function explore(X) {
  const r = rank(X), sp = spark(X), co = coherence(X), bound = 1 + 1 / co.mu;
  return { rank: r, ...sp, mu: co.mu, pair: co.pair, sparkBound: bound, sparsityLimit: bound / 2 };
}
/** Parse a matrix typed as rows separated by newlines or semicolons. */
export function parseMatrix(text, { maxRows = 6, maxCols = SPARK_MAX_COLUMNS } = {}) {
  const rows = String(text).split(/[\n;]+/).map(r => r.trim()).filter(Boolean).map(r => r.split(/[\s,]+/).filter(Boolean).map(Number));
  if (!rows.length) throw new RangeError('Enter at least one row.');
  if (rows.length > maxRows) throw new RangeError(`At most ${maxRows} rows.`);
  const n = rows[0].length;
  if (rows.some(r => r.length !== n)) throw new RangeError('Every row needs the same number of entries.');
  if (n > maxCols) throw new RangeError(`At most ${maxCols} columns.`);
  if (rows.flat().some(v => !Number.isFinite(v))) throw new RangeError('Entries must be numbers.');
  return rows;
}
export const MATRIX_PRESETS = {
  mixed: { label: 'Mixed 3 × 5', text: '1 0 0 2 0.5\n0 1 0 -1 0.5\n0 0 1 0 1' },
  generic: { label: 'Generic 3 × 5', text: '0.8 -0.3 0.4 1.1 -0.6\n0.2 0.9 -0.7 0.3 0.5\n-0.5 0.4 0.6 -0.2 1' },
  parallel: { label: 'Two parallel columns', text: '1 2 0 0.3\n-1 -2 1 0.7\n0.5 1 1 -0.4' },
};

// ---------------------------------------------------------------- recovery experiments

/** Seeded N×ℓ matrix with independent Gaussian entries, columns scaled to unit norm. */
export function randomUnitColumns(N, l, seed) {
  const g = gaussian(seed), cols = Array.from({ length: l }, () => { const v = Array.from({ length: N }, g); return scalev(v, 1 / norm2(v)); });
  return transpose(cols);
}
/** [I, H/√N] with H the Sylvester–Hadamard matrix: N = 2^k, coherence 1/√N. */
export function spikesAndHadamard(N) {
  if (!(N >= 2) || (N & (N - 1)) !== 0) throw new RangeError('N must be a power of 2.');
  let H = [[1]]; while (H.length < N) H = [...H.map(r => [...r, ...r]), ...H.map(r => [...r, ...r.map(v => -v)])];
  return identity(N).map((r, i) => [...r, ...H[i].map(v => v / Math.sqrt(N))]);
}
/** A seeded s-sparse vector with entries of size 1 to 2 and random signs. */
export function sparseVector(l, s, seed) {
  const u = createUniform(seed >>> 0), idx = [...Array(l).keys()];
  for (let i = l - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const th = new Array(l).fill(0); idx.slice(0, s).forEach(j => { th[j] = (u() < 0.5 ? -1 : 1) * (1 + u()); }); return th;
}
/** Run basis pursuit on `trials` seeded s-sparse vectors for each s in 1..sMax. */
export function recoveryCurve(X, sMax, trials, seed) {
  const l = X[0].length, out = [];
  for (let s = 1; s <= sMax; s++) {
    let ok = 0;
    for (let t = 0; t < trials; t++) {
      const th0 = sparseVector(l, s, (seed * 7919 + s * 131 + t) >>> 0), bp = basisPursuit(X, matVec(X, th0));
      if (bp.status === 'optimal' && Math.max(...bp.theta.map((v, i) => Math.abs(v - th0[i]))) <= 1e-6) ok++;
    }
    out.push({ s, rate: ok / trials });
  }
  return out;
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** Orthonormal-design practice: given z = Xᵀy and λ, the ridge and ℓ1 estimates of one coordinate and the ℓ1 support size. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), lambda = pick(r, [0.5, 1, 1.5, 2, 3]);
  const z = Array.from({ length: 5 }, () => Math.round((2 * r() - 1) * 30) / 10), k = Math.floor(r() * 5);
  const lasso = z.map(v => soft(v, lambda / 2));
  return { z, lambda, k, answers: { ridge: z[k] / (1 + lambda), lasso: lasso[k], support: lasso.filter(v => v !== 0).length } };
}

// ---------------------------------------------------------------- practice: prompt, solution and grading (plain text, no DOM)
const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const vec = (v, d = 2) => `(${v.map(x => fmt(x, d)).join(', ')})`;
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(p) {
  return `X is orthonormal and z = Xᵀy = ${vec(p.z, 1)}, with λ = ${p.lambda}. Give the ridge estimate θ̂_${p.k + 1}, the ℓ1 estimate of the same coordinate, and the number of nonzeros in the ℓ1 estimate.`;
}
export function solutionText(p) {
  const tau = p.lambda / 2, z = p.z[p.k];
  return [`Ridge: θ̂ = z/(1 + λ) = ${fmt(z, 1)}/${fmt(1 + p.lambda, 1)} = ${fmt(p.answers.ridge, 4)}.`,
    `ℓ1: the threshold is λ/2 = ${fmt(tau, 2)}. ${Math.abs(z) <= tau ? `|z| = ${fmt(Math.abs(z), 1)} ≤ ${fmt(tau, 2)}, so the estimate is 0.` : `|z| = ${fmt(Math.abs(z), 1)} > ${fmt(tau, 2)}, so θ̂ = z ${z > 0 ? '−' : '+'} ${fmt(tau, 2)} = ${fmt(p.answers.lasso, 2)}.`}`,
    `Coordinates with |zⱼ| > ${fmt(tau, 2)} survive: ${p.answers.support} of ${p.z.length}.`];
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  { id: 'ans-ridge', label: 'Ridge coordinate' },
  { id: 'ans-lasso', label: 'ℓ1 coordinate' },
  { id: 'ans-nnz', label: 'Nonzeros in the ℓ1 estimate' },
];
/** One boolean per field: a nonempty number within 0.005 (ridge, ℓ1 coordinate) or exactly equal (nonzero count). */
export function grade(answers, raw) {
  return [[answers.ridge, 0.005], [answers.lasso, 0.005], [answers.support, 0]].map(([want, tol], i) => {
    const s = String(raw[i] ?? '').trim(), v = Number(s.replace('−', '-'));
    return s !== '' && Math.abs(v - want) <= tol;
  });
}
/** Raw answers that grade as fully correct. */
export function answerKey(p) { return [p.answers.ridge, p.answers.lasso, p.answers.support].map(String); }
