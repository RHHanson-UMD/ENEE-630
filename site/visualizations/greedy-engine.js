/** Greedy sparse recovery: matching pursuit (MP) and orthogonal matching pursuit (OMP). Original models for ENEE 630.
 *  Pure functions, no DOM. Matrices are arrays of rows.
 *
 *  Model: y = Xθ (+ e), X ∈ ℝ^{N×ℓ} with unit-norm columns x_j; θ₀ is the true vector and s = ‖θ₀‖₀.
 *  Both methods start from r⁽⁰⁾ = y and select j = argmax |x_jᵀ r|, ties going to the smallest index.
 *  MP adds (x_jᵀ r) to θ_j and subtracts the projection (x_jᵀ r) x_j from r; it may select a column again.
 *  OMP adds j to the support S, refits θ_S by least squares on the columns in S, and sets r = y − X_S θ_S, so r is
 *  orthogonal to every selected column; it skips columns already in S.
 */
import { transpose, matVec, matMul, dot, norm2, sub, scalev, column, solve, randomUnitColumns, sparseVector, coherence, createUniform } from './sparse-engine.js';
export { randomUnitColumns, sparseVector, coherence };

/** Correlations x_jᵀ r for every column j, that is Xᵀr. */
export const correlations = (X, r) => matVec(transpose(X), r);

/** Index of the largest |c_j| outside `skip`; ties (within 1e-12) go to the smallest index. −1 if every index is skipped. */
export function argmaxAbs(c, skip = new Set()) {
  let j = -1, best = -Infinity;
  c.forEach((v, i) => { if (!skip.has(i) && Math.abs(v) > best + 1e-12) { best = Math.abs(v); j = i; } });
  return j;
}

/** Scale every column of X to unit length. Throws on a zero column. */
export function unitColumns(X) {
  const l = X[0].length, ns = Array.from({ length: l }, (_, j) => norm2(column(X, j)));
  if (ns.some(v => !(v > 0))) throw new RangeError('Every column must be nonzero.');
  return X.map(r => r.map((v, j) => v / ns[j]));
}
const assertUnit = X => {
  for (let j = 0; j < X[0].length; j++) if (Math.abs(norm2(column(X, j)) - 1) > 1e-9) throw new RangeError('The columns of X must have unit norm.');
};

/** Least-squares coefficients on the columns in S, from the normal equations X_SᵀX_S c = X_Sᵀy. */
export function lsOnSupport(X, y, S) {
  const A = X.map(r => S.map(j => r[j])), At = transpose(A);
  return solve(matMul(At, A), matVec(At, y));
}

/**
 * Run MP or OMP from r⁽⁰⁾ = y.
 * Stopping rules: at most `maxIter` iterations (known sparsity: maxIter = s), and stop before an iteration once
 * ‖r‖ ≤ tol (residual threshold). Both also stop when every candidate correlation is 0 (to 1e-12·‖y‖).
 * Returns steps[0..K]: steps[k] is the state after k iterations (support, θ̂, r, ‖r‖) together with the correlations
 * Xᵀr⁽ᵏ⁻¹⁾ and the column jₖ that iteration k used (k ≥ 1).
 */
export function greedy(X, y, { method = 'omp', maxIter, tol = 0 } = {}) {
  if (method !== 'omp' && method !== 'mp') throw new RangeError('method must be "omp" or "mp".');
  assertUnit(X);
  const N = X.length, l = X[0].length, cap = maxIter ?? (method === 'omp' ? Math.min(N, l) : 10 * N), ny = norm2(y);
  const theta = new Array(l).fill(0), S = [];
  let r = y.slice();
  const steps = [{ k: 0, support: [], theta: theta.slice(), r: r.slice(), rnorm: norm2(r) }];
  for (let k = 1; k <= cap; k++) {
    if (norm2(r) <= tol) break;
    const c = correlations(X, r), j = argmaxAbs(c, method === 'omp' ? new Set(S) : new Set());
    if (j < 0 || Math.abs(c[j]) <= 1e-12 * (ny || 1)) break;
    const reselect = S.includes(j);
    if (method === 'mp') {
      theta[j] += c[j]; r = sub(r, scalev(column(X, j), c[j])); if (!reselect) S.push(j);
    } else {
      S.push(j); const coef = lsOnSupport(X, y, S); theta.fill(0); S.forEach((i, t) => { theta[i] = coef[t]; }); r = sub(y, matVec(X, theta));
    }
    steps.push({ k, corr: c, pick: j, reselect, support: S.slice(), theta: theta.slice(), r: r.slice(), rnorm: norm2(r) });
  }
  return { steps, theta, support: S, r };
}

/** Largest |x_jᵀ r| over the selected columns: 0 for OMP (r ⊥ span X_S), usually not for MP. */
export function selectedCorrelation(X, step) {
  if (!step.support.length) return 0;
  const c = correlations(X, step.r);
  return Math.max(...step.support.map(j => Math.abs(c[j])));
}

