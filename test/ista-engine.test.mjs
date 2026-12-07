import test from 'node:test';
import assert from 'node:assert/strict';
import {
  symEigenvalues, normSq, lipschitz, cost, gradient, lambdaMax, istaStep, proxGradient, istaBound, fistaBound, kktGap,
  lassoExact, polishLasso, gaussianMatrix, rateRun, RATE, PATH, pathRun, levelCurve, deltaOfSupport, sampledDelta, exactDelta,
  ripCurve, RIP, sLog, l1Recover, polishGram, phaseGrid, PHASE, recovered, practiceProblem, problemText, solutionText, grade,
  answerKey, parseTriple, PRACTICE_FIELDS,
} from '../site/visualizations/ista-engine.js';
import { basisPursuit, sparseVector } from '../site/visualizations/sparse-engine.js';

const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const T = A => A[0].map((_, j) => A.map(r => r[j]));
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const mv = (A, x) => A.map(r => r.reduce((s, v, k) => s + v * x[k], 0));
const st = (z, t) => (z > t ? z - t : z < -t ? z + t : 0);
/** Independent cost with no ½: squared residual plus λ times the sum of absolute values. */
const J = (X, y, lam, th) => { const r = mv(X, th).map((v, i) => y[i] - v); return r.reduce((s, v) => s + v * v, 0) + lam * th.reduce((s, v) => s + Math.abs(v), 0); };

test('symmetric eigenvalues and ‖X‖₂² agree with closed forms', () => {
  symEigenvalues([[2, 1], [1, 2]]).forEach((v, i) => close(v, [1, 3][i], 1e-13));
  symEigenvalues([[2, -1, 0], [-1, 2, -1], [0, -1, 2]]).forEach((v, i) => close(v, [2 - Math.SQRT2, 2, 2 + Math.SQRT2][i], 1e-13));
  // 2 × 2 symmetric [[a, b], [b, d]]: (a + d)/2 ± √(((a − d)/2)² + b²)
  const a = 1.7, b = -0.6, d = 0.4, m = (a + d) / 2, h = Math.hypot((a - d) / 2, b);
  symEigenvalues([[a, b], [b, d]]).forEach((v, i) => close(v, [m - h, m + h][i], 1e-13));
  // X = [1 0 1; 0 1 1]: XXᵀ = [2 1; 1 2], largest eigenvalue 3, so L = 6; the 4 × 2 tall case uses XᵀX instead
  close(normSq([[1, 0, 1], [0, 1, 1]]), 3, 1e-13); close(lipschitz([[1, 0, 1], [0, 1, 1]]), 6, 1e-12);
  close(normSq(T([[1, 0, 1], [0, 1, 1]])), 3, 1e-13);
});

test('one ISTA step: a hand-computed example and the orthonormal design', () => {
  // X = [1 0 1; 0 1 1], y = (1, 2), θ = 0, L = 6, λ = 3: ∇f = 2Xᵀ(−y) = (−2, −4, −6), v = (1/3, 2/3, 1), τ = 1/2
  const s = istaStep([[1, 0, 1], [0, 1, 1]], [1, 2], 3, [0, 0, 0], 6);
  s.grad.forEach((v, j) => close(v, [-2, -4, -6][j], 1e-14));
  s.v.forEach((v, j) => close(v, [1 / 3, 2 / 3, 1][j], 1e-14));
  close(s.tau, 0.5, 0); s.theta.forEach((v, j) => close(v, [0, 1 / 6, 0.5][j], 1e-14));
  // orthonormal X (XᵀX = I): with L = 2 one step from any θ gives the threshold λ/2 applied to Xᵀy
  const r = 1 / Math.SQRT2, X = [[r, r], [r, -r], [0, 0]], y = [1.3, -0.4, 2], lam = 0.9, z = mv(T(X), y);
  close(lipschitz(X), 2, 1e-13);
  for (const th of [[0, 0], [3, -2], [-0.7, 0.2]]) istaStep(X, y, lam, th, 2).theta.forEach((v, j) => close(v, st(z[j], lam / 2), 1e-13));
  assert.throws(() => istaStep(X, y, -1, [0, 0], 2), RangeError);
  assert.throws(() => istaStep(X, y, 1, [0, 0], 0), RangeError);
});

