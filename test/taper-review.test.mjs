// Regression tests for the review of the taper bias/variance lesson: the variance follows
// (E P̂)², not P², where leakage dominates; the ensemble standard error; and the wording.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {taper, truePsd, ensemble, derivationSteps} from '../site/visualizations/taper-engine.js';

const html = readFileSync(new URL('../site/visualizations/taper-bias-variance.html', import.meta.url), 'utf8');

test('where leakage dominates, a taper lowers the variance itself (simulated, not from the exact formula)', () => {
  const P2 = truePsd('ar4', 0.4) ** 2;
  const rect = ensemble('ar4', 'rectangular', 128, 200, 11, [0.4]).extra[0];
  const hann = ensemble('ar4', 'hann', 128, 200, 11, [0.4]).extra[0];
  assert.ok(rect.variance > 1e4 * P2, `rectangular: Var ${rect.variance} vs P² ${P2}`);
  assert.ok(hann.variance < 2 * P2 && hann.variance > 0.5 * P2, `Hann: Var ${hann.variance} vs P² ${P2}`);
  // the relative spread is about 1 for both
  for (const e of [rect, hann]) { const r = e.variance / e.mean ** 2; assert.ok(r > 0.6 && r < 1.5, `ratio ${r}`); }
});

test('ensemble ratio Var/E² has standard error near √(8/R) inside the band, not √(5/R)', () => {
  const R = 100, N = 64, vals = [];
  for (let s = 1; s <= 40; s++) {
    const e = ensemble('white', 'rectangular', N, R, s * 104729);
    for (let k = 10; k <= 54; k += 4) vals.push(e.variance[k]); // E P̂ = 1 exactly for unit white noise
  }
  const m = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / (vals.length - 1));
  assert.ok(Math.abs(sd / Math.sqrt(8 / R) - 1) < 0.15, `sd ${sd} vs √(8/R) ${Math.sqrt(8 / R)}`);
  assert.ok(sd > 1.1 * Math.sqrt(5 / R));
});

test('the lesson ties the variance to (E P̂)² and qualifies the limit', () => {
  assert.doesNotMatch(html, /Var P̂\(f\) ≈ P²\(f\) with or without a taper/);
  assert.doesNotMatch(html, /√\(5\/R\)/);
  assert.match(html, /√\(8\/R\)/);
  assert.match(html, /tends to P²\(f\), not to zero/);
  const last = derivationSteps('ar4', 'hann', 128, 0.2).at(-1);
  assert.match(last.formula, /\(E P̂\(f\)\)²/);
  assert.match(last.detail, /Var P̂\(f\) → P²\(f\), not 0/);
  assert.match(html, /one degree of freedom, so Var = 2\(E P̂\)²/);
  assert.doesNotMatch(html, /course staff/i);
});
