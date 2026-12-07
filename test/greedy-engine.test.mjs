import test from 'node:test';
import assert from 'node:assert/strict';
import {
  correlations, argmaxAbs, unitColumns, lsOnSupport, greedy, selectedCorrelation, thresholdStep, PRESETS, presetY, supportOf,
  trialMatrix, supportTrials, residualDecay, practiceProblem, problemText, solutionText, grade, answerKey, PRACTICE_FIELDS, TRIAL_COLUMNS,
} from '../site/visualizations/greedy-engine.js';
import { randomUnitColumns, sparseVector, gaussian } from '../site/visualizations/sparse-engine.js';

const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const mv = (A, x) => A.map(r => r.reduce((s, v, k) => s + v * x[k], 0));
const nrm = v => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
const col = (A, j) => A.map(r => r[j]);
/** Independent projection residual: Gram–Schmidt on the chosen columns, then y minus its projection. */
function projResidual(X, y, S) {
  const Q = [];
  for (const j of S) { let v = col(X, j); for (const q of Q) { const d = q.reduce((s, x, i) => s + x * v[i], 0); v = v.map((x, i) => x - d * q[i]); } const n = nrm(v); if (n > 1e-12) Q.push(v.map(x => x / n)); }
  let r = y.slice(); for (const q of Q) { const d = q.reduce((s, x, i) => s + x * r[i], 0); r = r.map((x, i) => x - d * q[i]); }
  return r;
}

