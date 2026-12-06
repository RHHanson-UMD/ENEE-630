import test from 'node:test';
import assert from 'node:assert/strict';
import { atten, kaiserLength, bellangerLength, kaiserBeta, besselI0, amplitude, ripples, designLowpass, IFIR_SPECS, maxStretch, ifir, ifirSweep, M_CHOICES, factorizations, stagePlan, optimize, practiceProblem } from '../site/visualizations/ifir-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);

test('length estimates scale like 1/Δω; Bessel and β are standard', () => {
  close(besselI0(0), 1, 0); close(besselI0(2), 2.2795853023360673, 1e-14);
  close(kaiserBeta(60), 0.1102 * 51.3, 1e-12); assert.equal(kaiserBeta(20), 0);
  for (const [dp, ds] of [[0.02, 0.002], [0.05, 0.01]]) {
    const a = kaiserLength(0.1, dp, ds), b = kaiserLength(0.05, dp, ds), c = bellangerLength(0.1, dp, ds), d = bellangerLength(0.05, dp, ds);
    assert.ok(Math.abs((b - 1) / (a - 1) - 2) < 0.05 && Math.abs(d / c - 2) < 0.05, `${a} ${b} ${c} ${d}`);
  }
  assert.equal(kaiserLength(0.1, 0.02, 0.0002), Math.ceil((atten(0.0002) - 7.95) / 0.2285) + 1);
});

test('Kaiser designs meet their specs on a dense grid, and are symmetric', () => {
  for (const [wp, ws, dp, ds] of [[0.2, 0.3, 0.02, 0.002], [0.5, 0.7, 0.05, 0.01], [1.0, 1.2, 0.001, 0.0001]]) {
    const D = designLowpass(wp, ws, dp, ds), R = ripples(w => amplitude(D.h, w), wp, ws, 20001);
    assert.ok(R.dp <= dp && R.ds <= ds, `${wp}: ${R.dp} ${R.ds}`);
    D.h.forEach((v, i) => close(v, D.h[D.h.length - 1 - i], 1e-15));
    assert.ok(D.N >= kaiserLength(ws - wp, dp, ds) && D.N <= 1.3 * kaiserLength(ws - wp, dp, ds) + 4, `${D.N}`);
  }
  assert.throws(() => designLowpass(0.3, 0.2, 0.01, 0.01), RangeError);
});

test('IFIR designs meet the passband and stopband specs on a dense grid, for every preset and stretch', () => {
  for (const [key, S] of Object.entries(IFIR_SPECS)) for (let M = 1; M <= maxStretch(S); M++) {
    const r = ifir(S, M), A = w => amplitude(r.G.h, M * w) * (r.I ? amplitude(r.I.h, w) : 1), R = ripples(A, S.wp, S.ws, 40001);
    assert.ok(R.dp <= S.dp && R.ds <= S.ds, `${key} M=${M}: ${R.dp} ${R.ds}`);
    if (M > 1) { close(r.iStop, 2 * Math.PI / M - S.ws, 1e-15); assert.equal(r.total, r.G.N + r.I.N); }
  }
  assert.throws(() => ifir(IFIR_SPECS.narrow, maxStretch(IFIR_SPECS.narrow) + 1), RangeError);
});

test('IFIR with the best stretch costs well under the direct design', () => {
  for (const [key, S] of Object.entries(IFIR_SPECS)) { const { rows, best } = ifirSweep(S); assert.ok(best.M > 1 && best.total < 0.6 * rows[0].total, `${key}: ${best.M} ${best.total} vs ${rows[0].total}`); }
});

test('multistage: factorizations, closed-form stage counts, and the best plan beats single stage for every M ≥ 8', () => {
  assert.deepEqual(factorizations(8).map(f => f.join('·')).sort(), ['2·2·2', '2·4', '4·2', '8'].sort());
  for (const f of factorizations(40)) assert.equal(f.reduce((a, b) => a * b, 1), 40);
  const fp = 0.8 / (2 * 20), P = stagePlan([4, 5], fp, 0.02, 0.0005), fs = 1 / 40, Ad = atten(0.0005);
  const dw1 = 2 * Math.PI * (1 / 4 - fs - fp), dw2 = 2 * Math.PI * (1 / 20 - fs - fp) / (1 / 4);
  assert.equal(P.stages[0].N, Math.ceil((Ad - 7.95) / (2.285 * dw1)) + 1); assert.equal(P.stages[1].N, Math.ceil((Ad - 7.95) / (2.285 * dw2)) + 1);
  close(P.rate, P.stages[0].N / 4 + P.stages[1].N / 20, 1e-12);
  const S1 = stagePlan([20], fp, 0.02, 0.0005); close(S1.rate, S1.stages[0].N / 20, 1e-12); close(S1.stages[0].dw, 2 * Math.PI * (1 / 20 - fs - fp), 1e-15);
  for (const M of M_CHOICES) for (const rho of [0.5, 0.8, 0.9]) for (const [dp, ds] of [[0.02, 0.0005], [0.001, 0.0001]]) {
    const O = optimize(M, rho / (2 * M), dp, ds); assert.ok(O.best.rate < O.single.rate, `M=${M} ρ=${rho}`);
  }
  assert.ok(M_CHOICES.every(M => M % 3 && M % 7));
  assert.throws(() => stagePlan([4, 5], 0.03, 0.02, 0.0005), RangeError);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 300; s++) {
    const P = practiceProblem(s), d = 10 ** (-P.A / 20), L = dw => Math.ceil((P.A - 7.95) / (2.285 * dw * Math.PI)) + 1;
    assert.equal(P.answers.direct, L(P.ws - P.wp)); assert.equal(P.answers.G, L(P.M * (P.ws - P.wp))); assert.equal(P.answers.I, L(2 / P.M - P.ws - P.wp));
    assert.ok(P.M * P.ws < 1 && d < 0.02); close(atten(d), P.A, 1e-12);
  }
});
