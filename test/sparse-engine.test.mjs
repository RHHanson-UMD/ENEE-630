import test from 'node:test';
import assert from 'node:assert/strict';
import {
  transpose, matMul, matVec, dot, norm2, norm1, sub, addv, scalev, identity, solve, rank, soft, orthonormalEstimates, ridge,
  leastSquares, randomOrthonormal, gaussian, noiseCloud, simplex, basisPursuit, bruteForceL1, spark, coherence, explore,
  parseMatrix, MATRIX_PRESETS, randomUnitColumns, spikesAndHadamard, sparseVector, recoveryCurve, practiceProblem, createUniform,
} from '../site/visualizations/sparse-engine.js';

const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const vclose = (a, b, tol = 1e-10) => a.forEach((v, i) => close(v, b[i], tol));

test('the soft threshold solves the scalar problem min (z − θ)² + λ|θ|, checked by a fine grid search', () => {
  for (const z of [-3, -1.2, -0.4, 0, 0.3, 0.75, 2.6]) for (const lam of [0, 0.5, 1.5, 3]) {
    const f = t => (z - t) ** 2 + lam * Math.abs(t);
    let best = 0, bv = Infinity; for (let i = -40000; i <= 40000; i++) { const t = i / 10000, v = f(t); if (v < bv) { bv = v; best = t; } }
    close(soft(z, lam / 2), best, 1e-4); assert.ok(f(soft(z, lam / 2)) <= bv + 1e-12);
  }
});

test('orthonormal design: LS = Xᵀy, ridge = z/(1 + λ), ℓ1 = S_{λ/2}(z), each the minimizer of its cost', () => {
  const X = randomOrthonormal(10, 6, 3), y = Array.from({ length: 10 }, gaussian(4));
  vclose(matMul(transpose(X), X).flat(), identity(6).flat(), 1e-12);
  for (const lam of [0.2, 1, 2.5]) {
    const E = orthonormalEstimates(X, y, lam);
    vclose(E.ridge, ridge(X, y, lam), 1e-10);
    vclose(E.ls, leastSquares(X, y), 1e-10);
    // ℓ1: no coordinate perturbation lowers the cost
    const cost = th => norm2(sub(y, matVec(X, th))) ** 2 + lam * norm1(th), c0 = cost(E.lasso);
    for (let j = 0; j < 6; j++) for (const d of [-1e-3, 1e-3]) { const th = E.lasso.slice(); th[j] += d; assert.ok(cost(th) >= c0 - 1e-12); }
  }
});

test('ridge matches its normal equations (XᵀX + λI)θ = Xᵀy for general X', () => {
  const g = gaussian(9);
  for (let t = 0; t < 10; t++) {
    const X = Array.from({ length: 7 }, () => Array.from({ length: 4 }, g)), y = Array.from({ length: 7 }, g), lam = 0.1 + t * 0.3, th = ridge(X, y, lam);
    const lhs = addv(matVec(matMul(transpose(X), X), th), scalev(th, lam));
    vclose(lhs, matVec(transpose(X), y), 1e-10);
  }
});

test('the simplex solves small LPs correctly', () => {
  // min −x − y  s.t. x + y + s1 = 4, x + 3y + s2 = 6  → optimum −4 along an edge
  const r = simplex([[1, 1, 1, 0], [1, 3, 0, 1]], [4, 6], [-1, -1, 0, 0]);
  assert.equal(r.status, 'optimal'); close(r.value, -4);
  assert.equal(simplex([[1, 1]], [-1], [1, 1]).status, 'infeasible');
  assert.equal(simplex([[1, -1]], [1], [-1, 0]).status, 'unbounded');
});

test('basis pursuit (LP) matches brute force over supports for small ℓ', () => {
  for (let t = 0; t < 30; t++) {
    const N = 2 + (t % 3), l = N + 1 + (t % 4), X = randomUnitColumns(N, l, 100 + t), y = Array.from({ length: N }, gaussian(200 + t));
    const bp = basisPursuit(X, y), bf = bruteForceL1(X, y);
    assert.equal(bp.status, 'optimal');
    vclose(matVec(X, bp.theta), y, 1e-9);
    close(bp.l1, bf.l1, 1e-9);
  }
});

