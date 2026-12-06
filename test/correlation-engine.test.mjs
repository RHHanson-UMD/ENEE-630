import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_M, PRESETS, model, corrMatrix, structureChecks, hermitianEig, steering, alignment, numericRank, psdRange, eigenvalueFill,
  partition, ERGODIC, sampleMeanMse, realization, runningMean, monteCarloMse, practiceProblem,
} from '../site/visualizations/correlation-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const SIZES = [1, 2, 3, 5, 8, 13, 21, 32];
/** R·v − λv, computed directly in complex arithmetic. */
function residual(R, v, lam) {
  let worst = 0;
  for (let i = 0; i < R.length; i++) {
    let re = 0, im = 0;
    for (let j = 0; j < R.length; j++) { re += R[i][j][0] * v[j][0] - R[i][j][1] * v[j][1]; im += R[i][j][0] * v[j][1] + R[i][j][1] * v[j][0]; }
    worst = Math.max(worst, Math.hypot(re - lam * v[i][0], im - lam * v[i][1]));
  }
  return worst;
}

test('R is Hermitian and Toeplitz, and every eigenvalue is ≥ −1e−12, for every preset and M ≤ 32', () => {
  for (const key of Object.keys(PRESETS)) for (const M of SIZES) {
    const R = corrMatrix(model(key), M), S = structureChecks(R), E = hermitianEig(R);
    assert.ok(S.hermitianError < 1e-14 && S.toeplitzError < 1e-14, `${key} M=${M}`);
    assert.equal(E.values.length, M);
    assert.ok(E.values.every(v => v >= -1e-12), `${key} M=${M}: ${Math.min(...E.values)}`);
    // the eigenpairs really are eigenpairs, and the eigenvalues sum to the trace
    const scale = Math.max(1, ...E.values);
    E.values.forEach((lam, i) => assert.ok(residual(R, E.vectors[i], lam) < 1e-9 * scale, `${key} M=${M} pair ${i}`));
    close(E.values.reduce((s, v) => s + v, 0), M * model(key).r(0)[0], 1e-9 * M * scale, `${key} trace`);
  }
});

test('the eigen-solver agrees with a hand-computed 2 × 2 Hermitian case', () => {
  // [[2, 1 − i], [1 + i, 3]]: eigenvalues (5 ± √(1 + 8))/2 = 1 and 4
  const E = hermitianEig([[[2, 0], [1, -1]], [[1, 1], [3, 0]]]);
  close(E.values[0], 1, 1e-12); close(E.values[1], 4, 1e-12);
});

test('every eigenvalue lies in [min P, max P] for the AR and MA presets, and they spread across that interval as M grows', () => {
  for (const [key, params] of [['ar1', {}], ['ar1', { p: -0.85 }], ['ar1', { p: 0.3, s2: 2 }], ['ma1', {}], ['ma1', { b: -0.95 }], ['ma1', { b: 0.2, s2: 0.4 }]]) {
    const mod = model(key, params), { min, max } = psdRange(mod);
    for (const M of SIZES) for (const v of hermitianEig(corrMatrix(mod, M)).values) assert.ok(v >= min - 1e-9 && v <= max + 1e-9, `${key} M=${M}: ${v} outside [${min}, ${max}]`);
    const fill = eigenvalueFill(mod, 32), last = fill[31].values, w = max - min;
    const cover = m => (fill[m - 1].values[m - 1] - fill[m - 1].values[0]) / w;
    assert.ok(cover(32) > 0.6 && cover(32) > cover(8) && cover(8) > cover(2), `${key}: coverage ${cover(2)}, ${cover(8)}, ${cover(32)}`);
    assert.ok(last[0] - min < 0.05 * w, `${key}: smallest ${last[0]} vs min P ${min}`);
    // the extreme eigenvalues move outward monotonically with M (interlacing)
    for (let m = 1; m < 32; m++) { assert.ok(fill[m].values[0] <= fill[m - 1].values[0] + 1e-12); assert.ok(fill[m].values[m] >= fill[m - 1].values[m - 1] - 1e-12); }
  }
});

test('the PSD of each AR and MA preset is the transform of its r[k]', () => {
  for (const [key, params] of [['ar1', { p: 0.65 }], ['ma1', { b: 0.7 }]]) {
    const mod = model(key, params);
    for (const w of [-2.5, -0.4, 0, 1.1, 3]) { let s = mod.r(0)[0]; for (let k = 1; k < 400; k++) s += 2 * mod.r(k)[0] * Math.cos(w * k); close(mod.psd(w), s, 1e-9, `${key} ω=${w}`); }
  }
});