/** First k with ‖r⁽ᵏ⁾‖ ≤ eps, or null if none of the recorded steps gets there. */
export const thresholdStep = (steps, eps) => steps.find(s => s.rnorm <= eps)?.k ?? null;

// ---------------------------------------------------------------- step-through presets (original)

/** The coherent example: X is 3 × 4 with unit-norm columns, and θ₀ uses columns 1 and 2. Column 4 lies close to
 *  the span of columns 1 and 2, so it has the largest correlation with y and greedy selection takes it first. */
const TRAP_RAW = [[1, 0, 2, 10], [0, 1, 1, 13], [0, 0, 2, 10]];
export const PRESETS = {
  trap: { label: 'Coherent 3 × 4: a wrong first pick', X: unitColumns(TRAP_RAW), theta0: [1.2, 1, 0, 0] },
  random: { label: 'Random 8 × 16, s = 3', X: randomUnitColumns(8, 16, 2), theta0: sparseVector(16, 3, 2) },
};
export const presetY = p => matVec(p.X, p.theta0);
export const supportOf = (v, tol = 0) => v.map((x, j) => (Math.abs(x) > tol ? j : -1)).filter(j => j >= 0);

// ---------------------------------------------------------------- random trials and residual decay

export const TRIAL_COLUMNS = 40;
/** Seeded N × ℓ Gaussian matrix with unit-norm columns, the same for every trial. */
export const trialMatrix = (N, seed) => randomUnitColumns(N, TRIAL_COLUMNS, seed);
/** For s = 1..sMax: the fraction of `trials` seeded s-sparse θ₀ whose support each method finds exactly when it runs
 *  s iterations (stopping rule: known s). MP fails a trial if it selects a column twice within those s iterations. */
export function supportTrials(X, sMax, trials, seed) {
  const l = X[0].length, out = [];
  for (let s = 1; s <= sMax; s++) {
    const hit = { omp: 0, mp: 0 };
    for (let t = 0; t < trials; t++) {
      const th0 = sparseVector(l, s, (seed * 7919 + s * 131 + t) >>> 0), y = matVec(X, th0), want = supportOf(th0).join(',');
      for (const m of ['omp', 'mp']) { const S = greedy(X, y, { method: m, maxIter: s }).support.slice().sort((a, b) => a - b); if (S.join(',') === want) hit[m]++; }
    }
    out.push({ s, omp: hit.omp / trials, mp: hit.mp / trials });
  }
  return out;
}
/** ‖r⁽ᵏ⁾‖/‖y‖ for k = 0..iters for both methods on one seeded problem; OMP stops once ‖r‖ ≤ 10⁻¹⁰‖y‖. */
export function residualDecay({ N = 20, s = 4, seed = 2, iters = 30 } = {}) {
  const X = trialMatrix(N, seed), th0 = sparseVector(TRIAL_COLUMNS, s, (seed * 31 + s) >>> 0), y = matVec(X, th0), ny = norm2(y);
  const run = m => greedy(X, y, { method: m, maxIter: iters, tol: 1e-10 * ny });
  const omp = run('omp'), mp = run('mp'), want = supportOf(th0);
  return { X, theta0: th0, y, omp: omp.steps.map(st => st.rnorm / ny), mp: mp.steps.map(st => st.rnorm / ny),
    ompSupport: omp.support, mpSupport: mp.support, want, ompSteps: omp.steps, mpSteps: mp.steps };
}

// ---------------------------------------------------------------- practice: one OMP step