test('spark by brute force on hand-built matrices with known spark', () => {
  assert.equal(spark([[1, 0, 1], [0, 1, 1]]).spark, 3);
  assert.equal(spark([[1, 2, 0], [2, 4, 1]]).spark, 2);
  assert.deepEqual(spark([[1, 2, 0], [2, 4, 1]]).columns, [0, 1]);
  assert.equal(spark([[0, 1], [0, 1]]).spark, 1);
  assert.equal(spark(identity(4)).spark, Infinity);
  assert.equal(spark([[1, 0, 0, 1], [0, 1, 0, 1], [0, 0, 1, 1]]).spark, 4);
  assert.equal(spark(parseMatrix(MATRIX_PRESETS.mixed.text)).spark, 3);
  assert.equal(spark(parseMatrix(MATRIX_PRESETS.parallel.text)).spark, 2);
  assert.equal(spark(parseMatrix(MATRIX_PRESETS.generic.text)).spark, 4);
});

test('spark ≥ 1 + 1/μ on seeded random matrices', () => {
  for (let t = 0; t < 40; t++) {
    const N = 2 + (t % 4), l = N + 1 + (t % 5), X = t % 2 ? randomUnitColumns(N, l, t) : Array.from({ length: N }, () => Array.from({ length: l }, () => Math.round(gaussian(t + 50)() * 2)));
    const E = explore(X.map(r => r.map(v => v || 0.5)));
    assert.ok(E.spark >= E.sparkBound - 1e-12, `t=${t}: spark ${E.spark}, bound ${E.sparkBound}`);
    assert.ok(E.rank <= Math.min(N, l));
    if (E.spark !== Infinity) assert.ok(E.spark <= E.rank + 1);
  }
  close(coherence(identity(3)).mu, 0); close(coherence(spikesAndHadamard(16)).mu, 0.25, 1e-12);
});

test('recovery is exact for every trial with s < ½(1 + 1/μ)', () => {
  for (const X of [spikesAndHadamard(16), spikesAndHadamard(8), randomUnitColumns(12, 20, 7), randomUnitColumns(20, 30, 8)]) {
    const { mu } = coherence(X), limit = (1 + 1 / mu) / 2, sOk = Math.ceil(limit) - 1;
    assert.ok(sOk >= 1, `mu ${mu}`);
    for (const p of recoveryCurve(X, sOk, 12, 3)) assert.equal(p.rate, 1, `s = ${p.s}, limit ${limit}`);
  }
  // beyond the guarantee recovery often still succeeds: the guarantee is conservative
  const X = randomUnitColumns(20, 40, 11), curve = recoveryCurve(X, 5, 10, 4), { mu } = coherence(X);
  assert.ok((1 + 1 / mu) / 2 < 3 && curve[2].rate > 0.5, JSON.stringify(curve));
});

test('noise amplification: LS spreads like 1/δ along the weak direction, ridge caps it', () => {
  const small = noiseCloud({ delta: 0.01, lambda: 0.5 }), big = noiseCloud({ delta: 1, lambda: 0.5 });
  const spread = cloud => { const m = [0, 1].map(i => cloud.reduce((s, p) => s + p[i], 0) / cloud.length); return Math.sqrt(cloud.reduce((s, p) => s + (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2, 0) / cloud.length); };
  assert.ok(spread(small.ls) > 5 * spread(big.ls));
  assert.ok(spread(small.ridge) < spread(small.ls) / 3);
  close(small.lsGain, 100); close(small.ridgeGain, 1 / 0.51);
  vclose(small.G.flat(), matMul(transpose(small.X), small.X).flat());
  // ridge is biased: its noise-free value differs from θ₀
  assert.ok(norm2(sub(small.ridgeMean, small.theta0)) > 0.1);
});

test('linear algebra helpers', () => {
  vclose(solve([[2, 1], [1, 3]], [3, 5]), [0.8, 1.4]);
  assert.throws(() => solve([[1, 2], [2, 4]], [1, 2]), RangeError);
  assert.equal(rank([[1, 2, 3], [2, 4, 6]]), 1); assert.equal(rank(identity(3)), 3);
  assert.throws(() => parseMatrix('1 2\n3'), RangeError); assert.deepEqual(parseMatrix('1, 2; 3 4'), [[1, 2], [3, 4]]);
  const th = sparseVector(10, 3, 5); assert.equal(th.filter(v => v !== 0).length, 3); assert.ok(th.every(v => v === 0 || (Math.abs(v) >= 1 && Math.abs(v) <= 2)));
  assert.throws(() => spikesAndHadamard(6), RangeError);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const p = practiceProblem(s), z = p.z[p.k], tau = p.lambda / 2;
    close(p.answers.ridge, z / (1 + p.lambda), 1e-15);
    close(p.answers.lasso, z > tau ? z - tau : z < -tau ? z + tau : 0, 1e-15);
    assert.equal(p.answers.support, p.z.filter(v => Math.abs(v) > tau).length);
  }
});
