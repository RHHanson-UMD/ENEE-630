import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../site/visualizations/kalman-engine.js';

const {mm, mt, madd, msub, inv2} = K.linalg;
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''}: ${a} vs ${b}`);
const closeM = (A, B, tol, msg) => A.flat().forEach((v, i) => close(v, B.flat()[i], tol * Math.max(1, Math.abs(B.flat()[i])), `${msg} [${i}]`));
const PARAMS = [{q: 0.05, r: 4, k0: 10}, {q: 1, r: 0.2, k0: 0.5}, {q: 0.001, r: 20, k0: 100}, {q: 0.3, r: 1, k0: 1}];
const F = [[1, 1], [0, 1]], Ct = [[1], [0]];

test('parameter validation throws RangeError', () => {
  for (const bad of [{q: 0, r: 1, k0: 1}, {q: 1, r: -1, k0: 1}, {q: 1, r: 1, k0: NaN}, {q: 1e5, r: 1, k0: 1}]) assert.throws(() => K.run(bad), RangeError);
  assert.throws(() => K.run({q: 1, r: 1, k0: 1, N: 1}), RangeError);
  assert.throws(() => K.run({q: 1, r: 1, k0: 1, seed: -2}), RangeError);
  assert.throws(() => K.scalarMap(1, 0, 1, 1), RangeError);
});

test('step ⑤ agrees with the full-form Riccati (F − GC)K(F − GC)ᵀ + G Q₂ Gᵀ + Q₁', () => {
  for (const p of PARAMS) for (const row of K.run({...p, N: 40, seed: 3})) {
    const G = [[row.G[0]], [row.G[1]]], GC = [[G[0][0], 0], [G[1][0], 0]], A = msub(F, GC);
    const full = madd(madd(mm(mm(A, row.Kp), mt(A)), [[G[0][0] * G[0][0] * p.r, G[0][0] * G[1][0] * p.r], [G[1][0] * G[0][0] * p.r, G[1][0] * G[1][0] * p.r]]), K.processCov(p.q));
    closeM(row.Knext, full, 1e-10, `n=${row.n}`);
    // ④ is the filtered covariance K(n,n−1) − K(n,n−1)Cᵀ S⁻¹ C K(n,n−1), computed here without F⁻¹.
    const kc = [row.Kp[0][0], row.Kp[1][0]], Kf = msub(row.Kp, [[kc[0] * kc[0] / row.S, kc[0] * kc[1] / row.S], [kc[1] * kc[0] / row.S, kc[1] * kc[1] / row.S]]);
    closeM(row.Kf, Kf, 1e-10, `K(n) n=${row.n}`);
    // Every covariance stays symmetric positive definite.
    close(row.Knext[0][1], row.Knext[1][0], 1e-9 * Math.abs(row.Knext[0][0]), 'symmetric');
    assert.ok(row.Knext[0][0] > 0 && row.Knext[0][0] * row.Knext[1][1] - row.Knext[0][1] ** 2 > 0);
    assert.ok(row.S > p.r);
  }
});

test('the steady state satisfies the discrete algebraic Riccati equation', () => {
  for (const p of PARAMS) {
    const {K: P, G} = K.steadyState(p);
    // DARE: P = F P Fᵀ − F P Cᵀ (C P Cᵀ + Q₂)⁻¹ C P Fᵀ + Q₁ (written out independently of the five steps).
    const FPC = [F[0][0] * P[0][0] + F[0][1] * P[1][0], F[1][0] * P[0][0] + F[1][1] * P[1][0]], s = P[0][0] + p.r;
    const rhs = madd(msub(mm(mm(F, P), mt(F)), [[FPC[0] * FPC[0] / s, FPC[0] * FPC[1] / s], [FPC[1] * FPC[0] / s, FPC[1] * FPC[1] / s]]), K.processCov(p.q));
    closeM(P, rhs, 1e-9, 'DARE');
    close(G[0], FPC[0] / s, 1e-9, 'steady gain'); close(G[1], FPC[1] / s, 1e-9, 'steady gain');
    // The running filter converges to it from any K(1,0).
    const rows = K.run({...p, N: 200, seed: 1});
    closeM(rows.at(-1).Knext, P, 1e-6, 'converged');
  }
  // Scalar check: a random walk (f = 1) has the fixed point (q + √(q² + 4qr))/2.
  for (const [q, r] of [[1, 1], [0.1, 5], [3, 0.2]]) {
    const k = K.scalarFixedPoint(1, q, r);
    close(k, (q + Math.sqrt(q * q + 4 * q * r)) / 2, 1e-12, 'random walk');
    close(K.scalarMap(1, q, r, k), k, 1e-12, 'fixed');
  }
  for (const f of [0.5, 0.9, 1.1]) { const k = K.scalarFixedPoint(f, 0.4, 2); close(K.scalarMap(f, 0.4, 2, k), k, 1e-12, `f=${f}`); }
});

test('Monte Carlo over seeds: the prediction error has covariance K(n,n−1) and the innovation variance C K Cᵀ + Q₂', () => {
  const p = {q: 0.3, r: 1, k0: 4}, R = 4000, N = 12, err = Array.from({length: N}, () => [[0, 0], [0, 0]]), a2 = new Array(N).fill(0);
  let ref = null;
  for (let s = 0; s < R; s++) {
    const rows = K.run({...p, N, seed: 1000 + s});
    ref ??= rows;
    rows.forEach((row, i) => {
      const e = [row.x[0] - row.xp[0], row.x[1] - row.xp[1]];
      err[i] = madd(err[i], [[e[0] * e[0], e[0] * e[1]], [e[1] * e[0], e[1] * e[1]]]);
      a2[i] += row.alpha * row.alpha;
    });
  }
  for (let i = 0; i < N; i++) {
    const Kp = ref[i].Kp, est = err[i].map(r => r.map(v => v / R));
    // Standard error of a sample variance from R Gaussian draws is about σ²√(2/R) ≈ 0.022σ²; allow 5 of them.
    for (const [a, b] of [[0, 0], [1, 1]]) close(est[a][b], Kp[a][b], 0.11 * Kp[a][b], `K(${i + 1},${i}) [${a}${b}]`);
    close(est[0][1], Kp[0][1], 0.11 * Math.sqrt(Kp[0][0] * Kp[1][1]), `K cross ${i + 1}`);
    close(a2[i] / R, ref[i].S, 0.11 * ref[i].S, `innovation variance n=${i + 1}`);
  }
});

test('innovations are white: sample ACF at lags ≥ 1 mostly within ±2/√n', () => {
  let outside = 0, total = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const rows = K.run({q: 0.05, r: 4, k0: 10, N: 200, seed});
    const z = rows.map(r => r.alpha / Math.sqrt(r.S)), acf = K.sampleAcf(z, 20);
    close(acf[0], 1, 1e-12, 'lag 0');
    for (let k = 1; k <= 20; k++) { total++; if (Math.abs(acf[k]) > 2 / Math.sqrt(z.length)) outside++; }
    // Normalized innovations have unit variance.
    const v = z.reduce((a, b) => a + b * b, 0) / z.length;
    assert.ok(v > 0.7 && v < 1.35, `variance ${v}`);
  }
  // About 5% of lags fall outside by chance; 100 lags, allow up to 12.
  assert.ok(outside <= 12, `${outside}/${total} outside`);
});

test('the run is reproducible and starts from x̂(1|𝒴₀) = 0, K(1,0) = k0·I', () => {
  const a = K.run({q: 0.1, r: 2, k0: 3, N: 10, seed: 42}), b = K.run({q: 0.1, r: 2, k0: 3, N: 10, seed: 42});
  assert.deepEqual(a, b);
  assert.deepEqual(a[0].xp, [0, 0]); assert.deepEqual(a[0].Kp, [[3, 0], [0, 3]]);
  // F is invertible (det F = 1), so step ④ is defined.
  closeM(mm(F, inv2(F)), [[1, 0], [0, 1]], 1e-15, 'F invertible');
  // The only inversion is 1 × 1: S is a number.
  assert.equal(typeof a[0].S, 'number');
});
