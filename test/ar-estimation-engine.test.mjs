import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../site/visualizations/ar-estimation-engine.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (tol ${tol})`);

test('invalid inputs are rejected with RangeError', () => {
  assert.throws(() => E.trueAcf('arma', 3), RangeError);
  assert.throws(() => E.simulate('ar2', 3, 1), RangeError);
  assert.throws(() => E.simulate('ar2', 64, -1), RangeError);
  assert.throws(() => E.yuleWalker([1, 2, 3, 4, 5], 0), RangeError);
  assert.throws(() => E.forwardLS([1, 2, 3, 4, 5, 6], 3), RangeError, 'N must exceed 2p');
  assert.throws(() => E.forwardLS([1, 2, NaN, 4, 5, 6], 1), RangeError);
  assert.throws(() => E.analyze({name: 'ar2', N: 100, p: 2, seed: 1}), RangeError);
  assert.throws(() => E.yuleWalkerFromAcf([1, 0.9, 0.1], 2), RangeError, 'not positive definite');
  assert.throws(() => E.forwardLS([1, 1, 1, 1, 1, 1, 1, 1], 2), RangeError, 'singular normal equations');
});

test('arSpectrum of an AR(1) model equals σ²/|1 − a e^{−j2πf}|² evaluated directly', () => {
  for (let j = 0; j <= 50; j++) {
    const f = j / 100, re = 1 - 0.5 * Math.cos(2 * Math.PI * f), im = 0.5 * Math.sin(2 * Math.PI * f);
    close(E.arSpectrum({a: [0.5], sigma2: 1}, f), 1 / (re * re + im * im), 1e-13);
  }
});

test('Yule–Walker on the exact ACF recovers the course models; extra orders give zero coefficients', () => {
  // Hand case: r = [2, 1] → a = 1/2, σ² = 2(1 − 1/4) = 3/2.
  const h = E.yuleWalkerFromAcf([2, 1], 1); close(h.a[0], 0.5, 1e-15); close(h.sigma2, 1.5, 1e-15);
  for (const [name, p] of [['ar2', 2], ['ar4', 4]]) {
    const truth = E.PROCESSES[name].a;
    for (const order of [p, p + 3]) {
      const fit = E.yuleWalkerFromAcf(E.trueAcf(name, order), order);
      // AR(4) poles at radius 0.98 make R ill-conditioned; 1e-7 is still far below any visible difference.
      fit.a.forEach((v, i) => close(v, i < p ? truth[i] : 0, 1e-7, `${name} order ${order} a${i + 1}`));
      close(fit.sigma2, 1, 1e-7, `${name} σ²`);
    }
  }
});

test('forward least squares: p = 1 closed form, and the residual is orthogonal to every regressor', () => {
  const x = [1, 3, 4, 2, 1, -1];
  // a = Σ x[n]x[n−1] / Σ x[n−1]² over n = 1..5 = 24/31; residual power by hand.
  const fit = E.forwardLS(x, 1), a = 24 / 31;
  close(fit.a[0], a, 1e-15);
  let rss = 0; for (let n = 1; n < 6; n++) rss += (x[n] - a * x[n - 1]) ** 2;
  close(fit.sigma2, rss / 5, 1e-14);
  for (const name of ['ar4', 'ma1']) {
    const y = E.simulate(name, 512, 11), p = 6, f = E.forwardLS(y, p), scale = y.reduce((s, v) => s + v * v, 0);
    for (let i = 1; i <= p; i++) {
      let dot = 0;
      for (let n = p; n < y.length; n++) { let e = y[n]; f.a.forEach((ak, k) => { e -= ak * y[n - k - 1]; }); dot += e * y[n - i]; }
      assert.ok(Math.abs(dot) <= 1e-9 * scale, `${name} regressor ${i}: ${dot}`);
    }
  }
});

test('Yule–Walker fits from the biased ACF are minimum phase for every tested record', () => {
  for (const name of Object.keys(E.PROCESSES)) for (let s = 0; s < 25; s++) {
    const fit = E.yuleWalker(E.simulate(name, 64, s), 8);
    assert.ok(fit.reflection.every(g => Math.abs(g) < 1), `${name} seed ${s}`);
    assert.ok(E.poleModuli(fit.a).every(m => m < 1), `${name} seed ${s} poles`);
  }
});

test('Monte Carlo: AR(2) coefficient errors match the asymptotic covariance σ²R⁻¹/N', () => {
  // For an AR(p) fit of the right order, √N(â − a) → N(0, σ²R_p⁻¹), for Yule–Walker and least squares alike.
  const r = E.trueAcf('ar2', 1), det = r[0] * r[0] - r[1] * r[1], N = 1024, T = 200;
  const sd = [Math.sqrt(r[0] / det / N), Math.sqrt(r[0] / det / N)];
  for (const method of ['yw', 'ls']) {
    const z = [[], []];
    for (let t = 0; t < T; t++) {
      const x = E.simulate('ar2', N, 1000 + t), fit = method === 'yw' ? E.yuleWalker(x, 2) : E.forwardLS(x, 2);
      fit.a.forEach((v, i) => z[i].push((v - E.PROCESSES.ar2.a[i]) / sd[i]));
    }
    for (const zi of z) {
      const m = zi.reduce((s, v) => s + v, 0) / T, v = zi.reduce((s, u) => s + (u - m) ** 2, 0) / (T - 1);
      // Mean: standard error 1/√T, allow 4 of them. Variance: standard error ≈ √(2/(T − 1)), allow 4, plus O(1/N) bias.
      assert.ok(Math.abs(m) < 4 / Math.sqrt(T), `${method} mean ${m}`);
      assert.ok(Math.abs(v - 1) < 4 * Math.sqrt(2 / (T - 1)) + 0.05, `${method} variance ${v}`);
    }
  }
});

test('MA(1): AR fits to the exact ACF approach the true PSD as p grows (approximation property)', () => {
  const r = E.trueAcf('ma1', 12), err = [];
  for (let p = 1; p <= 12; p++) err.push(E.spectralErrorDb(E.yuleWalkerFromAcf(r, p), 'ma1'));
  for (let i = 1; i < err.length; i++) assert.ok(err[i] < err[i - 1], `p = ${i + 1}`);
  assert.ok(err[11] < err[0] / 4, `${err[0]} → ${err[11]}`);
  // MA(1) ACF: r[0] = 1 + θ², r[1] = θ, zero beyond.
  assert.deepEqual(Array.from(E.trueAcf('ma1', 3)), [1.81, 0.9, 0, 0]);
  close(E.truePsd('ma1', 0.25), 1.81, 1e-12);
});

test('order criteria match a hand computation and pick the true order for clean AR records', () => {
  const x = [1, 3, 4, 2, 1, -1, 0, 1], N = 8, C = E.orderCriteria(x, 2);
  for (const row of C.rows) {
    const s2 = E.residualPower(x, E.forwardLS(x, row.p).a) / (N - row.p);
    close(row.fpe, N / (N - 2 * row.p) * s2, 1e-14);
    close(row.aic, N * Math.log(s2) + 2 * row.p, 1e-12);
    close(row.mdl, N * Math.log(s2) + row.p * Math.log(N), 1e-12);
  }
  for (const [name, p] of [['ar2', 2], ['ar4', 4]]) assert.equal(E.orderCriteria(E.simulate(name, 1024, 3), 12).best.mdl, p, name);
});

test('records: burn-in is long enough, white noise has unit variance, and the periodogram is right at f = 0', () => {
  for (const name of ['ar2', 'ar4']) assert.ok(E.poleModuli([...E.PROCESSES[name].a])[0] ** E.BURN_IN < 1e-17, name);
  const w = E.simulate('white', 4096, 5), v = w.reduce((s, u) => s + u * u, 0) / 4096;
  assert.ok(Math.abs(v - 1) < 4 * Math.sqrt(2 / 4096), `variance ${v}`);
  const x = [1, -2, 0.5, 3, 1], P = E.periodogram(x);
  close(P[0].value, (x.reduce((s, u) => s + u, 0)) ** 2 / x.length, 1e-12);
  assert.equal(P.at(-1).f, 0.5);
  assert.deepEqual(Array.from(E.simulate('ar4', 64, 9)), Array.from(E.simulate('ar4', 64, 9)), 'seeded');
});

test('Toeplitz conditioning is bounded by the spectral dynamic range', () => {
  for (const [name, p] of [['white', 3], ['ar2', 2], ['ar4', 4], ['ma1', 6]]) {
    let lo = Infinity, hi = 0;
    for (let j = 0; j <= 4000; j++) { const v = E.truePsd(name, j / 8000); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const k = E.conditionNumber(E.trueAcf(name, p), p);
    assert.ok(k >= 1 - 1e-12 && k <= (hi / lo) * (1 + 1e-6), `${name}: κ = ${k}, range ${hi / lo}`);
  }
  assert.ok(E.conditionNumber(E.trueAcf('ar4', 4), 4) > 1e3, 'the AR(4) data set is badly conditioned');
  close(E.conditionNumber([2, 1], 2), 3, 1e-12); // eigenvalues 1 and 3
});

test('practice problems: the 2×2 closed form agrees with the Levinson-based fit and the matrix is positive definite', () => {
  for (let s = 0; s < 60; s++) {
    const P = E.practiceProblem(s), fit = E.yuleWalkerFromAcf(P.r, 2);
    close(fit.a[0], P.a1, 1e-12); close(fit.a[1], P.a2, 1e-12); close(fit.sigma2, P.sigma2, 1e-12);
    assert.ok(P.sigma2 > 0 && P.r[1] !== 0);
  }
});

test('analyze and selectionFrequencies return consistent summaries', () => {
  const A = E.analyze({name: 'ar4', N: 1024, p: 4, seed: 7});
  assert.equal(A.x.length, 1024);
  assert.ok(A.fits.ls.stable && A.fits.yw.stable);
  assert.ok(A.fits.ls.errorDb < A.fits.yw.errorDb, 'least squares beats Yule–Walker on the peaky AR(4)');
  const S = E.selectionFrequencies({name: 'ar2', N: 256, trials: 20, seed: 4});
  for (const c of E.CRITERIA) assert.equal(S.counts[c].reduce((s, v) => s + v, 0), 20);
});