test('the coherent preset: hand-computed correlations, picks and residuals', () => {
  const P = PRESETS.trap, y = presetY(P);
  assert.deepEqual([P.X.length, P.X[0].length], [3, 4]);
  // x₃ = (2, 1, 2)/3 and x₄ = (10, 13, 10)/√369; y = (1.2, 1, 0)
  [2 / 3, 1 / 3, 2 / 3].forEach((v, i) => close(P.X[i][2], v, 1e-15));
  [10, 13, 10].forEach((v, i) => close(P.X[i][3], v / Math.sqrt(369), 1e-15));
  [1.2, 1, 0].forEach((v, i) => close(y[i], v, 1e-15));
  const c = correlations(P.X, y);
  [1.2, 1, 3.4 / 3, 25 / Math.sqrt(369)].forEach((v, j) => close(c[j], v, 1e-12));
  // OMP: column 4 first (wrong), then 1, then 2; ‖r₂‖ = 10/√269 from the normal (0, 10, −13) of span{x₁, x₄}
  const omp = greedy(P.X, y, { method: 'omp' });
  assert.deepEqual(omp.steps.slice(1).map(s => s.pick + 1), [4, 1, 2]);
  close(omp.steps[1].rnorm, Math.sqrt(2.44 - 625 / 369), 1e-12);
  close(omp.steps[2].rnorm, 10 / Math.sqrt(269), 1e-12);
  close(omp.steps[3].rnorm, 0, 1e-12);
  omp.theta.forEach((v, j) => close(v, P.theta0[j], 1e-12));
  // MP: same first pick, then 1, 3, 1, 2, 3: column 1 is selected again at iteration 4
  const mp = greedy(P.X, y, { method: 'mp', maxIter: 6 });
  assert.deepEqual(mp.steps.slice(1).map(s => s.pick + 1), [4, 1, 3, 1, 2, 3]);
  assert.equal(mp.steps[4].reselect, true);
  // with s known (two iterations) OMP holds the wrong support
  assert.deepEqual(greedy(P.X, y, { method: 'omp', maxIter: 2 }).support.map(j => j + 1).sort(), [1, 4]);
  // θ₀ is the only solution with at most two nonzeros: every other support of size ≤ 2 leaves a residual
  for (const S of [[0], [1], [2], [3], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) assert.ok(nrm(projResidual(P.X, y, S)) > 0.05, S.join());
});

test('OMP: the residual is orthogonal to every selected column, no column repeats, and r = 0 within N iterations', () => {
  for (let t = 0; t < 25; t++) {
    const N = 5 + (t % 4), l = 2 * N + t % 3, X = randomUnitColumns(N, l, 300 + t), g = gaussian(400 + t), y = Array.from({ length: N }, g);
    const run = greedy(X, y, { method: 'omp' });
    assert.equal(new Set(run.support).size, run.support.length);
    assert.ok(run.support.length <= N);
    for (const st of run.steps.slice(1)) {
      close(selectedCorrelation(X, st), 0, 1e-9);
      const r = projResidual(X, y, st.support); st.r.forEach((v, i) => close(v, r[i], 1e-9));
    }
    close(run.steps.at(-1).rnorm, 0, 1e-9);
  }
});

test('lsOnSupport satisfies the normal equations and matches the projection', () => {
  const X = randomUnitColumns(6, 10, 9), y = Array.from({ length: 6 }, gaussian(10)), S = [7, 2, 4];
  const c = lsOnSupport(X, y, S), fit = mv(X.map(r => S.map(j => r[j])), c), r = projResidual(X, y, S);
  fit.forEach((v, i) => close(y[i] - v, r[i], 1e-10));
});

test('MP: energy identity, monotone residual, and agreement with OMP for orthonormal columns', () => {
  const X = randomUnitColumns(6, 14, 5), y = Array.from({ length: 6 }, gaussian(6)), run = greedy(X, y, { method: 'mp', maxIter: 40 });
  for (let k = 1; k < run.steps.length; k++) {
    const st = run.steps[k], c = st.corr[st.pick];
    close(st.rnorm ** 2, run.steps[k - 1].rnorm ** 2 - c ** 2, 1e-10);
    assert.ok(st.rnorm <= run.steps[k - 1].rnorm + 1e-12);
    close(correlations(X, st.r)[st.pick], 0, 1e-10); // r_k ⊥ the column just used
    st.r.forEach((v, i) => close(v, y[i] - mv(X, st.theta)[i], 1e-10)); // θ̂ and r stay consistent
  }
  assert.ok(run.steps.slice(1).some(s => s.reselect), 'MP selects some column again');
  // a permuted identity: orthonormal columns, so MP and OMP coincide
  const P = [[0, 0, 1, 0], [1, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0]], z = [0.5, -2, 1.5, 0.25];
  const a = greedy(P, z, { method: 'mp' }), b = greedy(P, z, { method: 'omp' });
  assert.deepEqual(a.steps.map(s => s.pick), b.steps.map(s => s.pick));
  a.steps.forEach((s, k) => close(s.rnorm, b.steps[k].rnorm, 1e-12));
});

test('selection ties go to the smallest index; stopping rules', () => {
  assert.equal(argmaxAbs([1, -1, 0.5]), 0);
  assert.equal(argmaxAbs([0.2, -3, 3]), 1);
  assert.equal(argmaxAbs([5, 1, 4], new Set([0])), 2);
  assert.equal(argmaxAbs([1], new Set([0])), -1);
  const P = PRESETS.trap, y = presetY(P);
  assert.equal(greedy(P.X, y, { method: 'mp', maxIter: 5 }).steps.length, 6);
  const run = greedy(P.X, y, { method: 'mp', maxIter: 50, tol: 0.3 });
  assert.ok(run.steps.at(-1).rnorm <= 0.3 && run.steps.at(-2).rnorm > 0.3);
  assert.equal(thresholdStep(run.steps, 0.3), run.steps.length - 1);
  assert.equal(thresholdStep(run.steps, -1), null);
});

test('invalid inputs are rejected with RangeError', () => {
  assert.throws(() => greedy([[1, 2], [0, 1]], [1, 1]), RangeError);
  assert.throws(() => greedy(PRESETS.trap.X, [1, 1, 1], { method: 'ista' }), RangeError);
  assert.throws(() => unitColumns([[1, 0], [0, 0]]), RangeError);
});

test('random trials: rates lie in [0, 1], and every 1-sparse trial succeeds when μ < 1', () => {
  const X = trialMatrix(20, 3); assert.deepEqual([X.length, X[0].length], [20, TRIAL_COLUMNS]);
  const curve = supportTrials(X, 6, 10, 3);
  assert.deepEqual(curve.map(p => p.s), [1, 2, 3, 4, 5, 6]);
  for (const p of curve) for (const k of ['omp', 'mp']) assert.ok(p[k] >= 0 && p[k] <= 1);
  assert.equal(curve[0].omp, 1); assert.equal(curve[0].mp, 1);
  // a trial counts as exact only when the selected set equals the support
  const th = sparseVector(TRIAL_COLUMNS, 3, 77), run = greedy(X, mv(X, th), { method: 'omp', maxIter: 3 });
  assert.equal(run.support.length, 3); assert.deepEqual(supportOf(th).length, 3);
});

test('residual decay: MP never increases; OMP stops at s when it finds the support', () => {
  for (let seed = 1; seed < 8; seed++) {
    const R = residualDecay({ N: 20, s: 3, seed, iters: 30 });
    for (let k = 1; k < R.mp.length; k++) assert.ok(R.mp[k] <= R.mp[k - 1] + 1e-12);
    close(R.mp[0], 1, 1e-12); close(R.omp[0], 1, 1e-12);
    if (R.ompSupport.slice().sort((a, b) => a - b).join() === R.want.join()) { assert.equal(R.omp.length - 1, 3); assert.ok(R.omp.at(-1) <= 1e-10); }
  }
});

test('practice: answers match an independent hand computation, and grading accepts the key', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const p = practiceProblem(seed), X = p.X, y = p.y, cols = [0, 1, 2, 3].map(j => col(X, j)), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    cols.forEach(c => close(nrm(c), 1, 1e-12));
    const c0 = cols.map(c => dot(c, y)), a = c0.map(Math.abs).indexOf(Math.max(...c0.map(Math.abs)));
    if (p.stage === 1) {
      assert.equal(p.answers.column, a + 1); close(p.answers.coef, c0[a], 1e-12); close(p.answers.rnorm, Math.sqrt(dot(y, y) - c0[a] ** 2), 1e-10);
    } else {
      assert.equal(p.first, a);
      const r1 = y.map((v, i) => v - c0[a] * cols[a][i]), c1 = cols.map(c => Math.abs(dot(c, r1))); c1[a] = -1;
      const b = c1.indexOf(Math.max(...c1)), g = dot(cols[a], cols[b]), u = dot(cols[a], y), v = dot(cols[b], y), det = 1 - g * g;
      const ta = (u - g * v) / det, tb = (v - g * u) / det, r2 = y.map((w, i) => w - ta * cols[a][i] - tb * cols[b][i]);
      assert.equal(p.answers.column, b + 1); close(p.answers.coef, tb, 1e-10); close(p.answers.rnorm, nrm(r2), 1e-10);
    }
    assert.ok(problemText(p).length > 40);
    assert.equal(solutionText(p).length, 3);
    assert.deepEqual(grade(p.answers, answerKey(p)), [true, true, true]);
    assert.deepEqual(grade(p.answers, ['', '', '']), [false, false, false]);
    assert.equal(grade(p.answers, [String(p.answers.column % 4 + 1), '', ''])[0], false);
    assert.equal(grade(p.answers, ['', String(p.answers.coef + 0.01), ''])[1], false);
  }
  assert.deepEqual(PRACTICE_FIELDS.map(f => f.id), ['ans-col', 'ans-coef', 'ans-res']);
  assert.ok([1, 2].every(st => Array.from({ length: 20 }, (_, i) => practiceProblem(i + 1).stage).includes(st)));
});
