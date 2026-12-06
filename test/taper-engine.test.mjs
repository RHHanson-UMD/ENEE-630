import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAPERS, rawTaper, taper, truePsd, trueAcf, taperAcf, expectedTapered, exactVariance, kernel, windowMetrics,
  frequencyGrid, biasSummary, simulate, taperedPeriodogram, taperedPeriodogramAt, ensemble, normalizedVariance,
  derivationSteps, practiceProblem, checkNumeric, kernelGrid, classifyBias,
} from '../site/visualizations/taper-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a} (tol ${tol})`);

test('tapers: peak-one shapes are symmetric; scaled tapers satisfy Σh² = N', () => {
  for (const name of TAPERS) for (const N of [16, 128]) {
    const raw = rawTaper(name, N), h = taper(name, N);
    close(Math.max(...raw), 1, 1 / (N - 1) + 1e-12, `${name} peak (even N misses the centre)`);
    for (let n = 0; n < N; n++) close(raw[n], raw[N - 1 - n], 1e-12, `${name} symmetry`);
    close(h.reduce((a, v) => a + v * v, 0), N, 1e-9, `${name} energy`);
  }
});

test('side lobes and noise bandwidths match published values for each taper (N = 128)', () => {
  // Reference values: F. J. Harris, Proc. IEEE 66(1), 1978, Table 1 (highest side lobe, ENBW in bins).
  const ref = {rectangular: [-13.3, 1.00], bartlett: [-26.5, 1.33], hann: [-31.5, 1.50], hamming: [-42.7, 1.36], parzen: [-53, 1.92]};
  for (const [name, [sl, enbw]] of Object.entries(ref)) {
    const m = windowMetrics(taper(name, 128));
    close(m.sidelobeDb, sl, 0.4, `${name} side lobe`);
    close(m.enbwBins, enbw, 0.03, `${name} ENBW`);
  }
  // Rectangular half-power width: |sin(πNf)/sin(πf)|² = N²/2 at ≈ 0.886 bins.
  close(windowMetrics(taper('rectangular', 128)).halfPowerBins, 0.886, 0.03);
});

test('AR autocorrelations match the closed form and a numerical integral of the PSD', () => {
  close(trueAcf('ar2', 0)[0], 16 / 9, 1e-12, 'AR(2) r(0) = (1−a₂)/((1+a₂)((1−a₂)² − a₁²))');
  for (const p of ['ar2', 'ar4']) {
    const r = trueAcf(p, 30), M = 200000;
    for (const k of [0, 1, 4, 30]) {
      let s = 0;
      for (let i = 0; i < M; i++) { const f = -0.5 + (i + 0.5) / M; s += truePsd(p, f) * Math.cos(2 * Math.PI * f * k); }
      close(r[k], s / M, 1e-6 * Math.max(1, Math.abs(r[0])), `${p} r(${k})`);
    }
  }
  assert.deepEqual(Array.from(trueAcf('white', 3)), [1, 0, 0, 0]);
});

test('expected tapered periodogram: lag-domain form equals the frequency-domain smoothing (1/N)∫|H|²P', () => {
  for (const [p, t] of [['ar2', 'rectangular'], ['ar4', 'hann'], ['ar4', 'rectangular']]) {
    const h = taper(t, 64), M = 1 << 16;
    for (const f of [0, 0.11, 0.3, 0.5]) {
      let s = 0;
      for (let i = 0; i < M; i++) { const g = -0.5 + (i + 0.5) / M; s += kernel(h, f - g) * truePsd(p, g); }
      const conv = s / M / h.length, lag = expectedTapered(p, h, [f])[0];
      close(lag, conv, 1e-4 * Math.max(conv, 1), `${p}/${t} at f = ${f}`);
    }
  }
  const c = taperAcf(taper('hann', 32));
  close(c[0], 32, 1e-9, 'c_h(0) = Σh² = N');
});

test('white noise: every scaled taper is unbiased at every frequency', () => {
  for (const t of TAPERS) for (const e of expectedTapered('white', taper(t, 64), frequencyGrid(33))) close(e, 1, 1e-9, t);
});

test('AR(4) leakage: the rectangle is badly biased far from the peaks, a taper fixes it (N = 128)', () => {
  const rect = biasSummary('ar4', taper('rectangular', 128)), hann = biasSummary('ar4', taper('hann', 128));
  assert.ok(rect.worstDb > 20, `rectangle worst ${rect.worstDb}`);
  assert.ok(rect.worstAt > 0.3, 'rectangle error is worst in the weak high-frequency region');
  assert.ok(Math.abs(hann.worstDb) < 5, `Hann worst ${hann.worstDb}`);
  // Near the strong peaks the taper's wider main lobe costs local resolution: its error there is larger.
  const fPeak = rect.freqs[rect.truth.indexOf(Math.max(...rect.truth))];
  const at = s => s.errorDb[s.freqs.indexOf(fPeak)];
  assert.ok(at(hann) < at(rect), `at the peak f = ${fPeak}: Hann ${at(hann)} dB vs rectangle ${at(rect)} dB`);
});

test('exact Gaussian variance matches the reference values for white noise and does not fall with N', () => {
  for (const N of [64, 256]) {
    const v = exactVariance('white', taper('rectangular', N), [0, 0.125, 0.3, 0.5]);
    close(v[0].ratio, 2, 1e-9); close(v[3].ratio, 2, 1e-9);
    close(v[1].ratio, 1, 1e-9); close(v[1].variance, 1, 1e-9, `N = ${N}: Var = P² = 1`);
  }
  // Away from the peaks the untapered AR(4) estimate departs from the smooth-spectrum value (leakage); Hann restores it.
  const fr = [0.4];
  assert.ok(exactVariance('ar4', taper('rectangular', 256), fr)[0].ratio > 1.3);
  close(exactVariance('ar4', taper('hann', 256), fr)[0].ratio, 1, 0.02);
});

