import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, MAX_N, acf, impulse, toeplitz, gramSchmidt, ldlt, unitLowerInverse, innovations, predictorFromRow, realizations, sampleCorr, maxOffDiag, solve, estimation, practiceProblem } from '../site/visualizations/innovations-engine.js';
import { levinson } from '../site/visualizations/levinson-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const KEYS = Object.keys(PRESETS);

test('the closed-form autocorrelations match Σ h[n]h[n+k] from the impulse response', () => {
  for (const key of KEYS) {
    const r = acf(key, 12), h = impulse(key, 4000);
    for (let k = 0; k <= 12; k++) close(r[k], h.slice(0, 4000 - k).reduce((s, v, n) => s + v * h[n + k], 0), 1e-10, `${key} r[${k}]`);
  }
});

test('L D Lᵀ reproduces R to 1e−10, L is unit lower-triangular and D > 0', () => {
  for (const key of KEYS) for (let N = 3; N <= MAX_N; N++) {
    const r = acf(key, N), R = toeplitz(r, N), { L, D } = gramSchmidt(r, N), B = ldlt(L, D);
    R.forEach((row, i) => row.forEach((v, j) => close(B[i][j], v, 1e-10, `${key} N=${N} (${i},${j})`)));
    L.forEach((row, i) => row.forEach((v, j) => { if (j > i) assert.equal(v, 0); if (j === i) assert.equal(v, 1); }));
    assert.ok(D.every(d => d > 0));
    const Li = unitLowerInverse(L); Li.forEach((row, i) => row.forEach((_, j) => close(row.reduce((s, v, k) => s + v * L[k][j], 0), i === j ? 1 : 0, 1e-12)));
  }
});

test('D matches the Levinson–Durbin error powers, and the rows of L⁻¹ are the forward prediction-error filters', () => {
  for (const key of KEYS) {
    const r = acf(key, MAX_N), { L, D } = gramSchmidt(r, MAX_N), Li = unitLowerInverse(L), lev = levinson(r, MAX_N - 1);
    assert.equal(lev.status, 'valid');
    for (let m = 0; m < MAX_N; m++) {
      close(D[m], lev.orders[m].P, 1e-10, `${key} P${m}`);
      predictorFromRow(Li, m).forEach((v, k) => close(v, lev.orders[m].a[k], 1e-10, `${key} a${m},${k}`));
    }
  }
});

test('the innovations are uncorrelated across realizations (fixed seed), while u is not', () => {
  const M = 4000, N = 8;
  for (const key of KEYS) {
    const r = acf(key, N), { L, D } = gramSchmidt(r, N), X = realizations(key, N, M, 630), A = X.map(u => innovations(u, L));
    const Su = sampleCorr(X), Sa = sampleCorr(A);
    assert.ok(maxOffDiag(Sa.rho) < 4 / Math.sqrt(M), `${key} ${maxOffDiag(Sa.rho)}`);
    assert.ok(maxOffDiag(Su.rho) > 0.2, key);
    D.forEach((d, n) => close(Sa.C[n][n] / d, 1, 0.1, `${key} var α(${n})`));
  }
});

test('the sum of separate projections onto α(0..n) equals the direct LMMSE estimate to 1e−10', () => {
  for (const key of KEYS) for (const s of [1, 2, 3]) for (const N of [3, 6, MAX_N]) {
    const r = acf(key, N + s), [u] = realizations(key, N, 1, 17 + s), E = estimation(r, N, s, u);
    for (const st of E.steps) { close(st.est, st.direct, 1e-10, `${key} s=${s} n=${st.n}`); close(st.mse, st.directMse, 1e-10); }
    for (let n = 1; n < N; n++) assert.ok(E.steps[n].mse <= E.steps[n - 1].mse + 1e-12);
    // The update when one more sample arrives: d̂ₙ = d̂ₙ₋₁ + (g_n / D_n) α(n), with the earlier coefficients unchanged.
    for (let n = 1; n < N; n++) close(E.steps[n].est - E.steps[n - 1].est, E.coef[n] * E.alpha[n], 1e-12);
  }
  const w = solve([[4, 1], [1, 3]], [1, 2]); close(4 * w[0] + w[1], 1, 1e-14); close(w[0] + 3 * w[1], 2, 1e-14);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 300; s++) {
    const P = practiceProblem(s), { L, D } = gramSchmidt([P.r0, P.r1], 2);
    close(P.answers.l10, L[1][0], 1e-15); close(P.answers.D1, D[1], 1e-12); close(P.answers.alpha1, innovations([P.u0, P.u1], L)[1], 1e-15);
    assert.ok(Math.abs(P.r1) < P.r0);
  }
});