test('cost, gradient and λ_max use the cost with no ½', () => {
  const X = [[1, 2, -1], [0, 1, 3]], y = [2, -1], th = [0.5, -1, 0.25];
  close(cost(X, y, 0.7, th), J(X, y, 0.7, th), 1e-13);
  // finite-difference check of ∇f
  const g = gradient(X, y, th), h = 1e-6;
  g.forEach((v, j) => { const p = th.slice(), m = th.slice(); p[j] += h; m[j] -= h; close(v, (J(X, y, 0, p) - J(X, y, 0, m)) / (2 * h), 1e-6); });
  close(lambdaMax(X, y), 2 * Math.max(...mv(T(X), y).map(Math.abs)), 0);
  assert.deepEqual(lassoExact(X, y, lambdaMax(X, y) * 1.01).theta, [0, 0, 0]);
});

test('ISTA descends, FISTA need not, and both stay within the stated bounds', () => {
  for (let t = 0; t < 12; t++) {
    const X = gaussianMatrix(5, 8, 40 + t), th0 = sparseVector(8, 2, 60 + t), y = mv(X, th0).map((v, i) => v + 0.1 * Math.sin(i + t));
    const lam = 0.3 * lambdaMax(X, y), L = lipschitz(X), ex = lassoExact(X, y, lam), d2 = ex.theta.reduce((s, v) => s + v * v, 0);
    assert.ok(kktGap(X, y, lam, ex.theta) < 1e-9);
    const ista = proxGradient(X, y, lam, { method: 'ista', L, iters: 150 }), fista = proxGradient(X, y, lam, { method: 'fista', L, iters: 150 });
    for (let k = 1; k <= 150; k++) {
      assert.ok(ista.costs[k] <= ista.costs[k - 1] + 1e-12, `ISTA descent at ${k}`);
      assert.ok(ista.costs[k] - ex.J <= istaBound(L, d2, k) + 1e-12, `ISTA bound at ${k}`);
      assert.ok(fista.costs[k] - ex.J <= fistaBound(L, d2, k) + 1e-12, `FISTA bound at ${k}`);
      assert.ok(ista.costs[k] >= ex.J - 1e-12 && fista.costs[k] >= ex.J - 1e-12);
    }
    // the exact minimizer is a fixed point of the ISTA map
    istaStep(X, y, lam, ex.theta, L).theta.forEach((v, j) => close(v, ex.theta[j], 1e-10));
    // and polishing a converged FISTA iterate recovers it
    polishLasso(X, y, lam, proxGradient(X, y, lam, { method: 'fista', L, iters: 2000 }).theta).forEach((v, j) => close(v, ex.theta[j], 1e-9));
  }
  assert.throws(() => proxGradient([[1]], [1], 1, { method: 'gd', L: 2 }), RangeError);
});

test('the default convergence problem: bounds hold, ISTA is monotone and FISTA is not', () => {
  const R = rateRun({});
  assert.equal(R.X.length, RATE.N); assert.equal(R.X[0].length, RATE.l); assert.equal(R.theta0.filter(v => v !== 0).length, RATE.s);
  assert.ok(R.polished); assert.equal(R.boundsHold, true); assert.equal(R.istaMonotone, true); assert.equal(R.fistaMonotone, false);
  assert.ok(R.ista.every(v => v >= 0) && R.fista.every(v => v >= 0));
  assert.ok(R.fistaReach < R.istaReach, `${R.fistaReach} < ${R.istaReach}`);
  close(R.tau, R.lambda / R.L0, 1e-15);
  assert.ok(kktGap(R.X, R.y, R.lambda, R.thetaHat) < 1e-8);
  const Z = rateRun({ lamFrac: 1 }); assert.equal(Z.nnz, 0); close(Z.Jstar, R.y.reduce((s, v) => s + v * v, 0), 1e-9);
  assert.equal(rateRun({ stepMul: 1.2 }).boundsHold, null);
  assert.throws(() => rateRun({ lamFrac: 0 }), RangeError); assert.throws(() => rateRun({ stepMul: 2 }), RangeError);
});

