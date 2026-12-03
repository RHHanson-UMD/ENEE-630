import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateModel, trueAcf, truePsd, generate, acfEstimate, expectedEstimate, correlogram, periodogram,
  toeplitz, symmetricEigenvalues, ensembleStats, analyze, parseSequence, practiceProblem, checkNumeric, derivationSteps, LIMITS,
} from '../site/visualizations/acf-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a} (tol ${tol})`);

test('hand-computed estimates for x = [1, 2, 3]', () => {
  // biased: r[0] = (1+4+9)/3, r[1] = (2*1 + 3*2)/3, r[2] = (3*1)/3
  assert.deepEqual(acfEstimate([1, 2, 3], 'biased').map(v => +v.toFixed(12)), [14 / 3, 8 / 3, 1].map(v => +v.toFixed(12)));
  // unbiased divides the same sums by N - k = 3, 2, 1
  assert.deepEqual(acfEstimate([1, 2, 3], 'unbiased').map(v => +v.toFixed(12)), [14 / 3, 4, 3].map(v => +v.toFixed(12)));
  assert.deepEqual(acfEstimate([1, 2, 3], 'biased', 1).length, 2);
});

test('counterexample x = [1, 0, 1]: unbiased Toeplitz matrix has eigenvalue -1/3; biased stays positive', () => {
  const u = acfEstimate([1, 0, 1], 'unbiased'), b = acfEstimate([1, 0, 1], 'biased');
  assert.deepEqual(u.map(v => +v.toFixed(12)), [+(2 / 3).toFixed(12), 0, 1]);
  const eu = symmetricEigenvalues(toeplitz(u, 3));
  // [[2/3,0,1],[0,2/3,0],[1,0,2/3]] has eigenvalues 2/3 - 1, 2/3, 2/3 + 1 (by hand).
  [-1 / 3, 2 / 3, 5 / 3].forEach((v, i) => close(eu[i], v, 1e-12));
  assert.ok(Math.abs(u[2]) > u[0], 'unbiased |r[2]| exceeds r[0], impossible for a true ACF');
  const eb = symmetricEigenvalues(toeplitz(b, 3));
  [1 / 3, 2 / 3, 1].forEach((v, i) => close(eb[i], v, 1e-12));
});

test('Jacobi eigenvalues match the closed form for tridiagonal Toeplitz matrices', () => {
  // T = tridiag(b, a, b), size M: eigenvalues a + 2b cos(πj/(M+1)), j = 1..M (independent analytic oracle).
  for (const [a, b, M] of [[2, 1, 5], [1, -0.4, 12], [0.3, 0.9, 30]]) {
    const r = [a, b, ...new Array(M - 2).fill(0)];
    const got = symmetricEigenvalues(toeplitz(r, M));
    const want = Array.from({length: M}, (_, j) => a + 2 * b * Math.cos(Math.PI * (j + 1) / (M + 1))).sort((x, y) => x - y);
    want.forEach((v, i) => close(got[i], v, 1e-10, `M=${M}`));
  }
  assert.throws(() => symmetricEigenvalues([[1, 2], [0, 1]]), RangeError);
});

test('biased correlogram equals the periodogram computed directly from the data', () => {
  const x = generate({kind: 'ar1', a: 0.8, sigma2: 1}, 40, 11);
  const r = acfEstimate(x, 'biased');
  for (let i = 0; i <= 50; i++) {
    const f = i / 100;
    close(correlogram(r, f), periodogram(x, f), 1e-9 * (1 + periodogram(x, f)), `f=${f}`);
  }
});

test('Toeplitz eigenvalues lie between the min and max of the lag sequence DTFT', () => {
  for (const seed of [1, 2, 3]) {
    const x = generate({kind: 'harmonic', amp: 2, f0: 0.13, sigma2: 0.2}, 24, seed);
    for (const kind of ['biased', 'unbiased']) {
      const r = acfEstimate(x, kind);
      const ev = symmetricEigenvalues(toeplitz(r, 16));
      const grid = Array.from({length: 4001}, (_, i) => correlogram(r, 0.5 * i / 4000));
      assert.ok(ev[0] >= Math.min(...grid) - 1e-6, `${kind} min`);
      assert.ok(ev[ev.length - 1] <= Math.max(...grid) + 1e-6, `${kind} max`);
    }
  }
});

