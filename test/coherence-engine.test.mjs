import test from 'node:test';
import assert from 'node:assert/strict';
import {
  welchBound, sparsityLimit, largestCoveredS, rowOrder, partialInverseDFT, complexCoherence, coherenceCurve, gaussianRows,
  ompComplex, cMatVec, toneTheta, toneRecovery, DESIGN, TONES,
} from '../site/visualizations/coherence-engine.js';
import { gaussian, coherence } from '../site/visualizations/sparse-engine.js';
import { PRESETS } from '../site/visualizations/greedy-engine.js';

const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

/** Independent coherence of a real matrix: normalize columns, then the largest off-diagonal |Gram| entry. */
function realMu(A) {
  const N = A.length, l = A[0].length, cols = [];
  for (let j = 0; j < l; j++) { let n = 0; for (let i = 0; i < N; i++) n += A[i][j] ** 2; n = Math.sqrt(n); cols.push(A.map(r => r[j] / n)); }
  let m = 0;
  for (let a = 0; a < l; a++) for (let b = 0; b < a; b++) { let g = 0; for (let i = 0; i < N; i++) g += cols[a][i] * cols[b][i]; m = Math.max(m, Math.abs(g)); }
  return m;
}
/** Independent coherence of a partial inverse DFT from its kept times: max over shifts d ≠ 0 of |(1/M)Σ e^{j2πn d/ℓ}|. */
function shiftMu(rows, l) {
  let m = 0;
  for (let d = 1; d < l; d++) { let re = 0, im = 0; for (const n of rows) { re += Math.cos(2 * Math.PI * n * d / l); im += Math.sin(2 * Math.PI * n * d / l); } m = Math.max(m, Math.hypot(re, im) / rows.length); }
  return m;
}

test('Welch bound: hand values, the square case and invalid sizes', () => {
  close(welchBound(16, 64), Math.sqrt(48 / (16 * 63)), 1e-15);
  close(welchBound(16, 64), 0.21822, 5e-6);
  close(welchBound(32, 64), 0.12599, 5e-6);
  close(welchBound(1, 64), 1, 1e-15);   // one row: all columns are parallel
  close(welchBound(64, 64), 0, 0);      // a square unitary matrix has coherence 0
  for (const [N, l] of [[0, 64], [65, 64], [2.5, 64], [1, 1]]) assert.throws(() => welchBound(N, l), RangeError);
});

test('the coherence condition readout ½(1 + 1/μ) and the largest s it covers (strict inequality)', () => {
  close(sparsityLimit(0.05), 10.5);
  close(sparsityLimit(0.2), 3);
  close(sparsityLimit(1), 1);
  assert.equal(largestCoveredS(0.05), 10);
  assert.equal(largestCoveredS(0.2), 2);   // s < 3 strictly
  assert.equal(largestCoveredS(0.19), 3);
  for (const mu of [0, -0.1, 1.5, NaN]) assert.throws(() => sparsityLimit(mu), RangeError);
});

test('the coherent 3 × 4 example: μ(X) = 53/(3√369) and ½(1 + 1/μ(X)) below 2', () => {
  // columns 3 and 4: (2, 1, 2)/3 · (10, 13, 10)/√369
  const mu = 53 / (3 * Math.sqrt(369));
  close(mu, 0.91969, 5e-6);
  close(coherence(PRESETS.trap.X).mu, mu);
  assert.ok(sparsityLimit(mu) < 2);
  close(sparsityLimit(mu), 1.04366, 5e-6);
});

test('seeded Gaussian coherence matches an independent recomputation for every N', () => {
  const g = gaussian(DESIGN.gaussSeed), G = Array.from({ length: DESIGN.nMax }, () => Array.from({ length: DESIGN.l }, g));
  assert.deepEqual(gaussianRows(), G);
  for (const p of coherenceCurve()) close(p.gauss, realMu(G.slice(0, p.N)));
});

