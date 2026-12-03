import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROCESSES, TAPERS, LENGTHS, truePsd, trueAcf, taper, taperConstants, expectedPeriodogram, exactMoments, asymptotic,
  theoryCurves, kernelMetrics, biasSummary, fft, simulateRecord, periodogramOnGrid, ensemble, sinusoidReadout,
  derivationSteps, practiceProblem, checkNumeric,
} from '../site/visualizations/periodogram-frequency-engine.js';
import {moments} from '../site/visualizations/periodogram-engine.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (tol ${tol})`);

test('autocorrelations match closed forms and the PSD integral', () => {
  const r1 = trueAcf('ar1', 5);
  for (let k = 0; k <= 5; k++) close(r1[k], 0.9 ** k / (1 - 0.81), 1e-12, `AR(1) r[${k}]`);
  // AR(2) r[0] = (1 − a₂)σ²/((1 + a₂)((1 − a₂)² − a₁²)) with a₁ = 0.75, a₂ = −0.5
  close(trueAcf('ar2', 0)[0], 1.5 / (0.5 * (2.25 - 0.5625)), 1e-12, 'AR(2) r[0]');
  // inverse DTFT of the PSD by the midpoint rule (independent of the Yule–Walker solve)
  for (const name of ['ar1', 'ar2', 'ar4']) {
    const r = trueAcf(name, 3), M = 400000;
    for (let k = 0; k <= 3; k++) {
      let s = 0; for (let i = 0; i < M; i++) { const f = -0.5 + (i + 0.5) / M; s += truePsd(name, f) * Math.cos(2 * Math.PI * f * k) / M; }
      close(s, r[k], 1e-6 * Math.max(1, Math.abs(r[0])), `${name} r[${k}]`);
    }
  }
});

test('tapers: energy scaling gives Σh² = N, coherent scaling gives Σh = N; constants match known values', () => {
  for (const kind of TAPERS) for (const N of LENGTHS) {
    close(taper(kind, N, 'energy').reduce((s, v) => s + v * v, 0), N, 1e-9);
    close(taper(kind, N, 'coherent').reduce((s, v) => s + v, 0), N, 1e-9);
  }
  assert.deepEqual(Array.from(taper('rectangular', 16, 'energy')), Array.from(taper('rectangular', 16, 'coherent')));
  close(taperConstants('hann', 256).enbwBins, 1.5, 0.01); // 1.5 bins for the periodic Hann; the symmetric form is slightly larger
  close(taperConstants('hamming', 256).enbwBins, 1.363, 0.01);
  const rect = kernelMetrics('rectangular', 64), hann = kernelMetrics('hann', 64), ham = kernelMetrics('hamming', 64);
  close(rect.halfPowerWidthBins, 0.886, 0.002); close(rect.highestSidelobeDb, -13.26, 0.05); close(rect.firstNullBins, 1, 0.02);
  close(rect.scallopLossDb, -3.92, 0.01);
  close(hann.highestSidelobeDb, -31.5, 0.2); assert.ok(hann.halfPowerWidthBins > 1.4 && hann.halfPowerWidthBins < 1.5);
  close(ham.highestSidelobeDb, -42.5, 0.6);
});

test('Gaussian white noise: mean σ² everywhere; variance exactly 2σ⁴ at 0 and ½ and 1 + |Σh²e^{−j4πfn}|²/N² elsewhere', () => {
  for (const kind of TAPERS) {
    const N = 32, h = taper(kind, N);
    for (const f of [0, 0.01, 0.1, 0.2345, 0.25, 0.4, 0.5]) {
      const m = exactMoments('white', h, f);
      close(m.mean, 1, 1e-12, `${kind} mean at ${f}`);
      let re = 0, im = 0; for (let n = 0; n < N; n++) { re += h[n] ** 2 * Math.cos(4 * Math.PI * f * n); im -= h[n] ** 2 * Math.sin(4 * Math.PI * f * n); }
      close(m.variance, 1 + (re * re + im * im) / N ** 2, 1e-10, `${kind} variance at ${f}`);
    }
    close(exactMoments('white', h, 0).variance, 2, 1e-12);
    close(exactMoments('white', h, 0.5).variance, 2, 1e-12);
  }
  // rectangular window at the grid k/(2N) inside the band: exactly σ⁴
  const h = taper('rectangular', 64);
  for (const k of [1, 7, 31, 63]) close(exactMoments('white', h, k / 128).variance, 1, 1e-10);
  // agrees with the existing zero-frequency module: Var I_N(0) = 2σ⁴ for any N
  assert.equal(moments(1, 1).fullVariance, 2);
});