test('biased Toeplitz matrices are positive semidefinite for every nonzero record tried', () => {
  let unbiasedFailures = 0;
  for (let seed = 0; seed < 60; seed++) {
    const x = generate({kind: 'harmonic', amp: 1.5, f0: 0.21, sigma2: 0.05}, 12, seed);
    const a = analyze(x, {toeplitzSize: 12});
    assert.ok(a.eigB[0] > -1e-12, `seed ${seed}: biased min eig ${a.eigB[0]}`);
    assert.ok(a.minCorrB > -1e-9, 'periodogram is nonnegative');
    if (a.eigU[0] < -1e-9) unbiasedFailures++;
  }
  assert.ok(unbiasedFailures > 0, 'short noisy harmonic records should sometimes break the unbiased estimate');
});

test('true ACF matches the inverse DTFT of the true PSD (Wiener-Khinchin)', () => {
  const m = {kind: 'ar1', a: -0.6, sigma2: 2};
  const S = 20000, h = 1 / S;
  for (const k of [0, 1, 2, 5]) {
    let s = 0;
    for (let i = 0; i < S; i++) { const f = -0.5 + (i + 0.5) * h; s += truePsd(m, f).density * Math.cos(2 * Math.PI * f * k) * h; }
    close(s, trueAcf(m, k), 1e-6, `k=${k}`);
  }
  // Harmonic: line powers sum to A^2/2 = r[0] minus noise variance.
  const hm = {kind: 'harmonic', amp: 2, f0: 0.1, sigma2: 0.5};
  close(truePsd(hm, 0.3).lines.reduce((s, l) => s + l.power, 0) + hm.sigma2, trueAcf(hm, 0), 1e-12);
  assert.equal(truePsd({...hm, f0: 0}, 0).lines.length, 1);
});

test('expected value: biased estimator carries the triangular (1 - |k|/N) bias; unbiased does not', () => {
  const m = {kind: 'ar1', a: 0.7, sigma2: 1}, N = 16, trials = 400;
  const st = ensembleStats(m, N, trials, 5, 8);
  for (let k = 0; k <= 8; k++) {
    // Tolerance: 4 standard errors of the ensemble mean, from the observed spread.
    close(st.biased.mean[k], expectedEstimate(m, N, 'biased', k), 4 * st.biased.sd[k] / Math.sqrt(trials) + 1e-12, `biased k=${k}`);
    close(st.unbiased.mean[k], expectedEstimate(m, N, 'unbiased', k), 4 * st.unbiased.sd[k] / Math.sqrt(trials) + 1e-12, `unbiased k=${k}`);
  }
  close(expectedEstimate(m, N, 'biased', 4), (12 / 16) * trueAcf(m, 4), 1e-15);
});

test('white noise: estimator variance follows the Gaussian formulas and the unbiased spread grows with lag', () => {
  const N = 32, trials = 400;
  const st = ensembleStats({kind: 'white', sigma2: 1}, N, trials, 9, 30);
  // For i.i.d. N(0,1): Var r̂[0] = 2/N; for k >= 1, Var r̂[k] = (N-k)/N^2 and Var r̃[k] = 1/(N-k).
  // A sample variance from n trials has relative standard error about sqrt(2/n) ≈ 0.07; allow 30%.
  close(st.biased.sd[0] ** 2, 2 / N, 0.3 * 2 / N, 'k=0');
  for (const k of [1, 10, 28]) {
    close(st.biased.sd[k] ** 2, (N - k) / N ** 2, 0.3 * (N - k) / N ** 2, `biased k=${k}`);
    close(st.unbiased.sd[k] ** 2, 1 / (N - k), 0.3 / (N - k), `unbiased k=${k}`);
  }
  assert.ok(st.unbiased.sd[28] > 3 * st.biased.sd[28], 'high-lag unbiased estimates are much noisier');
});

test('generated realizations are reproducible and stationary', () => {
  const m = {kind: 'ar1', a: 0.9, sigma2: 1};
  assert.deepEqual(generate(m, 50, 4), generate(m, 50, 4));
  assert.notDeepEqual(generate(m, 50, 4), generate(m, 50, 5));
  // Variance at n = 0 and n = 49 across realizations both near 1/(1-a^2) = 5.263 (relative SE ~ sqrt(2/2000) ≈ 0.03; allow 5 SE).
  const first = [], last = [];
  for (let s = 0; s < 2000; s++) { const x = generate(m, 50, s * 7919 + 1); first.push(x[0]); last.push(x[49]); }
  const v = a => a.reduce((t, y) => t + y * y, 0) / a.length;
  close(v(first), 1 / (1 - 0.81), 0.15 * 5.263, 'n=0');
  close(v(last), 1 / (1 - 0.81), 0.15 * 5.263, 'n=49');
});

