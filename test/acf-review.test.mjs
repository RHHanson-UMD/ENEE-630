// Regression tests for the review of the ACF-estimation lesson: consistency needs ergodicity,
// the random-phase sinusoid at DC and Nyquist is a counterexample, and grid/round-off checks are
// reported as numerical evidence rather than proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generate, acfEstimate, trueAcf, analyze} from '../site/visualizations/acf-engine.js';

const html = readFileSync(new URL('../site/visualizations/acf-estimation.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../site/visualizations/acf-estimation.js', import.meta.url), 'utf8');
const engine = readFileSync(new URL('../site/visualizations/acf-engine.js', import.meta.url), 'utf8');
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

for (const f0 of [0, 0.5]) {
  test(`random-phase sinusoid at f0 = ${f0} is WSS but not ergodic: r̂[0] does not settle on r[0]`, () => {
    const m = {kind: 'harmonic', amp: 2, f0, sigma2: 0};
    const r0 = trueAcf(m, 0);
    const est = seeds.map(s => acfEstimate(generate(m, 256, s), 'biased', 1));
    const spread = Math.max(...est.map(r => r[0])) - Math.min(...est.map(r => r[0]));
    assert.ok(spread > 0.5 * r0, `r̂[0] across records: ${est.map(r => r[0].toFixed(3))}`);
    // each record is a constant (DC) or alternating (Nyquist) sequence: r̂[1] = ±r̂[0](N−1)/N
    for (const r of est) assert.ok(Math.abs(r[1] - (f0 === 0 ? 1 : -1) * r[0] * 255 / 256) < 1e-9);
    // a longer record does not help: same seed, N = 64 versus 256, same limit A²cos²φ
    const short = acfEstimate(generate(m, 64, 3), 'biased', 0)[0], long = acfEstimate(generate(m, 256, 3), 'biased', 0)[0];
    assert.ok(Math.abs(long - trueAcf(m, 0)) > 0.1 || Math.abs(short - long) < 1e-9);
  });
}

test('random-phase sinusoid with 0 < f0 < 1/2 is ergodic: every record approaches r[k]', () => {
  const m = {kind: 'harmonic', amp: 2, f0: 0.12, sigma2: 0};
  for (const s of seeds) {
    const r = acfEstimate(generate(m, 256, s), 'biased', 2);
    for (const k of [0, 1, 2]) assert.ok(Math.abs(r[k] - (1 - k / 256) * trueAcf(m, k)) < 0.05, `seed ${s} lag ${k}`);
  }
});

test('validity checks use round-off tolerances that scale with the data', () => {
  const verdict = a => [a.eigU[0] < -a.tolEigU, a.minCorrU < -a.tolCorrU];
  const records = [[1, 0, 1], [1, 2, 3], generate({kind: 'ar1', a: 0.9, sigma2: 1}, 40, 5), generate({kind: 'white', sigma2: 1}, 32, 9)];
  for (const x of records) for (const c of [1e-4, 1e4, 1e6]) {
    const a1 = analyze(x, {toeplitzSize: Math.min(16, x.length)}), a2 = analyze(x.map(v => v * c), {toeplitzSize: Math.min(16, x.length)});
    assert.deepEqual(verdict(a2), verdict(a1), `scale ${c}`);
    assert.ok(a2.eigB[0] >= -1e-12 * (Math.abs(a2.biased[0]) * 2 * a2.M), '1/N block is PSD up to round-off at any scale');
  }
  assert.deepEqual(verdict(analyze([1, 0, 1], {toeplitzSize: 3})), [true, true]);
  assert.doesNotMatch(js, /eigU\[0\] < -1e-9|minCorrU < -1e-9/);
});

test('the lesson qualifies consistency and does not certify nonnegativity from a grid', () => {
  assert.doesNotMatch(engine, /For any fixed k both are consistent as N → ∞\./);
  assert.match(engine + html, /ergodicity condition/);
  assert.match(html, /counterexample at f₀ = 0 or ½/);
  assert.doesNotMatch(js, /Both estimates are valid autocorrelations for this record/);
  assert.match(js, /A finite frequency grid cannot prove nonnegativity between grid points/);
  assert.match(html, /one line of power A²\/2 at f₀ = 0 or ½/);
  // Real Gaussian data: the periodogram variance limit doubles at f = 0 and ½ (complementary covariance term).
  assert.match(html, /0 &lt; f &lt; ½ tends to P²\(f\)[^<]*at f = 0 or ½ \(real data\) to 2P²\(f\)/);
});