test('the harmonic preset has rank 1 with eigenvector parallel to e(f₀)', () => {
  for (const [f0, B] of [[0.15, 2], [-0.31, 0.7], [0.5, 1.3], [0, 1]]) for (const M of [2, 5, 16, 32]) {
    const mod = model('harmonic', { f0, B }), E = hermitianEig(corrMatrix(mod, M));
    assert.equal(numericRank(E.values), 1, `f0=${f0} M=${M}`);
    close(E.values[M - 1], M * B, 1e-9 * M * B);
    close(alignment(E.vectors[M - 1], steering(2 * Math.PI * f0, M)), 1, 1e-10, `f0=${f0} M=${M}`);
  }
});

test('harmonic plus noise: eigenvalues σ² (M − 1 times) and σ² + MB, with the top eigenvector still parallel to e(f₀)', () => {
  for (const [f0, B, s2] of [[0.15, 2, 0.5], [0.42, 0.3, 1.7]]) for (const M of [1, 4, 12, 32]) {
    const E = hermitianEig(corrMatrix(model('harmonicNoise', { f0, B, s2 }), M));
    for (let i = 0; i < M - 1; i++) close(E.values[i], s2, 1e-9 * (1 + M * B), `M=${M} i=${i}`);
    close(E.values[M - 1], s2 + M * B, 1e-9 * (1 + M * B));
    assert.equal(numericRank(E.values), M);
    close(alignment(E.vectors[M - 1], steering(2 * Math.PI * f0, M)), 1, 1e-9);
  }
});

test('white noise with mean μ: R = σ²I + μ²11ᵀ, eigenvalues σ² (M − 1 times) and σ² + Mμ²', () => {
  for (const M of [1, 3, 10]) {
    const E = hermitianEig(corrMatrix(model('whiteMean', { mu: 0.8, s2: 1.5 }), M));
    for (let i = 0; i < M - 1; i++) close(E.values[i], 1.5, 1e-10); close(E.values[M - 1], 1.5 + M * 0.64, 1e-10);
  }
  assert.equal(psdRange(model('whiteMean')).max, Infinity);
});

test('partitioning: R_{M+1} contains R_M top-left and bottom-right, and the backward ordering gives Rᵀ', () => {
  for (const key of Object.keys(PRESETS)) for (const M of [1, 3, 6]) {
    const P = partition(model(key), M), eq = (A, B) => A.forEach((row, i) => row.forEach((z, j) => { close(z[0], B[i][j][0], 1e-15); close(z[1], B[i][j][1], 1e-15); }));
    eq(P.topLeft, P.RM); eq(P.bottomRight, P.RM); eq(P.backward, P.transpose);
  }
});

test('the ergodicity MSE closed form matches a Monte-Carlo estimate (fixed seed, 20% tolerance)', () => {
  for (const kind of Object.keys(ERGODIC)) for (const N of [10, 50, 200]) {
    const exact = sampleMeanMse(ERGODIC[kind].c, N), mc = monteCarloMse(kind, N, 800, 7);
    close(mc / exact, 1, 0.2, `${kind} N=${N}: mc ${mc}, exact ${exact}`);
  }
  // decaying: MSE → 0 like 9/N (Σ c[k] = 9); offset: MSE → 0.25
  close(sampleMeanMse(ERGODIC.decaying.c, 1e5) * 1e5, 9, 0.01);
  close(sampleMeanMse(ERGODIC.offset.c, 1e5), 0.25, 1e-3);
});

test('realizations are stationary from the first sample, and running means follow the two processes', () => {
  // the first sample already has variance c[0]: estimate it across seeds
  for (const kind of Object.keys(ERGODIC)) {
    const first = Array.from({ length: 3000 }, (_, s) => realization(kind, 1, s + 1)[0]), m = first.reduce((a, b) => a + b, 0) / first.length;
    close(m, 1, 0.06, `${kind} mean`); close(first.reduce((a, b) => a + (b - m) ** 2, 0) / first.length, ERGODIC[kind].c(0), 0.1, `${kind} var`);
  }
  const rm = runningMean([1, 3, 5, 7]); assert.deepEqual(rm, [1, 2, 3, 4]);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), R = [[[P.answers.r0, 0], [P.answers.r1, 0]], [[P.answers.r1, 0], [P.answers.r0, 0]]], E = hermitianEig(R);
    close(P.answers.r0, model('ma1', { b: P.b, s2: P.s2 }).r(0)[0], 1e-12); close(P.answers.r1, model('ma1', { b: P.b, s2: P.s2 }).r(1)[0], 1e-12);
    close(E.values[0], P.answers.lmin, 1e-12); close(E.values[1], P.answers.lmax, 1e-12);
  }
});

test('parameter validation', () => {
  assert.throws(() => model('ar1', { p: 1 }), RangeError); assert.throws(() => model('ma1', { s2: 0 }), RangeError);
  assert.throws(() => model('nope'), RangeError); assert.throws(() => corrMatrix(model('ma1'), MAX_M + 1), RangeError);
  assert.throws(() => model('harmonic', { f0: 0.7 }), RangeError);
});