test('long harmonic record: time-average ACF approaches A^2/2 cos(2π f0 k)', () => {
  const m = {kind: 'harmonic', amp: 1, f0: 0.125, sigma2: 0};
  const r = acfEstimate(generate(m, 256, 3), 'unbiased', 8);
  for (let k = 0; k <= 8; k++) close(r[k], trueAcf(m, k), 0.03, `k=${k}`);
});

test('invalid inputs are rejected with RangeError', () => {
  assert.throws(() => validateModel({kind: 'ar1', a: 1, sigma2: 1}), RangeError);
  assert.throws(() => validateModel({kind: 'white', sigma2: 0}), RangeError);
  assert.throws(() => validateModel({kind: 'harmonic', amp: 1, f0: 0.6, sigma2: 0}), RangeError);
  assert.throws(() => validateModel({kind: 'pink'}), RangeError);
  assert.throws(() => generate({kind: 'white', sigma2: 1}, LIMITS.maxN + 1, 1), RangeError);
  assert.throws(() => generate({kind: 'white', sigma2: 1}, 10, -1), RangeError);
  assert.throws(() => acfEstimate([1, NaN], 'biased'), RangeError);
  assert.throws(() => acfEstimate([1, 2], 'other'), RangeError);
  assert.throws(() => acfEstimate([1, 2], 'biased', 2), RangeError);
  assert.throws(() => toeplitz([1, 2], 3), RangeError);
  assert.throws(() => ensembleStats({kind: 'white', sigma2: 1}, 10, 1, 1, 3), RangeError);
  assert.throws(() => parseSequence('1'), RangeError);
  assert.throws(() => parseSequence('1, two, 3'), RangeError);
  assert.deepEqual(parseSequence(' 1, -2;3  4 '), [1, -2, 3, 4]);
});

test('zero and constant data: biased estimate of zeros is zero; constants give the triangular sequence', () => {
  assert.deepEqual(acfEstimate([0, 0, 0], 'biased'), [0, 0, 0]);
  assert.deepEqual(acfEstimate([2, 2, 2, 2], 'biased'), [4, 3, 2, 1]);
  assert.deepEqual(acfEstimate([2, 2, 2, 2], 'unbiased'), [4, 4, 4, 4]);
});

test('practice problems are deterministic and answers agree with the hand formula', () => {
  assert.deepEqual(practiceProblem(3), practiceProblem(3));
  for (let s = 0; s < 50; s++) {
    const {x, answers} = practiceProblem(s), N = x.length;
    let s1 = 0; for (let n = 0; n < N - 1; n++) s1 += x[n + 1] * x[n];
    close(answers.b1, s1 / N, 1e-12); close(answers.u1, s1 / (N - 1), 1e-12);
    assert.ok(x.some(v => v !== 0));
  }
  assert.equal(checkNumeric(7 / 3, '7/3').ok, true);
  assert.equal(checkNumeric(2.3333, '2.33').ok, true);
  assert.equal(checkNumeric(1, '1/0').ok, false);
  assert.equal(checkNumeric(1, '').ok, false);
});

test('derivation steps report live values that agree with the engine', () => {
  const steps = derivationSteps([1, 0, 1]);
  assert.equal(steps.length, 6);
  assert.match(steps[0].formula, /r̂\[0\.\.2\] = 0\.6667, 0\.0000, 0\.3333/);
  assert.match(steps[0].formula, /r̃\[0\.\.2\] = 0\.6667, 0\.0000, 1\.0000/);
  const m = steps[2].formula.match(/: (-?\d+\.\d+) = (-?\d+\.\d+)$/);
  assert.ok(m && m[1] === m[2], 'lag-domain and data-domain periodogram values print identically');
  assert.match(steps[3].formula, /smallest eigenvalue \(M = 3\) = 0\.3333/);
  assert.match(steps[4].formula, /smallest eigenvalue = -0\.3333/);
});
