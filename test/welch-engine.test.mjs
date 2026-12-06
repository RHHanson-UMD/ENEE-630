import test from 'node:test';
import assert from 'node:assert/strict';
import { N, NFFT, PROCESSES, process, arFromPoles, record, taper, dpss, concentration, grid, periodogram, taperedPeriodogram, welch, welchSegments, multitaper, expectedTapered, expectedByQuadrature, expectedWelch, expectedMultitaper, monteCarlo, welchSweep, multitaperSweep, SWEEP_L, COMPARE, compareEstimators, normalizedVariance, biasDb, halfPowerWidth, practiceProblem } from '../site/visualizations/welch-engine.js';
import { arAcf } from '../site/visualizations/spectral-core.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);

test('AR models from poles: stable, and the PSD integrates to r[0]', () => {
  assert.deepEqual(arFromPoles([{ r: 0.5, f: 0.25 }]).map(v => +v.toFixed(12)), [0, -0.25]);
  for (const key of Object.keys(PROCESSES)) {
    const P = process(key), M = 1 << 14; let s = 0; for (let i = 0; i < M; i++) s += P.psd(-0.5 + (i + 0.5) / M);
    close(s / M, arAcf(P.a, P.sigma2, 0)[0], 1e-9 * s / M, key);
  }
});

test('DPSS tapers: orthonormal to 1e−10, concentrations in (0, 1) and decreasing, near 1 for k < 2NW − 1', () => {
  for (const [n, NW] of [[64, 2], [256, 3], [512, 4]]) {
    const K = 2 * NW, D = dpss(n, NW, K);
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) close(D.vectors[i].reduce((s, v, t) => s + v * D.vectors[j][t], 0), i === j ? 1 : 0, 1e-10, `n=${n} NW=${NW} (${i},${j})`);
    D.lambdas.forEach((l, k) => { assert.ok(l > 0 && l < 1, `λ${k} = ${l}`); if (k) assert.ok(l < D.lambdas[k - 1], `decreasing at ${k}`); });
    for (let k = 0; k < 2 * NW - 2; k++) assert.ok(D.lambdas[k] > 0.99, `n=${n} NW=${NW} λ${k} = ${D.lambdas[k]}`);
    // even tapers symmetric, odd antisymmetric
    D.vectors.forEach((v, k) => { for (let t = 0; t < n; t++) close(v[t], (k % 2 ? -1 : 1) * v[n - 1 - t], 1e-8, `symmetry k=${k}`); });
  }
  assert.throws(() => dpss(64, 2, 5), RangeError);
});

test('the first DPSS maximizes concentration: no other unit vector does better (random trials)', () => {
  const n = 64, D = dpss(n, 2.5, 1), W = D.W;
  let s = 3; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) - 0.5;
  for (let t = 0; t < 30; t++) { const v = D.vectors[0].map(x => x + 0.05 * rnd()), nr = Math.sqrt(v.reduce((a, b) => a + b * b, 0)); assert.ok(concentration(v.map(x => x / nr), W) <= D.lambdas[0] + 1e-12); }
});

test('expected values: the lag-domain convolution formula equals frequency-domain quadrature', () => {
  const P = process('mild');
  for (const [h, scale] of [[taper('rectangular', 32), 32], [taper('hann', 64), 64], [dpss(64, 3, 2).vectors[1], 1]]) for (const f of [0, 0.13, 0.2, 0.41]) {
    close(expectedTapered(P, h, scale, [f])[0], expectedByQuadrature(P, h, scale, f), 1e-6, `L=${h.length} f=${f}`);
  }
});

test('estimators on the FFT grid agree with direct evaluation', () => {
  const P = process('peaky'), x = record(P, 64, 5), g = grid(), k = 117, f = g[k];
  let re = 0, im = 0; x.forEach((v, n) => { re += v * Math.cos(2 * Math.PI * f * n); im -= v * Math.sin(2 * Math.PI * f * n); });
  close(periodogram(x)[k], (re * re + im * im) / 64, 1e-9);
  const W = welch(x, 16, 0.5, 'hann'); assert.equal(W.segments, welchSegments(64, 16, 0.5).length); assert.equal(W.segments, 7);
  assert.equal(welch(x, 64, 0, 'rectangular').estimate[k].toFixed(9), periodogram(x)[k].toFixed(9));
  const small = welch(x, 16, 0.5, 'hann', 32).estimate; small.forEach((v, j) => close(v, W.estimate[j * 32], 1e-9 * (1 + v), `grid 2L, k=${j}`));
});