test('the two-dimensional problem: a single minimizer, computed by hand at λ = 1', () => {
  const { X, y } = PATH, G = mm(T(X), X);
  assert.ok(G[0][0] * G[1][1] - G[0][1] ** 2 > 0.5, 'independent columns');
  // θ̂₂ = 0 and θ̂₁ = (x₁ᵀy − λ/2)/‖x₁‖² = (2.16 − 0.5)/1.4; the second optimality condition holds with room to spare
  const P = pathRun({ lambda: 1 }), t1 = (2.16 - 0.5) / 1.4;
  close(P.thetaHat[0], t1, 1e-12); assert.equal(P.thetaHat[1], 0);
  const r = y.map((v, i) => v - X[i][0] * t1), c2 = 2 * X.reduce((s, row, i) => s + row[1] * r[i], 0);
  close(c2, -0.056, 1e-12); assert.ok(Math.abs(c2) < 1);
  close(lambdaMax(X, y), 4.32, 1e-12);
  // ISTA reaches θ̂ within the 30 iterations shown, and the first iterate is one hand-checkable step
  P.iterates[30].forEach((v, j) => close(v, P.thetaHat[j], 1e-9));
  const s1 = istaStep(X, y, 1, PATH.start, P.L); P.iterates[1].forEach((v, j) => close(v, s1.theta[j], 1e-14));
  // level curves surround θ̂ at the requested level
  for (const [a, b] of levelCurve(X, y, 1, P.thetaHat, P.Jstar + 0.5, 24)) close(J(X, y, 1, [a, b]), P.Jstar + 0.5, 1e-9);
  // FISTA reaches it too
  pathRun({ lambda: 1, method: 'fista' }).iterates[30].forEach((v, j) => close(v, P.thetaHat[j], 1e-6));
});