test('exact mean agrees with (1/N)∫|H(f − ν)|²P(ν)dν by quadrature', () => {
  for (const [name, kind] of [['ar2', 'rectangular'], ['ar4', 'hann'], ['ar1', 'hamming']]) {
    const N = 32, h = taper(kind, N), M = 20000;
    for (const f of [0, 0.11, 0.3, 0.5]) {
      let s = 0;
      for (let i = 0; i < M; i++) {
        const nu = -0.5 + (i + 0.5) / M; let re = 0, im = 0;
        for (let n = 0; n < N; n++) { re += h[n] * Math.cos(2 * Math.PI * (f - nu) * n); im -= h[n] * Math.sin(2 * Math.PI * (f - nu) * n); }
        s += (re * re + im * im) * truePsd(name, nu) / M;
      }
      const e = expectedPeriodogram(name, h, f);
      close(s / N, e, 2e-6 * Math.max(1, e), `${name}/${kind} at ${f}`);
    }
  }
});

test('non-Gaussian white noise adds exactly κσ⁴Σh⁴/N², confirmed by Monte Carlo', () => {
  const N = 16, h = taper('rectangular', N);
  close(exactMoments('laplace', h, 0).variance, 2 + 3 / 16, 1e-12);
  close(exactMoments('uniform', h, 0.25).variance, 1 - 1.2 / 16, 1e-12);
  assert.equal(exactMoments('laplace', h, 0.2).mean, 1);
  for (const name of ['laplace', 'uniform']) {
    const ens = ensemble(name, 'rectangular', N, 4000, 630);
    for (const j of [0, 8, 16, 32]) { // f = 0, 1/8, 1/4, 1/2
      const exact = exactMoments(name, h, ens.freqs[j]).variance;
      close(ens.variance[j], exact, 0.12 * exact, `${name} variance at ${ens.freqs[j]}`);
    }
  }
});

test('Monte Carlo matches the exact finite-record mean and variance across all frequencies', () => {
  const N = 64, trials = 1500, ens = ensemble('ar2', 'hann', N, trials, 2026), th = theoryCurves('ar2', 'hann', N);
  let worstMean = 0, ratioSum = 0, inner = 0;
  ens.freqs.forEach((f, j) => {
    worstMean = Math.max(worstMean, Math.abs(ens.mean[j] - th.mean[j]) / Math.sqrt(th.variance[j] / trials));
    if (j > 4 && j < ens.freqs.length - 5) { ratioSum += ens.variance[j] / th.variance[j]; inner++; }
  });
  assert.ok(worstMean < 4.5, `largest mean z-score ${worstMean}`);
  close(ratioSum / inner, 1, 0.04, 'average variance ratio');
  close(ens.variance[0] / th.variance[0], 1, 0.15, 'DC variance');
  close(th.variance[0] / th.mean[0] ** 2, 2, 1e-9, 'exact DC ratio');
  close(th.variance[th.freqs.length - 1] / th.mean[th.freqs.length - 1] ** 2, 2, 1e-9, 'exact Nyquist ratio');
});

test('asymptotics: bias shrinks with N, variance does not; endpoints double', () => {
  const worstBias = N => { const c = theoryCurves('ar2', 'hann', N); return Math.max(...c.freqs.map((f, i) => Math.abs(c.mean[i] / c.psd[i] - 1))); };
  assert.ok(worstBias(256) < worstBias(64) && worstBias(64) < worstBias(16));
  for (const N of [64, 256]) {
    const h = taper('rectangular', N);
    close(exactMoments('ar2', h, 0.2).variance / truePsd('ar2', 0.2) ** 2, 1, N === 256 ? 0.03 : 0.1, `mid-band at N = ${N}`);
    close(exactMoments('ar2', h, 0).variance / asymptotic('ar2', 0).variance, 1, N === 256 ? 0.03 : 0.1, `DC at N = ${N}`);
  }
  assert.equal(asymptotic('white', 0).variance, 2);
  assert.equal(asymptotic('white', 0.5).variance, 2);
  assert.equal(asymptotic('white', 0.3).variance, 1);
});

test('leakage: the AR(4) valley is biased by tens of dB with no taper and far less with Hann', () => {
  const rect = biasSummary('ar4', 'rectangular', 64), hann = biasSummary('ar4', 'hann', 64);
  assert.ok(rect.leakage.db > 20, `rectangular leakage ${rect.leakage.db}`);
  assert.ok(hann.leakage.db < rect.leakage.db - 10, `hann leakage ${hann.leakage.db}`);
  assert.equal(rect.peaks.length, 2);
  const white = biasSummary('white', 'hann', 32);
  close(white.leakage.db, 0, 1e-9); assert.equal(white.peaks.length, 0);
});

