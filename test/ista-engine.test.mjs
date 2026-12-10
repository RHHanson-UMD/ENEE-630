import test from 'node:test';
import assert from 'node:assert/strict';
import {
  symEigenvalues, normSq, lipschitz, muMax, cost, gradient, lambdaMax, istaStep, proxGradient, istaBound, fistaBound, kktGap,
  lassoExact, polishLasso, gaussianMatrix, rateRun, RATE, PATH, pathRun, levelCurve, deltaOfSupport, sampledDelta, exactDelta,
  ripCurve, RIP, sLog, l1Recover, polishGram, phaseGrid, PHASE, recovered, practiceProblem, problemText, solutionText, grade,
  answerKey, parseTriple, PRACTICE_FIELDS, PRACTICE_STEPS, solverStep, gdStep, quadModel, fistaWeights, GD1, f1, df1, f1Min, gd1Run,
} from '../site/visualizations/ista-engine.js';
import { basisPursuit, sparseVector } from '../site/visualizations/sparse-engine.js';

const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const T = A => A[0].map((_, j) => A.map(r => r[j]));
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const mv = (A, x) => A.map(r => r.reduce((s, v, k) => s + v * x[k], 0));
const st = (z, t) => (z > t ? z - t : z < -t ? z + t : 0);
/** Independent cost: half the squared residual plus λ times the sum of absolute values. */
const J = (X, y, lam, th) => { const r = mv(X, th).map((v, i) => y[i] - v); return r.reduce((s, v) => s + v * v, 0) / 2 + lam * th.reduce((s, v) => s + Math.abs(v), 0); };
/** Independent one-step ISTA for a cost written without ½, J′ = ‖y − Xθ‖² + λ′‖θ‖₁, with step 1/L:
 *  θ⁺ = S_{λ′/L}(θ − 2Xᵀ(Xθ − y)/L). */
const istaNoHalf = (X, y, lamP, th, L) => {
  const r = mv(X, th).map((v, i) => v - y[i]), g = T(X).map(c => 2 * c.reduce((s, v, i) => s + v * r[i], 0));
  return th.map((t, j) => st(t - g[j] / L, lamP / L));
};
/** Golden-section minimization of a unimodal one-variable function on [a, b]. */
const golden = (fn, a, b, it = 200) => {
  const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a);
  for (let i = 0; i < it; i++) { if (fn(c) < fn(d)) b = d; else a = c; c = b - g * (b - a); d = a + g * (b - a); }
  return (a + b) / 2;
};

test('symmetric eigenvalues and ‖X‖₂² agree with closed forms', () => {
  symEigenvalues([[2, 1], [1, 2]]).forEach((v, i) => close(v, [1, 3][i], 1e-13));
  symEigenvalues([[2, -1, 0], [-1, 2, -1], [0, -1, 2]]).forEach((v, i) => close(v, [2 - Math.SQRT2, 2, 2 + Math.SQRT2][i], 1e-13));
  // 2 × 2 symmetric [[a, b], [b, d]]: (a + d)/2 ± √(((a − d)/2)² + b²)
  const a = 1.7, b = -0.6, d = 0.4, m = (a + d) / 2, h = Math.hypot((a - d) / 2, b);
  symEigenvalues([[a, b], [b, d]]).forEach((v, i) => close(v, [m - h, m + h][i], 1e-13));
  // X = [1 0 1; 0 1 1]: XXᵀ = [2 1; 1 2], largest eigenvalue 3, so ∇J_LS has Lipschitz constant 3 and μ₀ = 1/3;
  // the 4 × 2 tall case uses XᵀX instead
  close(normSq([[1, 0, 1], [0, 1, 1]]), 3, 1e-13); close(lipschitz([[1, 0, 1], [0, 1, 1]]), 3, 1e-12); close(muMax([[1, 0, 1], [0, 1, 1]]), 1 / 3, 1e-13);
  close(normSq(T([[1, 0, 1], [0, 1, 1]])), 3, 1e-13);
});