test('restricted-isometry constants: one support, exact enumeration and sampled lower bounds', () => {
  // columns e₁ and (e₁ + e₂)/√2: Gram eigenvalues 1 ± 1/√2, so δ = 1/√2
  const r = 1 / Math.SQRT2;
  close(deltaOfSupport([[1, r], [0, r], [0, 0]], [0, 1]), r, 1e-13);
  close(deltaOfSupport([[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 2]), 0, 1e-15);
  // a scaled identity: every support has Gram 4I, so δ = 3
  close(exactDelta([[2, 0, 0], [0, 2, 0], [0, 0, 2]], 2), 3, 1e-13);
  const X = gaussianMatrix(6, 9, 5);
  for (const k of [1, 2, 3]) {
    const ex = exactDelta(X, k);
    assert.ok(sampledDelta(X, k, 15, 3) <= ex + 1e-12, `sample ≤ exact for k = ${k}`);
    close(sampledDelta(X, k, 3000, 4), ex, 1e-12); // enough samples hit the worst support of these small sets
  }
  // more columns than rows in a support: the Gram matrix is singular, so δ ≥ 1
  assert.ok(sampledDelta(gaussianMatrix(3, 10, 2), 4, 5, 1) >= 1 - 1e-12);
  const C = ripCurve({ s: 2, trials: 100, seed: 1 });
  assert.deepEqual(C.map(p => p.N), RIP.Ns); assert.equal(RIP.Ns[0], 10); assert.equal(RIP.Ns.at(-1), 100);
  assert.ok(C.every(p => p.d2s >= RIP.threshold), 'the default sampled δ_2s stays above √2 − 1');
  close(RIP.threshold, Math.SQRT2 - 1, 0);
  close(sLog(4, 100), 4 * Math.log(25), 1e-14);
  assert.throws(() => ripCurve({ s: 0 }), RangeError); assert.throws(() => ripCurve({ trials: 0 }), RangeError);
});

test('ℓ1 recovery by FISTA agrees with basis pursuit by the simplex method', () => {
  let agree = 0, total = 0;
  for (const N of [8, 14, 20, 26]) {
    const X = gaussianMatrix(N, 30, 900 + N), Xt = T(X), G = mm(Xt, X), L = lipschitz(X);
    for (const s of [1, 3, 5, 7]) for (let t = 0; t < 3; t++) {
      const th0 = sparseVector(30, s, 5000 + N * 50 + s * 7 + t), y = mv(X, th0), b = mv(Xt, y);
      const f = l1Recover(G, b, L, N), bp = basisPursuit(X, y);
      const okF = recovered(f.theta, th0), okB = bp.status === 'optimal' && recovered(bp.theta, th0);
      total++; if (okF === okB) agree++;
      if (f.exact) assert.ok(polishGram(G, b, f.lambda, f.theta, N), 'an exact finish satisfies the optimality conditions');
    }
  }
  assert.ok(agree >= total - 1, `${agree} of ${total}`);
});

test('the recovery grid: shape, range and the easy corner', () => {
  const G = phaseGrid({ trials: 3, seed: 2 });
  assert.equal(G.rows.length, PHASE.ss.length); assert.ok(G.rows.every(r => r.length === PHASE.Ns.length));
  assert.ok(G.rows.flat().every(v => v >= 0 && v <= 1 && Number.isInteger(v * 3)));
  assert.equal(G.rows[0].at(-1), 1, 's = 1 with N = 34 rows');
  assert.equal(G.rows.at(-1)[0], 0, 's = 10 with N = 6 rows');
  assert.ok(G.meanIters > 0);
  assert.throws(() => phaseGrid({ trials: 0 }), RangeError);
});

test('practice: independent ISTA step, clear threshold margins, grading', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const p = practiceProblem(seed), { X, y, theta, L, lambda, tau } = p;
    // ‖X‖₂² from the 2 × 2 matrix XXᵀ in closed form; L is a listed round number ≥ 2‖X‖₂²
    const a = X[0].reduce((s, v) => s + v * v, 0), d = X[1].reduce((s, v) => s + v * v, 0), b = X[0].reduce((s, v, j) => s + v * X[1][j], 0);
    const L0 = 2 * ((a + d) / 2 + Math.hypot((a - d) / 2, b));
    assert.ok(L >= L0 - 1e-12); close(p.L0, L0, 1e-9); close(lambda / L, tau, 1e-15);
    const res = [0, 1].map(i => X[i].reduce((s, v, j) => s + v * theta[j], 0) - y[i]);
    const g = [0, 1, 2].map(j => 2 * (X[0][j] * res[0] + X[1][j] * res[1])), v = theta.map((t, j) => t - g[j] / L), nx = v.map(z => st(z, tau));
    p.answers.grad.forEach((w, j) => close(w, g[j], 1e-12)); p.answers.v.forEach((w, j) => close(w, v[j], 1e-12)); p.answers.next.forEach((w, j) => close(w, nx[j], 1e-12));
    assert.ok(v.every(z => Math.abs(Math.abs(z) - tau) >= 0.05));
    const zeros = nx.filter(z => z === 0).length; assert.ok(zeros >= 1 && zeros <= 2);
    assert.deepEqual(grade(p.answers, answerKey(p)), [true, true, true]);
    const off = answerKey(p).map(s => s.replace(/^[^,]+/, m => String(Number(m) + 0.1)));
    assert.deepEqual(grade(p.answers, off), [false, false, false]);
    assert.ok(problemText(p).includes(`L = ${String(L)}`)); assert.equal(solutionText(p).length, 3);
  }
  assert.deepEqual(parseTriple('(−1.5, 0, 2)'), [-1.5, 0, 2]); assert.deepEqual(parseTriple('1 2 3'), [1, 2, 3]);
  assert.equal(parseTriple('1, 2'), null); assert.equal(parseTriple('a, b, c'), null);
  assert.deepEqual(grade(practiceProblem(1).answers, ['', '', '']), [false, false, false]);
  assert.equal(PRACTICE_FIELDS.length, 3);
});
