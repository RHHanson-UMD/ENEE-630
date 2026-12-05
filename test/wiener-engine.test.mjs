import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../site/visualizations/wiener-engine.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''}: ${a} vs ${b}`);
const CASES = [[0.6, -0.4, 0.2], [0.8, 0.5, 0.04], [-0.7, 0.3, 1.2], [0.9, -0.9, 0], [0.2, 0.85, 0.6], [0, 0, 0.5]];

// Independent references: impulse-response sums (no Yule–Walker), and the partial-fraction closed form.
function bruteStats(alpha, beta, noise, L = 4000) {
  const h = new Float64Array(L);              // u = v * h, h[i] = Σ_{j=0}^{i} α^j β^{i−j}
  for (let i = 0; i < L; i++) { let s = 0; for (let j = 0; j <= i; j++) s += alpha ** j * beta ** (i - j); h[i] = s; }
  const ru = k => { let s = 0; for (let i = 0; i + k < L; i++) s += h[i] * h[i + k]; return s; };
  const g = i => alpha ** i;                  // d = v * g
  const p = k => { let s = 0; for (let i = 0; i + k < L; i++) s += h[i] * g(i + k); return s; };   // E{u[n−k] d[n]}
  let sd2 = 0; for (let i = 0; i < L; i++) sd2 += g(2 * i);
  return {ru: [ru(0), ru(1)], R: [[ru(0) + noise, ru(1)], [ru(1), ru(0) + noise]], p: [p(0), p(1)], sd2};
}
const closedRu = (a, b, k) => (a ** (k + 1) / (1 - a * a) - b ** (k + 1) / (1 - b * b)) / ((a - b) * (1 - a * b));

test('parameter validation throws RangeError', () => {
  for (const bad of [{alpha: 0.95, beta: 0, noise: 0.2}, {alpha: 0, beta: -1, noise: 0.2}, {alpha: 0, beta: 0, noise: -0.1}, {alpha: NaN, beta: 0, noise: 0.2}, {alpha: 0, beta: 0, noise: 3}])
    assert.throws(() => W.model(bad), RangeError);
  const m = W.model({alpha: 0.6, beta: -0.4, noise: 0.2});
  for (const a of [[1], [1, NaN], 'ab']) assert.throws(() => W.cost(m, a), RangeError);
  assert.throws(() => W.simulate(m, 5, 1), RangeError);
  assert.throws(() => W.normals(-1), RangeError);
});

test('second-order statistics match impulse-response sums and the partial-fraction closed form', () => {
  for (const [alpha, beta, noise] of CASES) {
    const m = W.model({alpha, beta, noise}), B = bruteStats(alpha, beta, noise);
    close(m.sd2, 1 / (1 - alpha * alpha), 1e-12, 'AR(1) σ_d² = σ_v²/(1 − α²)');
    close(m.sd2, B.sd2, 1e-9, 'σ_d² sum');
    for (let i = 0; i < 2; i++) { close(m.ru[i], B.ru[i], 1e-9, `r_u[${i}]`); close(m.p[i], B.p[i], 1e-9, `p[${i}]`); }
    if (Math.abs(alpha - beta) > 1e-6) for (let k = 0; k < 2; k++) close(m.ru[k], closedRu(alpha, beta, k), 1e-12, `closed r_u[${k}]`);
    assert.equal(m.R[0][1], m.R[1][0]); assert.equal(m.R[0][0], m.R[1][1]);
  }
});

test('the optimum solves R a = p, and J(a_o) = σ_d² − pᵀa_o is the minimum', () => {
  let g = W.normals(11);
  for (const [alpha, beta, noise] of CASES) {
    const m = W.model({alpha, beta, noise}), a = m.aOpt;
    close(m.R[0][0] * a[0] + m.R[0][1] * a[1], m.p[0], 1e-12, 'row 0'); close(m.R[1][0] * a[0] + m.R[1][1] * a[1], m.p[1], 1e-12, 'row 1');
    close(W.cost(m, a), m.sd2 - (m.p[0] * a[0] + m.p[1] * a[1]), 1e-12, 'J_min');
    close(W.cost(m, a), m.Jmin, 1e-12);
    assert.ok(m.Jmin > 0 || noise === 0, 'positive J_min with noise');
    for (let t = 0; t < 200; t++) {
      const b = [a[0] + 2 * g(), a[1] + 2 * g()], d = [b[0] - a[0], b[1] - a[1]];
      const J = W.cost(m, b);
      assert.ok(J >= m.Jmin - 1e-12);
      // Perfect square: J = σ_d² − pᵀR⁻¹p + (Ra − p)ᵀR⁻¹(Ra − p), and equivalently J_min + (a − a_o)ᵀR(a − a_o).
      const e = W.orthogonality(m, b).map(v => -v), Ri = [[m.R[1][1] / m.det, -m.R[0][1] / m.det], [-m.R[1][0] / m.det, m.R[0][0] / m.det]];
      const quad = e[0] * (Ri[0][0] * e[0] + Ri[0][1] * e[1]) + e[1] * (Ri[1][0] * e[0] + Ri[1][1] * e[1]);
      const pRp = m.p[0] * (Ri[0][0] * m.p[0] + Ri[0][1] * m.p[1]) + m.p[1] * (Ri[1][0] * m.p[0] + Ri[1][1] * m.p[1]);
      close(J, m.sd2 - pRp + quad, 1e-9, 'perfect square');
      close(J, m.Jmin + d[0] * (m.R[0][0] * d[0] + m.R[0][1] * d[1]) + d[1] * (m.R[1][0] * d[0] + m.R[1][1] * d[1]), 1e-9, 'quadratic about a_o');
    }
  }
});

test('orthogonality: E{e x[n−k]} vanishes at the optimum only, and σ_d² = J_min + Var(d̂_opt)', () => {
  for (const [alpha, beta, noise] of CASES) {
    const m = W.model({alpha, beta, noise}), o = W.orthogonality(m, m.aOpt);
    assert.ok(Math.abs(o[0]) < 1e-12 && Math.abs(o[1]) < 1e-12);
    const off = W.orthogonality(m, [m.aOpt[0] + 0.1, m.aOpt[1]]);
    assert.ok(Math.hypot(...off) > 1e-3);
    close(m.sd2, m.Jmin + W.outputPower(m, m.aOpt), 1e-12, 'decomposition');
    close(W.orthogonality(m, [0, 0])[0], m.p[0], 0, 'a = 0 gives p');
  }
});

test('contours are level sets of J', () => {
  const m = W.model({alpha: 0.6, beta: -0.4, noise: 0.2});
  assert.deepEqual(W.contour(m, m.Jmin - 0.1), []);
  for (const lvl of [m.Jmin + 0.05, m.Jmin + 1, m.Jmin + 4]) for (const a of W.contour(m, lvl, 60)) close(W.cost(m, a), lvl, 1e-9, 'level');
});

test('Monte Carlo agrees with the exact statistics (seeded; tolerances from the standard error)', () => {
  for (const [alpha, beta, noise] of [[0.6, -0.4, 0.2], [-0.7, 0.3, 1.2]]) {
    const m = W.model({alpha, beta, noise}), N = 200000, {d, x} = W.simulate(m, N, 2024);
    let r0 = 0, r1 = 0, p0 = 0, p1 = 0, s = 0;
    for (let n = 1; n < N; n++) { r0 += x[n] * x[n]; r1 += x[n] * x[n - 1]; p0 += x[n] * d[n]; p1 += x[n - 1] * d[n]; s += d[n] * d[n]; }
    const c = N - 1;
    // With |poles| ≤ 0.7 the effective sample size is above N/10, so these sample moments have standard
    // errors below about 0.02; 0.05 is a 2.5σ-or-more margin.
    close(r0 / c, m.R[0][0], 0.05, 'r_x(0)'); close(r1 / c, m.R[0][1], 0.05, 'r_x(1)');
    close(p0 / c, m.p[0], 0.05, 'p_0'); close(p1 / c, m.p[1], 0.05, 'p_1'); close(s / c, m.sd2, 0.05, 'σ_d²');
    const mc = W.monteCarlo(m, m.aOpt, {N: 50000, seed: 9});
    for (let k = 0; k < 2; k++) assert.ok(Math.abs(mc.orth[k]) < 0.03, `orth ${k}: ${mc.orth[k]}`);
    close(mc.J, m.Jmin, 0.03, 'MC J_min');
  }
  // Same seed, same record.
  const m = W.model({alpha: 0.6, beta: -0.4, noise: 0.2});
  assert.deepEqual(W.monteCarlo(m, [0.5, 0.1], {N: 500, seed: 3}), W.monteCarlo(m, [0.5, 0.1], {N: 500, seed: 3}));
});

test('practice problems have integer data, a positive J_min and a correct optimum', () => {
  for (let seed = 0; seed < 300; seed++) {
    const P = W.practiceProblem(seed), [[r0, r1]] = P.R;
    assert.ok(Number.isInteger(r0) && Number.isInteger(r1) && Math.abs(r1) < r0 && r1 !== 0);
    assert.ok(P.Jmin > 0);
    close(r0 * P.aOpt[0] + r1 * P.aOpt[1], P.p[0], 1e-12); close(r1 * P.aOpt[0] + r0 * P.aOpt[1], P.p[1], 1e-12);
    // Avoid-list values never appear.
    assert.notDeepEqual(P.R, [[1.1, 0.5], [0.5, 1.1]]);
  }
});