test('one ISTA step: a hand-computed example and the orthonormal design', () => {
  // X = [1 0 1; 0 1 1], y = (1, 2), θ = 0, μ = 1/3, λ = 1.5: ∇J_LS = Xᵀ(−y) = (−1, −2, −3), v = (1/3, 2/3, 1), τ = μλ = 1/2
  const s = istaStep([[1, 0, 1], [0, 1, 1]], [1, 2], 1.5, [0, 0, 0], 1 / 3);
  s.grad.forEach((v, j) => close(v, [-1, -2, -3][j], 1e-14));
  s.v.forEach((v, j) => close(v, [1 / 3, 2 / 3, 1][j], 1e-14));
  close(s.tau, 0.5, 1e-15); s.theta.forEach((v, j) => close(v, [0, 1 / 6, 0.5][j], 1e-14));
  // orthonormal X (XᵀX = I): with μ = 1 one step from any θ gives the threshold λ applied to Xᵀy
  const r = 1 / Math.SQRT2, X = [[r, r], [r, -r], [0, 0]], y = [1.3, -0.4, 2], lam = 0.9, z = mv(T(X), y);
  close(muMax(X), 1, 1e-13);
  for (const th of [[0, 0], [3, -2], [-0.7, 0.2]]) istaStep(X, y, lam, th, 1).theta.forEach((v, j) => close(v, st(z[j], lam), 1e-13));
  assert.throws(() => istaStep(X, y, -1, [0, 0], 1), RangeError);
  assert.throws(() => istaStep(X, y, 1, [0, 0], 0), RangeError);
});

test('the μ-form step equals the step for a cost without ½ under λ′ = 2λ and μ = 2/L', () => {
  for (let t = 0; t < 20; t++) {
    const X = gaussianMatrix(4, 7, 300 + t), y = [0.3, -1.1, 0.8, 0.4].map((v, i) => v + 0.1 * t * (i - 1.5)), th = sparseVector(7, 3, 700 + t);
    const L = 2 * normSq(X) * (1 + 0.2 * (t % 4)), lamP = 0.3 + 0.05 * t, mu = 2 / L, lam = lamP / 2;
    const a = istaStep(X, y, lam, th, mu), b = istaNoHalf(X, y, lamP, th, L);
    a.theta.forEach((v, j) => close(v, b[j], 1e-12));
    close(a.tau, lamP / L, 1e-12);
    // the costs differ by exactly the factor 2
    close(2 * cost(X, y, lam, th), J(X, y, 0, th) * 2 + lamP * th.reduce((s, v) => s + Math.abs(v), 0), 1e-12);
  }
});

test('cost, gradient and λ_max use the cost with ½', () => {
  const X = [[1, 2, -1], [0, 1, 3]], y = [2, -1], th = [0.5, -1, 0.25];
  close(cost(X, y, 0.7, th), J(X, y, 0.7, th), 1e-13);
  // finite-difference check of ∇J_LS
  const g = gradient(X, y, th), h = 1e-6;
  g.forEach((v, j) => { const p = th.slice(), m = th.slice(); p[j] += h; m[j] -= h; close(v, (J(X, y, 0, p) - J(X, y, 0, m)) / (2 * h), 1e-6); });
  close(lambdaMax(X, y), Math.max(...mv(T(X), y).map(Math.abs)), 0);
  assert.deepEqual(lassoExact(X, y, lambdaMax(X, y) * 1.01).theta, [0, 0, 0]);
  // just below λ_max the minimizer is no longer 0
  assert.ok(lassoExact(X, y, lambdaMax(X, y) * 0.99).theta.some(v => v !== 0));
});

test('iterative solvers: gradient descent on ½‖y − Xθ‖² is the solver with Q = μXᵀ', () => {
  const X = gaussianMatrix(3, 6, 21), y = [1, -0.5, 2], mu = 0.7 * muMax(X), Q = T(X).map(r => r.map(v => mu * v));
  let th = [0.2, -0.1, 0, 0.4, 0, -0.3];
  for (let k = 0; k < 5; k++) {
    const s = solverStep(X, Q, y, th), g = gdStep(th, gradient(X, y, th), mu);
    s.x.forEach((v, j) => close(v, g[j], 1e-13));
    s.residual.forEach((v, i) => close(v, y[i] - mv(X, th)[i], 1e-13));
    th = s.x;
  }
  // a point with zero residual does not move
  const A = [[2, 1], [1, 3]], xbar = [0.4, -0.7], yb = mv(A, xbar), out = solverStep(A, [[0.1, 0], [0, 0.2]], yb, xbar);
  out.x.forEach((v, j) => close(v, xbar[j], 1e-15)); out.residual.forEach(v => close(v, 0, 1e-15));
});

