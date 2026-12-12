import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateAtZero, generateRecord, moments, simulate, sampleMoments, validateParameters} from '../site/visualizations/periodogram-engine.js';
import {readFileSync} from 'node:fs';

test('fixed sample calculation separates full periodogram and block average', () => {
  const a = estimateAtZero([1, 2, 3, 4], 2, 2);
  assert.deepEqual(a.blockSums, [3, 7]);
  assert.deepEqual(a.blockPowers, [4.5, 24.5]);
  assert.equal(a.full, 25);
  assert.equal(a.averaged, 14.5);
});

test('one block exactly equals the full-record periodogram', () => {
  const a = estimateAtZero([-2, 1, 6, 3], 1, 4);
  assert.equal(a.full, a.averaged);
  assert.equal(a.full, 16);
});

test('analytic expectations and variances are independent of block length', () => {
  assert.deepEqual(moments(2, 8), { power: 4, fullVariance: 32, averageVariance: 4 });
  assert.deepEqual(moments(1, 1), { power: 1, fullVariance: 2, averageVariance: 2 });
});

test('same seed yields identical Gaussian record; changing seed changes it', () => {
  assert.deepEqual(generateRecord(3, 7, 2, 42), generateRecord(3, 7, 2, 42));
  assert.notDeepEqual(generateRecord(3, 7, 2, 42).samples, generateRecord(3, 7, 2, 43).samples);
});

test('input validation rejects malformed and nonfinite data', () => {
  assert.throws(() => estimateAtZero([1, 2, 3], 2, 2));
  assert.throws(() => estimateAtZero([1, Infinity], 1, 2));
  assert.throws(() => validateParameters(0, 4, 1, 0));
  assert.throws(() => validateParameters(1, 0, 1, 0));
  assert.throws(() => validateParameters(1, 4, -1, 0));
  assert.throws(() => validateParameters(1, 4, 1, -1));
  assert.throws(() => sampleMoments([1]));
});

test('reproducible Monte Carlo approaches known white-noise moments', () => {
  const result = simulate(8, 2, 1, 17, 3500);
  assert.ok(Math.abs(result.fullStats.mean - 1) < 0.09);
  assert.ok(Math.abs(result.averageStats.mean - 1) < 0.04);
  assert.ok(Math.abs(result.fullStats.variance - 2) < 0.25);
  assert.ok(Math.abs(result.averageStats.variance - 0.25) < 0.04);
  assert.ok(result.averageStats.variance < result.fullStats.variance);
});

test('a continuous PSD alone does not fix the periodogram variance: a Gaussian scale mixture', () => {
  // x[n] = A z[n]: z real standard Gaussian white noise, one record-wide multiplier A, independent of z,
  // with A² = 0 or 2 equally likely. Then E x[n]x[m] = E[A²] δ[n−m] = δ[n−m], so the PSD is 1 at every f.
  const f = 0.25, EA2 = (0 + 2) / 2, EA4 = (0 + 4) / 2;
  assert.equal(EA2, 1);
  for (const N of [4, 8, 16, 64]) {
    // R = Σ z[n]cos(2πfn) and Q = Σ z[n]sin(2πfn) are jointly Gaussian with these variances and covariance.
    let c = 0, s = 0, cs = 0;
    for (let n = 0; n < N; n++) { const a = Math.cos(2 * Math.PI * f * n), b = Math.sin(2 * Math.PI * f * n); c += a * a; s += b * b; cs += a * b; }
    assert.ok(Math.abs(c - N / 2) < 1e-9 && Math.abs(s - N / 2) < 1e-9 && Math.abs(cs) < 1e-9, `N=${N}`);
    // Uncorrelated jointly Gaussian R, Q are independent. E of the periodogram (R² + Q²)/N and of its square,
    // by a midpoint-rule integral against the two-dimensional Gaussian density.
    const K = 600, L = 9;
    let m0 = 0, mean1 = 0, second1 = 0;
    for (let i = 0; i < K; i++) for (let k = 0; k < K; k++) {
      const g = -L + 2 * L * (i + 0.5) / K, h = -L + 2 * L * (k + 0.5) / K;
      const wgt = Math.exp(-(g * g + h * h) / 2), I = (c * g * g + s * h * h) / N;
      m0 += wgt; mean1 += wgt * I; second1 += wgt * I * I;
    }
    mean1 /= m0; second1 /= m0;
    assert.ok(Math.abs(mean1 - 1) < 1e-9 && Math.abs(second1 - 2) < 1e-9, `N=${N}: ${mean1}, ${second1}`);
    const gaussVar = second1 - mean1 ** 2, mixMean = EA2 * mean1, mixVar = EA4 * second1 - mixMean ** 2;
    assert.ok(Math.abs(gaussVar - 1) < 1e-8, 'A ≡ 1: variance P² = 1');
    assert.ok(Math.abs(mixMean - 1) < 1e-8 && Math.abs(mixVar - 3) < 1e-8, 'mixture: mean 1, variance 3');
  }
  // Seeded simulation of the periodogram itself, with its own generator.
  let st = 0x2545f491;
  const u = () => { st = (st + 0x6d2b79f5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const N = 8, trials = 40000, stats = {gauss: [0, 0], mix: [0, 0]};
  for (let t = 0; t < trials; t++) {
    const z = Array.from({length: N}, gauss), A = u() < 0.5 ? 0 : Math.SQRT2;
    for (const [key, scale] of [['gauss', 1], ['mix', A]]) {
      let re = 0, im = 0;
      for (let n = 0; n < N; n++) { re += scale * z[n] * Math.cos(2 * Math.PI * f * n); im -= scale * z[n] * Math.sin(2 * Math.PI * f * n); }
      const I = (re * re + im * im) / N;
      stats[key][0] += I; stats[key][1] += I * I;
    }
  }
  const mv = ([s1, s2]) => [s1 / trials, s2 / trials - (s1 / trials) ** 2];
  const [gm, gv] = mv(stats.gauss), [mm, mvv] = mv(stats.mix);
  assert.ok(Math.abs(gm - 1) < 0.03 && Math.abs(gv - 1) < 0.1, `Gaussian: mean ${gm}, variance ${gv}`);
  assert.ok(Math.abs(mm - 1) < 0.05 && Math.abs(mvv - 3) < 0.3, `mixture: mean ${mm}, variance ${mvv}`);
});

test('the reference sheet ties the interior variance statement to the real Gaussian model', () => {
  const ref = readFileSync(new URL('../site/reference.html', import.meta.url), 'utf8');
  for (const id of ['ref-periodogram-1', 'ref-periodogram-3']) {
    const body = ref.match(new RegExp(`<article class="ref-entry" id="${id}"[\\s\\S]*?</article>`))[0];
    assert.match(body, /continuous PSD/, id);
    assert.match(body, /real, zero-mean Gaussian process/, id);
    assert.match(body, /0 &lt; f &lt; ½ \(f in cycles\/sample\)/, id);
  }
  assert.match(ref, /<strong>Averaging segments\.<\/strong>[^<]*when the segment estimates are effectively independent/);
  assert.match(ref, /<strong>Asymptotic variance\.<\/strong> A continuous PSD makes the periodogram asymptotically unbiased; on its own it does not fix the variance\./);
});