test('energy versus coherent-gain normalization for a sinusoid in white noise', () => {
  for (const kind of TAPERS) {
    const N = 128, k = taperConstants(kind, N), r = sinusoidReadout({taperKind: kind, N, amplitude: 1.5, f0: 20 / N, sigma2: 0.5});
    close(r.energy.floor, 0.5, 1e-12, 'energy keeps the PSD level');
    close(r.coherent.floor, 0.5 * k.enbwBins, 1e-12, 'coherent gain inflates the floor by the ENBW');
    close(r.coherent.amplitudeAtPeak, 1.5, 2e-3, 'coherent gain reads the amplitude');
    if (kind !== 'rectangular') assert.ok(r.energy.amplitudeAtPeak < 1.4, 'energy scaling understates the amplitude');
  }
  const half = sinusoidReadout({taperKind: 'rectangular', N: 64, amplitude: 1, f0: 10.5 / 64, sigma2: 0});
  close(half.coherent.amplitudeAtBin, 1 / (64 * Math.sin(Math.PI / 128)), 2e-3, 'scalloping of the rectangular window at half a bin');
});

test('FFT grid evaluation matches the direct DTFT and simulation is deterministic', () => {
  const x = simulateRecord('ar2', 16, 5), h = taper('hann', 16), P = periodogramOnGrid(x, h);
  for (const j of [0, 3, 17, 32]) {
    const f = j / 64; let re = 0, im = 0;
    for (let n = 0; n < 16; n++) { re += h[n] * x[n] * Math.cos(2 * Math.PI * f * n); im -= h[n] * x[n] * Math.sin(2 * Math.PI * f * n); }
    close(P[j], (re * re + im * im) / 16, 1e-10);
  }
  assert.deepEqual(Array.from(simulateRecord('ar4', 32, 9)), Array.from(simulateRecord('ar4', 32, 9)));
  assert.notDeepEqual(Array.from(simulateRecord('ar4', 32, 9)), Array.from(simulateRecord('ar4', 32, 10)));
  assert.deepEqual(Array.from(ensemble('white', 'hann', 16, 10, 1).variance), Array.from(ensemble('white', 'hann', 16, 10, 1).variance));
  const {re, im} = fft(Float64Array.from([1, 0, 0, 0, 0, 0, 0, 0]));
  assert.deepEqual(Array.from(re), [1, 1, 1, 1, 1, 1, 1, 1]); assert.deepEqual(Array.from(im), [0, 0, 0, 0, 0, 0, 0, 0]);
});

test('invalid inputs are rejected', () => {
  assert.throws(() => taper('hann', 100));
  assert.throws(() => taper('kaiser', 64));
  assert.throws(() => taper('hann', 64, 'peak'));
  assert.throws(() => truePsd('ar9', 0.1));
  assert.throws(() => ensemble('white', 'hann', 64, 1, 1));
  assert.throws(() => simulateRecord('white', 64, -1));
  assert.throws(() => sinusoidReadout({taperKind: 'hann', N: 64, amplitude: 1, f0: 0.5, sigma2: 1}));
  assert.ok(Object.keys(PROCESSES).length === 6);
});

test('teaching helpers: steps, practice and answer checking', () => {
  const s = derivationSteps('white', 'rectangular', 64, 0);
  assert.equal(s.length, 6);
  assert.match(s[3].formula, /X\(f\) is real, so Q = E P̂ and Var = 2\(E P̂\)² = 2\.0000/);
  assert.match(derivationSteps('laplace', 'rectangular', 16, 0.25)[2].formula, /κσ⁴Σh⁴\/N²/);
  for (let seed = 0; seed < 60; seed++) {
    const p = practiceProblem(seed), N = p.w.length;
    const s2 = p.w.reduce((a, v) => a + v * v, 0), h = p.w.map(v => v * Math.sqrt(N / s2));
    close(p.answers.gaussQuarter, exactMoments('white', h, 0.25).variance, 1e-10, 'Gaussian answer');
    close(p.answers.laplaceQuarter, exactMoments('laplace', h, 0.25).variance, 1e-10, 'Laplace answer');
    const s1 = p.w.reduce((a, v) => a + v, 0);
    close(p.answers.coherentFloor, p.sigma2 * p.answers.enbw, 1e-12);
    close(p.answers.enbw, N * s2 / s1 ** 2, 1e-12);
  }
  assert.equal(checkNumeric(1.08, '27/25'), true);
  assert.equal(checkNumeric(1.08, '1.1'), false);
  assert.equal(checkNumeric(2, ''), false);
});