test('the gradient step is the minimizer of the quadratic model (independent minimization)', () => {
  // The model is separable: minimize it one coordinate at a time by golden-section search.
  const X = gaussianMatrix(4, 5, 77), y = [0.5, -1, 1.5, 0.2], th = [0.3, -0.6, 0.1, 0.9, -0.2];
  for (const mu of [0.05, 0.3, 1.2]) {
    const g = gradient(X, y, th), Jk = cost(X, y, 0, th), step = gdStep(th, g, mu);
    const m = theta => quadModel(Jk, g, th, mu, theta), best = th.slice();
    for (let j = 0; j < th.length; j++) best[j] = golden(t => { const v = best.slice(); v[j] = t; return m(v); }, th[j] - 50, th[j] + 50);
    best.forEach((v, j) => close(v, step[j], 1e-7));
    assert.ok(m(step) <= m(th) + 1e-15);
    close(m(th), Jk, 1e-15);
  }
  // with μ ≤ 1/‖X‖₂² the model lies above J_LS; check at random points
  const mu = muMax(X), g = gradient(X, y, th), Jk = cost(X, y, 0, th);
  for (let t = 0; t < 50; t++) { const p = sparseVector(5, 5, 900 + t).map((v, j) => th[j] + v * Math.sin(t + j)); assert.ok(quadModel(Jk, g, th, mu, p) >= cost(X, y, 0, p) - 1e-12); }
});

test('the one-dimensional figure: f, its slope and the next iterate θ − μf′(θ)', () => {
  // f(θ) = log(1 + e^θ) + 0.1θ², f′(θ) = 1/(1 + e^{−θ}) + 0.2θ, written out here independently
  const f = t => Math.log(1 + Math.exp(t)) + 0.1 * t * t, fp = t => 1 / (1 + Math.exp(-t)) + 0.2 * t;
  for (const t of [-4, -1.5, 0, 0.7, 3, 4]) { close(f1(t), f(t), 1e-12); close(df1(t), fp(t), 1e-12); }
  close(f1(0), Math.LN2, 1e-15); close(df1(0), 0.5, 1e-15);
  // the curvature σ(1 − σ) + 0.2 peaks at θ = 0 with value 0.45
  const fpp = t => (fp(t + 1e-5) - fp(t - 1e-5)) / 2e-5;
  close(fpp(0), GD1.curvMax, 1e-8); for (const t of [-3, -1, 0.5, 2]) assert.ok(fpp(t) < GD1.curvMax);
  const tmin = f1Min(); close(fp(tmin), 0, 1e-12); close(tmin, -1.1775, 1e-4);
  for (const mu of [0.25, 1, 1.5, 2, 3.5]) {
    let t = GD1.start;
    for (let k = 0; k <= 6; k++) {
      const R = gd1Run(mu, k);
      close(R.theta, t, 1e-12); close(R.next, t - mu * fp(t), 1e-12); close(R.slope, fp(t), 1e-12);
      // the next iterate minimizes the model parabola (golden-section search on the model)
      close(golden(R.model, -20, 20), R.next, 1e-7); close(R.modelMin, R.model(R.next), 1e-12);
      t = t - mu * fp(t);
    }
  }
  // at μ = 1.5 one step from 3 lands at 3 − 1.5f′(3)
  close(gd1Run(1.5, 1).theta, 3 - 1.5 * fp(3), 1e-14);
  // the parabola lies above f for μ ≤ 1/0.45 (every k shown), and cuts below it at the large steps the page suggests
  for (const mu of [0.25, 1, 1.5, 2, 2.2]) for (let k = 0; k <= GD1.maxSteps; k += 5) assert.equal(gd1Run(mu, k).above, true, `μ = ${mu}, k = ${k}`);
  assert.equal(gd1Run(3, 0).above, false); assert.equal(gd1Run(4, 0).above, false);
  // with μ ≤ 1/0.45 f never rises
  for (const mu of [0.5, 2]) { const its = gd1Run(mu, GD1.maxSteps).iterates; its.slice(1).forEach((v, i) => assert.ok(f(v) <= f(its[i]) + 1e-15)); }
  assert.throws(() => gd1Run(0, 1), RangeError); assert.throws(() => gd1Run(1, GD1.maxSteps + 1), RangeError); assert.throws(() => gd1Run(1, 0.5), RangeError);
});

