import test from 'node:test';
import assert from 'node:assert/strict';
import { conv, matMulP, prError, dct, rotations, PRESETS, paraunitaryE, filtersFromE, analysisPolyphase, synthesisPolyphase, prototype, makeBank, dtftC, aliasSummary, runBank, dftBankPolyphase, dftCounts, randomInput, reconstruction, allpass, practiceProblem } from '../site/visualizations/mchannel-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const ANGLES = [0, 25, 61, 140];
const real = taps => taps.map(([re]) => re);

test('building blocks are orthogonal: DCT, rotations, and a paraunitary E(z) with Ẽ(z)E(z) = I', () => {
  for (const M of [3, 4, 5, 6, 7, 8]) for (const V of [dct(M), rotations(M, 33)]) for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) close(V[i].reduce((s, v, k) => s + v * V[j][k], 0), +(i === j), 1e-12);
  const E = paraunitaryE(4, 2, 25), Et = E[0].map((_, j) => E.map(row => row[j].slice().reverse())); // Ẽ(z) times z^{−K}
  const P = prError(matMulP(Et, E)); assert.ok(P.err < 1e-12, `${P.err}`); close(P.c, 1, 1e-12); assert.equal(P.m, 2);
});

test('for the PR presets, R(z)E(z) = z^{−m₀} I to 1e−10 at every angle; the rounded preset is not PR', () => {
  for (const key of ['pu3', 'pu4']) for (const deg of ANGLES) {
    const b = makeBank(key, deg), E = analysisPolyphase(b.H.map(real), b.M), R = synthesisPolyphase(b.F.map(real), b.M), P = prError(matMulP(R, E));
    assert.ok(P.err < 1e-10, `${key} θ=${deg}: ${P.err}`); close(P.c, 1, 1e-10); assert.equal(P.m, PRESETS[key].stages);
  }
  const q = makeBank('pu6q'), P = prError(matMulP(synthesisPolyphase(q.F.map(real), 6), analysisPolyphase(q.H.map(real), 6))); assert.ok(P.err > 1e-4 && P.err < 0.05, `${P.err}`);
});

test('the aliasing energy is zero to 1e−10 for alias-free presets, and nonzero otherwise', () => {
  for (const key of ['pu3', 'pu4']) for (const deg of ANGLES) { const S = aliasSummary(makeBank(key, deg)); assert.ok(S.energy < 1e-10, `${key} ${deg}: ${S.energy}`); close(S.tMin, 1, 1e-10); close(S.tMax, 1, 1e-10); }
  assert.ok(aliasSummary(makeBank('pu6q')).energy > 1e-8); assert.ok(aliasSummary(makeBank('dft5')).energy > 1e-6);
});

test('running the bank: PR presets give y[n] = x[n − d] with d = L − 1, and the rounded preset does not', () => {
  const x = randomInput(200, 7);
  for (const key of ['pu3', 'pu4']) { const b = makeBank(key, 40), { y } = runBank(b, x), R = reconstruction(x, y); assert.ok(R.err < 1e-10, `${key}: ${R.err}`); close(R.c, 1, 1e-10); assert.equal(R.d, b.H[0].length - 1); }
  const b = makeBank('pu6q'), R = reconstruction(x, runBank(b, x).y); assert.ok(R.err > 1e-4);
});

test('the DFT bank: polyphase plus DFT equals direct filtering and decimation to 1e−10; counts are closed-form', () => {
  for (const [M, N] of [[3, 12], [5, 20], [8, 33]]) {
    const p = prototype(M, N), x = randomInput(120, M), H = Array.from({ length: M }, (_, k) => p.map((v, n) => [v * Math.cos(2 * Math.PI * k * n / M), v * Math.sin(2 * Math.PI * k * n / M)]));
    const direct = runBank({ M, H, F: H }, x).subbands, poly = dftBankPolyphase(p, M, x, direct[0].length);
    for (let k = 0; k < M; k++) direct[k].forEach(([re, im], m) => { close(re, poly[k][m][0], 1e-10, `M=${M} k=${k} m=${m}`); close(im, poly[k][m][1], 1e-10); });
    for (let k = 0; k < M; k++) { const peak = Math.hypot(...dtftC(H[k], 2 * Math.PI * k / M)), zero = Math.hypot(...dtftC(H[k], 2 * Math.PI * k / M + Math.PI)); assert.ok(peak > 0.9 && zero < 0.05, `${M} ${k}`); }
    const C = dftCounts(M, N); assert.deepEqual([C.fullRate, C.kept, C.polyphase], [2 * M * M * N, 2 * M * N, N + 2 * M * M]); assert.ok(C.polyphase < C.kept);
  }
});

test('the first-order all-pass section has |A| = 1 on the unit circle to 1e−12; the delay is −dφ/dω', () => {
  for (const a of [-0.9, -0.3, 0, 0.5, 0.95]) for (let i = 0; i <= 200; i++) {
    const w = (Math.PI * i) / 200, A = allpass(a, w); close(A.mag, 1, 1e-12);
    if (i > 0 && i < 200) { const h = 1e-6, d = -(allpass(a, w + h).phase - allpass(a, w - h).phase) / (2 * h); if (Math.abs(d) < 50) close(A.delay, d, 1e-5, `a=${a} w=${w}`); }
  }
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) { const P = practiceProblem(s); assert.equal(P.answers.kept, 2 * P.M * P.N); assert.equal(P.answers.polyphase, P.N + 2 * P.M * P.M); close(P.answers.centre, 2 * P.k / P.M, 0); assert.ok(P.k >= 1 && P.k < P.M); }
});