test('seeded partial-DFT coherence matches the shift formula and a direct complex Gram computation', () => {
  const order = rowOrder(DESIGN.l, DESIGN.rowSeed);
  assert.deepEqual(order.slice().sort((a, b) => a - b), [...Array(DESIGN.l).keys()]);
  for (const p of coherenceCurve()) close(p.dft, shiftMu(order.slice(0, p.N), DESIGN.l), 1e-12);
  // direct: build columns e^{j2πnk/ℓ}/√ℓ as complex pairs and take max |x_aᴴx_b| / (‖x_a‖‖x_b‖)
  const rows = order.slice(0, 12), l = DESIGN.l; let m = 0;
  const x = k => rows.map(n => [Math.cos(2 * Math.PI * n * k / l) / Math.sqrt(l), Math.sin(2 * Math.PI * n * k / l) / Math.sqrt(l)]);
  for (let a = 0; a < l; a++) for (let b = a + 1; b < l; b++) {
    const xa = x(a), xb = x(b); let re = 0, im = 0;
    xa.forEach(([ar, ai], i) => { const [br, bi] = xb[i]; re += ar * br + ai * bi; im += ar * bi - ai * br; });
    m = Math.max(m, Math.hypot(re, im) / (rows.length / l));
  }
  close(complexCoherence(partialInverseDFT(rows, l)), m, 1e-12);
  // all 64 rows: the unitary inverse DFT has orthogonal columns
  close(complexCoherence(partialInverseDFT([...Array(l).keys()], l)), 0, 1e-12);
});

test('both measured coherences respect the Welch bound for every N', () => {
  for (const p of coherenceCurve()) { assert.ok(p.gauss >= p.welch - 1e-12, `${p.N}`); assert.ok(p.dft >= p.welch - 1e-12, `${p.N}`); }
});

test('compressed sampling: the samples equal x = W*θ₀ at the kept times', () => {
  const R = toneRecovery(16), l = DESIGN.l;
  R.rows.forEach((n, i) => {
    let re = 0, im = 0; for (const t of TONES) { re += t.a * Math.cos(2 * Math.PI * t.k * n / l); im += t.a * Math.sin(2 * Math.PI * t.k * n / l); }
    close(R.y.re[i], re / Math.sqrt(l)); close(R.y.im[i], im / Math.sqrt(l));
  });
});

test('compressed sampling: OMP recovers the three tones exactly at N = 16 although the condition fails there', () => {
  const R = toneRecovery(16);
  assert.deepEqual(R.got, [6, 23, 45]);
  assert.ok(R.exact);
  for (let k = 0; k < DESIGN.l; k++) { close(R.run.theta.re[k], R.theta0.re[k], 1e-10); close(R.run.theta.im[k], 0, 1e-10); }
  close(R.run.rnorms[3], 0, 1e-10);
  assert.ok(!R.covered); assert.ok(R.limit < 3);
  // the first pick is the largest |x_kᴴ ỹ|, computed directly
  const l = DESIGN.l, c = Array.from({ length: l }, (_, k) => { let re = 0, im = 0; R.rows.forEach((n, i) => { const cr = Math.cos(2 * Math.PI * n * k / l), ci = Math.sin(2 * Math.PI * n * k / l); re += cr * R.y.re[i] + ci * R.y.im[i]; im += cr * R.y.im[i] - ci * R.y.re[i]; }); return Math.hypot(re, im); });
  assert.equal(R.run.support[0], c.indexOf(Math.max(...c)));
});

test('compressed sampling: the condition holds for every N from 42 to 48 and fails at 41; OMP fails at N = 8', () => {
  for (let N = 42; N <= 48; N++) { const R = toneRecovery(N); assert.ok(R.covered, `${N}`); assert.ok(R.exact, `${N}`); }
  assert.ok(!toneRecovery(41).covered);
  const R8 = toneRecovery(8);
  assert.ok(!R8.exact); assert.equal(R8.run.support[2], 40);
  for (let N = 9; N <= 48; N++) assert.ok(toneRecovery(N).exact, `${N}`);
});

test('complex OMP: an orthonormal (full DFT) design returns any sparse vector in s steps; invalid N is rejected', () => {
  const l = 16, A = partialInverseDFT([...Array(l).keys()], l), th = { re: new Array(l).fill(0), im: new Array(l).fill(0) };
  th.re[3] = 2; th.im[3] = -1; th.re[11] = -0.5;
  const run = ompComplex(A, cMatVec(A, th), { maxIter: 2 });
  assert.deepEqual(run.support, [3, 11]);
  close(run.theta.re[3], 2, 1e-12); close(run.theta.im[3], -1, 1e-12); close(run.theta.re[11], -0.5, 1e-12);
  for (const N of [0, 65, 1.5]) assert.throws(() => toneRecovery(N), RangeError);
  assert.deepEqual(toneTheta().re.filter(v => v !== 0), TONES.map(t => t.a));
});