test('FISTA weights: t₂ = (1 + √5)/2, t₃ ≈ 2.194, momentum 0 then ≈ 0.2818', () => {
  const { t, beta } = fistaWeights(3);
  close(t[0], 1, 0); close(t[1], (1 + Math.sqrt(5)) / 2, 1e-15);
  const t3 = (1 + Math.sqrt(1 + 4 * ((1 + Math.sqrt(5)) / 2) ** 2)) / 2; close(t[2], t3, 1e-15); close(t3, 2.1935, 1e-4);
  close(beta[0], 0, 0); close(beta[1], ((1 + Math.sqrt(5)) / 2 - 1) / t3, 1e-15); close(beta[1], 0.2818, 1e-4);
  fistaWeights(50).t.forEach((v, k) => assert.ok(v >= (k + 2) / 2 - 1e-12, `t_${k + 1} ≥ (k + 1)/2`));
});

test('ISTA descends, FISTA need not, and both stay within the stated bounds', () => {
  for (let t = 0; t < 12; t++) {
    const X = gaussianMatrix(5, 8, 40 + t), th0 = sparseVector(8, 2, 60 + t), y = mv(X, th0).map((v, i) => v + 0.1 * Math.sin(i + t));
    const lam = 0.3 * lambdaMax(X, y), mu = muMax(X), ex = lassoExact(X, y, lam), d2 = ex.theta.reduce((s, v) => s + v * v, 0);
    assert.ok(kktGap(X, y, lam, ex.theta) < 1e-9);
    const ista = proxGradient(X, y, lam, { method: 'ista', mu, iters: 150 }), fista = proxGradient(X, y, lam, { method: 'fista', mu, iters: 150 });
    for (let k = 1; k <= 150; k++) {
      // the bounds written out in μ: ‖θ⁽⁰⁾ − θ̂‖²/(2μk) and 2‖θ⁽⁰⁾ − θ̂‖²/(μ(k + 1)²), with θ⁽⁰⁾ = 0
      close(istaBound(mu, d2, k), d2 / (2 * mu * k), 1e-12 * d2 / mu); close(fistaBound(mu, d2, k), 2 * d2 / (mu * (k + 1) ** 2), 1e-12 * d2 / mu);
      assert.ok(ista.costs[k] <= ista.costs[k - 1] + 1e-12, `ISTA descent at ${k}`);
      assert.ok(ista.costs[k] - ex.J <= d2 / (2 * mu * k) + 1e-12, `ISTA bound at ${k}`);
      assert.ok(fista.costs[k] - ex.J <= 2 * d2 / (mu * (k + 1) ** 2) + 1e-12, `FISTA bound at ${k}`);
      assert.ok(ista.costs[k] >= ex.J - 1e-12 && fista.costs[k] >= ex.J - 1e-12);
    }
    // the exact minimizer is a fixed point of the ISTA map
    istaStep(X, y, lam, ex.theta, mu).theta.forEach((v, j) => close(v, ex.theta[j], 1e-10));
    // and polishing a converged FISTA iterate recovers it
    polishLasso(X, y, lam, proxGradient(X, y, lam, { method: 'fista', mu, iters: 2000 }).theta).forEach((v, j) => close(v, ex.theta[j], 1e-9));
  }
  assert.throws(() => proxGradient([[1]], [1], 1, { method: 'gd', mu: 0.5 }), RangeError);
});

test('the default convergence problem: bounds hold, ISTA is monotone and FISTA is not', () => {
  const R = rateRun({});
  assert.equal(R.X.length, RATE.N); assert.equal(R.X[0].length, RATE.l); assert.equal(R.theta0.filter(v => v !== 0).length, RATE.s);
  assert.ok(R.polished); assert.equal(R.boundsHold, true); assert.equal(R.istaMonotone, true); assert.equal(R.fistaMonotone, false);
  assert.ok(R.ista.every(v => v >= 0) && R.fista.every(v => v >= 0));
  assert.ok(R.fistaReach < R.istaReach, `${R.fistaReach} < ${R.istaReach}`);
  close(R.tau, R.mu0 * R.lambda, 1e-15); close(R.mu0, 1 / normSq(R.X), 1e-15);
  assert.ok(kktGap(R.X, R.y, R.lambda, R.thetaHat) < 1e-8);
  const Z = rateRun({ lamFrac: 1 }); assert.equal(Z.nnz, 0); close(Z.Jstar, R.y.reduce((s, v) => s + v * v, 0) / 2, 1e-9);
  assert.equal(rateRun({ stepMul: 1.2 }).boundsHold, null);
  assert.throws(() => rateRun({ lamFrac: 0 }), RangeError); assert.throws(() => rateRun({ stepMul: 2 }), RangeError);
});