test('Monte Carlo means match each estimator’s exact expected value (200 seeded trials)', () => {
  const P = process('mild'), D = dpss(N, 4, 7).vectors, g = grid();
  const cases = [
    ['raw', x => periodogram(x), expectedTapered(P, new Array(N).fill(1), N)],
    ['hann', x => taperedPeriodogram(x, 'hann'), expectedTapered(P, taper('hann', N), N)],
    ['welch', x => welch(x, 64, 0.5, 'hann').estimate, expectedWelch(P, 64, 'hann')],
    ['multitaper', x => multitaper(x, D).estimate, expectedMultitaper(P, D)],
  ];
  for (const [name, est, exact] of cases) {
    const mc = monteCarlo(P, est, 200, 3); let worst = 0;
    g.forEach((f, k) => { if (f > 0.05 && f < 0.45) worst = Math.max(worst, Math.abs(mc.mean[k] / exact[k] - 1)); });
    assert.ok(worst < 0.45, `${name}: worst relative error ${worst}`);
    let avg = 0, c = 0; g.forEach((f, k) => { if (f > 0.05 && f < 0.45) { avg += mc.mean[k] / exact[k]; c++; } }); close(avg / c, 1, 0.03, `${name} band-average ratio`);
  }
});

test('Welch variance falls as segments increase; multitaper variance ≈ 1/K of a single taper', () => {
  const P = process('mild');
  const sweep = welchSweep(P, 0, 'rectangular', 200, 9), v = sweep.map(r => r.nv);
  assert.deepEqual(sweep.map(r => r.L), SWEEP_L); assert.deepEqual(sweep.map(r => r.segments), [1, 2, 4, 8, 16, 32]);
  for (let i = 1; i < v.length; i++) assert.ok(v[i] < v[i - 1], v.join(', '));
  // non-overlapping rectangular segments of a broadband process: normalized variance ≈ 1/segments
  sweep.forEach(r => close(r.nv * r.segments, 1, 0.45, `L=${r.L}`));
  const hannOverlap = welchSweep(P, 0.5, 'hann', 200, 9); for (let i = 1; i < hannOverlap.length; i++) assert.ok(hannOverlap[i].nv < hannOverlap[i - 1].nv);
  const ms = multitaperSweep(P, dpss(N, 3, 5).vectors, 200, 4); assert.deepEqual(ms.map(r => r.K), [1, 2, 3, 4, 5]); for (let i = 1; i < 5; i++) assert.ok(ms[i].nv < ms[i - 1].nv);
  const D = dpss(N, 4, 7).vectors, one = normalizedVariance(monteCarlo(P, x => multitaper(x, [D[0]]).estimate, 200, 11)), many = normalizedVariance(monteCarlo(P, x => multitaper(x, D).estimate, 200, 11));
  close((many / one) * 7, 1, 0.35, `ratio·K = ${(many / one) * 7}`);
});

test('bias and resolution: tapers cut broadband bias on the peaky model; shorter segments widen the main lobe', () => {
  const P = process('peaky'), raw = biasDb(P, expectedTapered(P, new Array(N).fill(1), N)), hann = biasDb(P, expectedTapered(P, taper('hann', N), N)), mt = biasDb(P, expectedMultitaper(P, dpss(N, 4, 7).vectors));
  assert.ok(hann < raw && mt < raw, `${raw} ${hann} ${mt}`);
  close(halfPowerWidth(taper('rectangular', 64)), 0.886 / 64, 0.003 / 64); assert.ok(halfPowerWidth(taper('hann', 64)) > halfPowerWidth(taper('rectangular', 64)));
  assert.ok(halfPowerWidth(taper('hann', 32)) > halfPowerWidth(taper('hann', 128)));
});

test('the comparison panel: four estimators, exact means, and stated resolutions', () => {
  const P = process('peaky'), E = compareEstimators(P, dpss(N, 4, 7).vectors);
  assert.deepEqual(Object.keys(E), Object.keys(COMPARE));
  close(E.welch.expected()[100], expectedWelch(P, 64, 'hann')[100], 1e-12);
  close(COMPARE.mt.resolution(), 8 / 512, 1e-15); assert.ok(COMPARE.raw.resolution() < COMPARE.hann.resolution() && COMPARE.hann.resolution() < COMPARE.welch.resolution());
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), S = Math.round(P.L * (1 - P.ov));
    assert.equal(P.answers.segments, Math.floor((P.n - P.L) / S) + 1); assert.equal(P.answers.tapers, 2 * P.NW - 1); close(P.answers.bandwidth, 2 * P.NW / P.n, 1e-15);
  }
  assert.equal(NFFT, 1024);
});