/** Unit-norm columns in ℝ³ with entries 0, ±0.6, ±0.8 and ±1, so every correlation is a short decimal. */
const POOL = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.6, 0.8, 0], [0.8, 0, 0.6], [0, 0.6, -0.8], [0.6, 0, -0.8], [-0.8, 0.6, 0], [0, 0.8, 0.6], [0.8, -0.6, 0]];
const parallel = (a, b) => Math.abs(Math.abs(dot(a, b)) - 1) < 1e-9;
/** Seeded problem: X (3 × 4, unit-norm columns), y with integer entries, and the OMP iteration to carry out:
 *  stage 1 from r⁽⁰⁾ = y, or stage 2 after the first pick a. Answers: the selected column (1-based), its coefficient
 *  after the least-squares refit, and the residual norm after the iteration. Margins between the two largest
 *  correlations are at least 0.1, so the choice is clear by hand; ‖r‖ ≥ 0.1 after the iteration; and at stage 2 the two
 *  columns have |x_aᵀx_j| ≥ 0.3, so the refit changes the coefficients. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), stage = seed % 2 === 1 ? 1 : 2;
  for (let attempt = 0; attempt < 500; attempt++) {
    const cols = [];
    while (cols.length < 4) { const c = POOL[Math.floor(r() * POOL.length)]; if (!cols.some(d => parallel(c, d))) cols.push(c); }
    const X = transpose(cols), y = Array.from({ length: 3 }, () => Math.floor(r() * 7) - 3);
    if (norm2(y) === 0) continue;
    const res = greedy(X, y, { method: 'omp', maxIter: stage });
    if (res.steps.length <= stage) continue;
    const margin = st => { const a = st.corr.map(Math.abs).filter((_, j) => !st.support.slice(0, -1).includes(j)).sort((p, q) => q - p); return a[0] - (a[1] ?? 0); };
    if (res.steps.slice(1).some(st => margin(st) < 0.1)) continue;
    const st = res.steps[stage];
    if (st.rnorm < 0.1) continue; // y in the span of the selected columns: too easy
    if (stage === 2 && Math.abs(dot(column(X, res.steps[1].pick), column(X, st.pick))) < 0.3) continue; // make the refit matter
    return { seed, stage, X, y, first: stage === 2 ? res.steps[1].pick : null, answers: { column: st.pick + 1, coef: st.theta[st.pick], rnorm: st.rnorm }, steps: res.steps };
  }
  throw new Error('no practice problem for this seed');
}

// ---------------------------------------------------------------- practice: prompt, solution and grading (plain text, no DOM)
const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const num = v => minus(String(Math.round(v * 100) / 100));
const vec = v => `(${v.map(num).join(', ')})`;
/** Columns of X as text, x₁ … x₄. */
export const columnsText = X => X[0].map((_, j) => `x${'₁₂₃₄'[j]} = ${vec(column(X, j))}`).join(', ');
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(p) {
  const head = `X has unit-norm columns ${columnsText(p.X)}, and y = ${vec(p.y)}.`;
  return p.stage === 1
    ? `${head} Run the first OMP iteration from r⁽⁰⁾ = y: give the selected column j, its coefficient θ̂_j, and ‖r⁽¹⁾‖.`
    : `${head} The first OMP iteration selected column ${p.first + 1}. Run the second iteration: give the selected column j, its coefficient θ̂_j after the least-squares refit on both columns, and ‖r⁽²⁾‖.`;
}
export function solutionText(p) {
  const st = p.steps[p.stage], j = st.pick, c = st.corr, prev = p.steps[p.stage - 1];
  const corrLine = `Correlations x_jᵀr${p.stage === 1 ? '⁽⁰⁾' : '⁽¹⁾'} = ${'('}${c.map(v => fmt(v, 3)).join(', ')}): the largest in absolute value${p.stage === 2 ? ` among the unselected columns (column ${p.first + 1} has correlation 0, since r⁽¹⁾ ⊥ x${'₁₂₃₄'[p.first]})` : ''} is column ${j + 1}.`;
  if (p.stage === 1) {
    return [corrLine,
      `θ̂_${j + 1} = x${'₁₂₃₄'[j]}ᵀy = ${fmt(c[j], 3)}, since the column has unit norm.`,
      `‖r⁽¹⁾‖² = ‖y‖² − (x${'₁₂₃₄'[j]}ᵀy)² = ${fmt(norm2(p.y) ** 2, 3)} − ${fmt(c[j] ** 2, 4)}, so ‖r⁽¹⁾‖ = ${fmt(st.rnorm, 4)}.`];
  }
  const a = p.first, g = dot(column(p.X, a), column(p.X, j));
  return [`After the first iteration r⁽¹⁾ = ${vec(prev.r.map(v => Math.round(v * 1e4) / 1e4))}. ${corrLine}`,
    `Refit on columns ${a + 1} and ${j + 1}: the Gram matrix is [1, ${fmt(g, 2)}; ${fmt(g, 2)}, 1] and X_Sᵀy = (${fmt(dot(column(p.X, a), p.y), 2)}, ${fmt(dot(column(p.X, j), p.y), 2)}), so θ̂_${a + 1} = ${fmt(st.theta[a], 4)} and θ̂_${j + 1} = ${fmt(st.theta[j], 4)}.`,
    `r⁽²⁾ = y − θ̂_${a + 1}x${'₁₂₃₄'[a]} − θ̂_${j + 1}x${'₁₂₃₄'[j]} = (${st.r.map(v => fmt(v, 4)).join(', ')}), so ‖r⁽²⁾‖ = ${fmt(st.rnorm, 4)}.`];
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  { id: 'ans-col', label: 'Selected column j' },
  { id: 'ans-coef', label: 'Coefficient θ̂_j' },
  { id: 'ans-res', label: 'Residual norm after the iteration' },
];
/** One boolean per field: the column exactly, the coefficient and the residual norm within 0.005. */
export function grade(answers, raw) {
  return [[answers.column, 0], [answers.coef, 0.005], [answers.rnorm, 0.005]].map(([want, tol], i) => {
    const s = String(raw[i] ?? '').trim(), v = Number(s.replace('−', '-'));
    return s !== '' && Number.isFinite(v) && Math.abs(v - want) <= tol;
  });
}
/** Raw answers that grade as fully correct. */
export function answerKey(p) { return [p.answers.column, p.answers.coef, p.answers.rnorm].map(String); }