test('the two-dimensional problem: a single minimizer, computed by hand at λ = 0.5', () => {
  const { X, y } = PATH, G = mm(T(X), X);
  assert.ok(G[0][0] * G[1][1] - G[0][1] ** 2 > 0.5, 'independent columns');
  // θ̂₂ = 0 and θ̂₁ = (x₁ᵀy − λ)/‖x₁‖² = (2.16 − 0.5)/1.4; the second optimality condition holds with room to spare
  const P = pathRun({ lambda: 0.5 }), t1 = (2.16 - 0.5) / 1.4;
  close(P.thetaHat[0], t1, 1e-12); assert.equal(P.thetaHat[1], 0);
  const r = y.map((v, i) => v - X[i][0] * t1), c2 = X.reduce((s, row, i) => s + row[1] * r[i], 0);
  close(c2, -0.028, 1e-12); assert.ok(Math.abs(c2) < 0.5);
  close(lambdaMax(X, y), 2.16, 1e-12);
  // μ₀ = 1/λ_max(XᵀX) from the 2 × 2 closed form, and τ = μλ
  const a = G[0][0], d = G[1][1], b = G[0][1], top = (a + d) / 2 + Math.hypot((a - d) / 2, b);
  close(P.mu0, 1 / top, 1e-13); close(P.tau, 0.5 / top, 1e-13);
  // ISTA reaches θ̂ within the 30 iterations shown, and the first iterate is one hand-checkable step
  P.iterates[30].forEach((v, j) => close(v, P.thetaHat[j], 1e-9));
  const s1 = istaStep(X, y, 0.5, PATH.start, P.mu); P.iterates[1].forEach((v, j) => close(v, s1.theta[j], 1e-14));
  // level curves surround θ̂ at the requested level
  for (const [a2, b2] of levelCurve(X, y, 0.5, P.thetaHat, P.Jstar + 0.25, 24)) close(J(X, y, 0.5, [a2, b2]), P.Jstar + 0.25, 1e-9);
  // FISTA reaches it too
  pathRun({ lambda: 0.5, method: 'fista' }).iterates[30].forEach((v, j) => close(v, P.thetaHat[j], 1e-6));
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
    const X = gaussianMatrix(N, 30, 900 + N), Xt = T(X), G = mm(Xt, X), mu = muMax(X);
    for (const s of [1, 3, 5, 7]) for (let t = 0; t < 3; t++) {
      const th0 = sparseVector(30, s, 5000 + N * 50 + s * 7 + t), y = mv(X, th0), b = mv(Xt, y);
      const f = l1Recover(G, b, mu, N), bp = basisPursuit(X, y);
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
    const p = practiceProblem(seed), { X, y, theta, mu, lambda, tau } = p;
    // ‖X‖₂² from the 2 × 2 matrix XXᵀ in closed form; μ is the largest listed step ≤ 1/‖X‖₂²
    const a = X[0].reduce((s, v) => s + v * v, 0), d = X[1].reduce((s, v) => s + v * v, 0), b = X[0].reduce((s, v, j) => s + v * X[1][j], 0);
    const n2 = (a + d) / 2 + Math.hypot((a - d) / 2, b);
    assert.ok(mu <= 1 / n2 + 1e-12); close(p.mu0, 1 / n2, 1e-9); close(mu * lambda, tau, 1e-12);
    assert.ok(PRACTICE_STEPS.includes(mu)); assert.ok(PRACTICE_STEPS.filter(m => m > mu).every(m => m > 1 / n2 + 1e-12));
    const res = [0, 1].map(i => X[i].reduce((s, v, j) => s + v * theta[j], 0) - y[i]);
    const g = [0, 1, 2].map(j => X[0][j] * res[0] + X[1][j] * res[1]), v = theta.map((t, j) => t - mu * g[j]), nx = v.map(z => st(z, tau));
    p.answers.grad.forEach((w, j) => close(w, g[j], 1e-12)); p.answers.v.forEach((w, j) => close(w, v[j], 1e-12)); p.answers.next.forEach((w, j) => close(w, nx[j], 1e-12));
    assert.ok(v.every(z => Math.abs(Math.abs(z) - tau) >= 0.05 - 1e-12));
    const zeros = nx.filter(z => z === 0).length; assert.ok(zeros >= 1 && zeros <= 2);
    assert.deepEqual(grade(p.answers, answerKey(p)), [true, true, true]);
    const off = answerKey(p).map(s => s.replace(/^[^,]+/, m => String(Number(m) + 0.1)));
    assert.deepEqual(grade(p.answers, off), [false, false, false]);
    assert.ok(problemText(p).includes(`μ = ${String(mu)}`)); assert.ok(problemText(p).includes('½‖y − Xθ‖²')); assert.equal(solutionText(p).length, 3);
  }
  assert.deepEqual(parseTriple('(−1.5, 0, 2)'), [-1.5, 0, 2]); assert.deepEqual(parseTriple('1 2 3'), [1, 2, 3]);
  assert.equal(parseTriple('1, 2'), null); assert.equal(parseTriple('a, b, c'), null);
  assert.deepEqual(grade(practiceProblem(1).answers, ['', '', '']), [false, false, false]);
  assert.equal(PRACTICE_FIELDS.length, 3);
});