test('Monte Carlo ensembles reproduce the exact mean and variance (400 records each)', () => {
  for (const [p, t, seed] of [['white', 'rectangular', 3], ['ar2', 'hann', 9], ['ar4', 'rectangular', 77], ['ar4', 'hann', 9]]) {
    const e = ensemble(p, t, 128, 400, seed), E = expectedTapered(p, e.h, e.freqs), V = exactVariance(p, e.h, e.freqs);
    let mr = 0, vr = 0, n = 0;
    e.freqs.forEach((f, k) => { if (f > 0.02 && f < 0.48) { mr += e.mean[k] / E[k]; vr += e.variance[k] / V[k].variance; n++; } });
    close(mr / n, 1, 0.04, `${p}/${t} mean`);
    close(vr / n, 1, 0.1, `${p}/${t} variance`);
  }
  close(normalizedVariance('white', ensemble('white', 'hann', 512, 200, 5)), 1, 0.1, 'Var/E² ≈ 1 even at N = 512');
});

test('FFT periodogram equals direct DTFT evaluation; simulation is reproducible', () => {
  const x = simulate('ar2', 64, 11), h = taper('hamming', 64), P = taperedPeriodogram(x, h, 256);
  for (const k of [0, 1, 37, 128]) close(P[k], taperedPeriodogramAt(x, h, k / 256), 1e-9 * Math.max(1, P[k]));
  assert.deepEqual(simulate('ar4', 32, 5), simulate('ar4', 32, 5));
  assert.notDeepEqual(simulate('ar4', 32, 5), simulate('ar4', 32, 6));
});

test('invalid inputs are rejected', () => {
  assert.throws(() => taper('kaiser', 32), RangeError);
  assert.throws(() => taper('hann', 1), RangeError);
  assert.throws(() => truePsd('ar9', 0.1), RangeError);
  assert.throws(() => ensemble('white', 'hann', 100, 10, 1), RangeError);
  assert.throws(() => ensemble('white', 'hann', 128, 1000, 1), RangeError);
  assert.throws(() => simulate('white', 32, -1), RangeError);
  assert.throws(() => taperedPeriodogram([1, 2, 3], [1, 1, 1], 6), RangeError);
});

test('derivation steps carry live numbers', () => {
  const s = derivationSteps('ar4', 'rectangular', 128, 0.4);
  assert.equal(s.length, 5);
  assert.match(s[3].formula, /−13\.3 dB/);
  assert.match(s[4].formula, /f = 0\.400/);
  assert.match(s[4].detail, /far from the truth/);
  assert.match(derivationSteps('white', 'hann', 64, 0.2)[4].detail, /within 3 dB/);
});

test('practice answers follow from the definitions', () => {
  assert.deepEqual(practiceProblem(4), practiceProblem(4));
  for (let seed = 0; seed < 40; seed++) {
    const p = practiceProblem(seed), A = p.answers;
    close(A.sum2, p.h.reduce((a, v) => a + v * v, 0), 0);
    // E P̂(f) for white noise with the unscaled taper: (1/N) Σh² σ², independent of f.
    const e = expectedTapered('white', Float64Array.from(p.h), [0.17])[0] * p.sigma2;
    close(A.mean, e, 1e-9);
    close(Float64Array.from(p.h, v => v * A.scale).reduce((a, v) => a + v * v, 0), p.N, 1e-9);
    close(A.enbw, windowMetrics(Float64Array.from(p.h)).enbwBins, 1e-12);
  }
  assert.equal(checkNumeric(2.5, '5/2'), true);
  assert.equal(checkNumeric(2.5, '2.6'), false);
  assert.equal(checkNumeric(1, ''), false);
});

test('ensemble statistics at an extra frequency agree with the grid and with the exact variance off the grid', () => {
  const e = ensemble('ar2', 'hann', 64, 50, 4, [10 / 128, 0.4]);
  close(e.extra[0].mean, e.mean[10], 1e-9 * e.mean[10], 'on-grid mean');
  close(e.extra[0].variance, e.variance[10], 1e-9 * e.variance[10], 'on-grid variance');
  // Off the grid, the untapered AR(4) variance ratio changes quickly with f; the direct statistic tracks the exact value there.
  const h = taper('rectangular', 128), fs = [0.4, 0.3984375];
  const ex = exactVariance('ar4', h, fs);
  assert.ok(Math.abs(ex[0].ratio - ex[1].ratio) > 0.5, 'ratio differs between nearby frequencies');
  const big = ensemble('ar4', 'rectangular', 128, 400, 21, fs), E = expectedTapered('ar4', h, fs);
  fs.forEach((f, j) => close(big.extra[j].variance / E[j] ** 2, ex[j].ratio, 0.3, `f = ${f}`));
});

test('FFT kernel grid matches direct evaluation; bias is classified as local or leakage', () => {
  const h = taper('parzen', 48), K = kernelGrid(h, 256);
  assert.equal(K.length, 129);
  for (const k of [0, 3, 50, 128]) close(K[k], kernel(h, k / 256), 1e-9 * K[0]);
  const cls = (p, t, N) => classifyBias(biasSummary(p, taper(t, N)), taper(t, N));
  assert.equal(cls('ar4', 'rectangular', 128), 'leakage');
  assert.equal(cls('ar4', 'parzen', 64), 'local');
  assert.equal(cls('ar4', 'hann', 128), 'local');
  assert.equal(cls('white', 'hann', 64), 'small');
});