test('a positive penalty can retain every coefficient and shrink a noiseless fit', () => {
  const design = [[1, 0], [0, 1]];
  const observed = [4, -7];
  const result = istaStep(design, observed, 2, [0, 0], 1);
  assert.deepEqual(result.theta, [2, -5]);
  assert.ok(J(design, observed, 2, result.theta) < J(design, observed, 2, observed));
});

test('a wide noiseless design (N = 3, ℓ = 6): ISTA converges to a minimizer with at most N nonzeros', () => {
  const N = 3, l = 6, X = gaussianMatrix(N, l, 7), th0 = [1.2, -0.8, 0.5, 0.9, -1.1, 0.4];
  const y = mv(X, th0);
  // Every entry of the true vector is nonzero, and the data are noiseless.
  assert.ok(th0.every(v => v !== 0));
  const lam = 0.05 * Math.max(...mv(T(X), y).map(Math.abs));
  // Step μ = 1/‖X‖₂²: ‖X‖₂² is the largest eigenvalue of the 3 × 3 matrix of row inner products, found here by power iteration.
  const G = mm(X, T(X)); let u = [1, 1, 1];
  for (let i = 0; i < 500; i++) { const w = mv(G, u), n = Math.hypot(...w); u = w.map(v => v / n); }
  const mu = 1 / mv(G, u).reduce((s, v, i) => s + v * u[i], 0);
  close(mu, muMax(X), 1e-9);
  let theta = new Array(l).fill(0), diff = Infinity, k = 0;
  while (diff >= 1e-12 && k < 100000) {
    const next = istaStep(X, y, lam, theta, mu).theta;
    diff = Math.max(...next.map((v, j) => Math.abs(v - theta[j]))); theta = next; k++;
  }
  assert.ok(diff < 1e-12, `successive iterates still differ by ${diff} after ${k} steps`);
  const support = theta.map((v, j) => (Math.abs(v) > 1e-8 ? j : -1)).filter(j => j >= 0);
  assert.ok(support.length >= 1 && support.length <= N, `support size ${support.length}`);
  // Optimality, computed here: c = Xᵀ(y − Xθ) equals λ·sign θⱼ on the support and is below λ off it.
  const c = mv(T(X), mv(X, theta).map((v, i) => y[i] - v));
  for (let j = 0; j < l; j++) {
    if (support.includes(j)) close(c[j], lam * Math.sign(theta[j]), 1e-9);
    else assert.ok(Math.abs(c[j]) < lam - 1e-6, `column ${j}: |c| = ${Math.abs(c[j])}, λ = ${lam}`);
  }
  // Uniqueness: the columns where |c| = λ (here the support) are linearly independent.
  const XS = X.map(r => support.map(j => r[j])), GS = mm(T(XS), XS);
  const det = GS.length === 1 ? GS[0][0] : GS.length === 2 ? GS[0][0] * GS[1][1] - GS[0][1] * GS[1][0]
    : GS[0][0] * (GS[1][1] * GS[2][2] - GS[1][2] * GS[2][1]) - GS[0][1] * (GS[1][0] * GS[2][2] - GS[1][2] * GS[2][0]) + GS[0][2] * (GS[1][0] * GS[2][1] - GS[1][1] * GS[2][0]);
  assert.ok(det > 1e-6, `Gram determinant ${det}`);
  // The penalized fit leaves a residual and costs less than the true vector, although y = Xθ₀ exactly.
  assert.ok(Math.hypot(...mv(X, theta).map((v, i) => y[i] - v)) > 1e-3);
  assert.ok(J(X, y, lam, theta) < J(X, y, lam, th0));
});
