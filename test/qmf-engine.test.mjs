import test from 'node:test';
import assert from 'node:assert/strict';
import {
  add, scale, modulate, monomial, freq, mag, groupDelay, response, distortionAlias, aliasCancelling, qmfPartner, wAndT, makeBank,
  requirements, bankDirect, bankPolyphase, matMul, det, adj, buildE, polyphasePR, detRoots, randomE, windowedLowpass, crossoverLowpass, tAtHalfPi,
  PRESETS, CUSTOM_H1, FACTOR_PRESETS, allpass, practiceProblem, randomInput, createUniform, maxAbsDiff,
} from '../site/visualizations/qmf-engine.js';

const randTaps = (r, n) => Array.from({ length: n }, () => Math.round((2 * r() - 1) * 100) / 100);
const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

/** Independent reference: X̂(e^{jω}) evaluated directly from the four filter responses. */
function refTA(bank, w) {
  const c = (h, ww) => freq(h, ww), mul = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
  const T = mul([0.5, 0], [mul(c(bank.F0, w), c(bank.H0, w))[0] + mul(c(bank.F1, w), c(bank.H1, w))[0], mul(c(bank.F0, w), c(bank.H0, w))[1] + mul(c(bank.F1, w), c(bank.H1, w))[1]]);
  const A0 = mul(c(bank.F0, w), c(bank.H0, w + Math.PI)), A1 = mul(c(bank.F1, w), c(bank.H1, w + Math.PI));
  return { T, A: [(A0[0] + A1[0]) / 2, (A0[1] + A1[1]) / 2] };
}

test('T and A coefficients agree with the frequency-domain definition', () => {
  const r = createUniform(3);
  for (let i = 0; i < 20; i++) {
    const bank = { H0: randTaps(r, 2 + (i % 5)), H1: randTaps(r, 3), F0: randTaps(r, 4), F1: randTaps(r, 2 + (i % 3)) }, { T, A } = distortionAlias(bank);
    for (const w of [0, 0.4, 1.3, 2.2, Math.PI]) {
      const ref = refTA(bank, w);
      close(freq(T, w)[0], ref.T[0], 1e-12); close(freq(T, w)[1], ref.T[1], 1e-12);
      close(freq(A, w)[0], ref.A[0], 1e-12); close(freq(A, w)[1], ref.A[1], 1e-12);
    }
  }
});

test('the alias-cancelling synthesis makes every coefficient of A exactly zero, for random analysis pairs', () => {
  const r = createUniform(17);
  const ints = n => Array.from({ length: n }, () => Math.round((2 * r() - 1) * 50));
  for (let i = 0; i < 60; i++) {
    // integer taps: every product and sum is exact, so the cancellation is exactly 0
    const H0 = ints(1 + (i % 7)), H1 = ints(1 + ((i * 3) % 6)), { A } = distortionAlias(makeBank(H0, H1, 'cancel'));
    assert.ok(A.every(v => v === 0), `A = ${A}`);
    // decimal taps: zero up to floating-point rounding
    const G0 = randTaps(r, 1 + (i % 7)), G1 = randTaps(r, 1 + ((i * 3) % 6)), B = distortionAlias(makeBank(G0, G1, 'cancel')).A;
    assert.ok(B.every(v => Math.abs(v) <= 1e-15), `A = ${B}`);
  }
  const { A } = distortionAlias(makeBank([1, 2], [1, -1], 'naive'));
  assert.ok(A.some(v => v !== 0), 'the naive synthesis leaves aliasing');
});

test('T = ½[W(z) − W(−z)] with W = H0(z)H1(−z): only odd powers survive under QMF, and |T| has period π', () => {
  const r = createUniform(5);
  for (let i = 0; i < 40; i++) {
    const H0 = randTaps(r, 2 + (i % 9)), H1 = qmfPartner(H0), { T } = distortionAlias(makeBank(H0, H1)), WT = wAndT(H0, H1);
    assert.ok(maxAbsDiff(T, WT.T) <= 1e-12);
    T.forEach((v, k) => { if (k % 2 === 0) assert.equal(v, 0, `even power ${k}`); });
    for (const w of [0.2, 0.9, 1.4]) close(mag(T, w), mag(T, w + Math.PI), 1e-12);
  }
  // the relation holds for any analysis pair with the alias-cancelling synthesis
  const H0 = [0.5, -0.2, 0.9], H1 = [0.1, 0.7, -0.4, 0.3];
  assert.ok(maxAbsDiff(distortionAlias(makeBank(H0, H1)).T, wAndT(H0, H1).T) <= 1e-12);
});

test('linear-phase H0: even N gives |T(e^{jπ/2})| = 0, odd N does not', () => {
  for (const len of [3, 5, 7, 9, 11, 13]) close(tAtHalfPi(windowedLowpass(len)), 0, 1e-12);
  for (const len of [2, 4, 6, 8, 10, 12]) { assert.ok(tAtHalfPi(windowedLowpass(len)) > 1e-3, `length ${len}`); assert.ok(tAtHalfPi(crossoverLowpass(len)) > 0.3, `length ${len}`); }
  close(tAtHalfPi([0.3, 0.8, 0.3]), 0, 1e-12);
  assert.ok(tAtHalfPi([1, 1]) > 0.5);
  // the null comes from symmetry: a non-symmetric odd-length H0 does not have it
  assert.ok(tAtHalfPi([0.3, 0.8, 0.1]) > 1e-3);
});

test('requirements: Haar QMF is perfect reconstruction but a poor subband split; longer designs trade PR for selectivity', () => {
  const haar = requirements(makeBank([1, 1], qmfPartner([1, 1])));
  assert.deepEqual([haar.aliasFree, haar.amplitude, haar.phase, haar.subband, haar.efficient, haar.pr], [true, true, true, false, true, true]);
  assert.deepEqual(haar.prForm, { c: 2, m: 1 });
  const w12 = requirements(makeBank(PRESETS.wl12.H0, qmfPartner(PRESETS.wl12.H0)));
  assert.equal(w12.aliasFree, true); assert.equal(w12.phase, true); assert.equal(w12.subband, true); assert.equal(w12.pr, false);
  assert.ok(w12.rippleDb > 0.01 && w12.rippleDb < 3, `ripple ${w12.rippleDb}`);
  close(mag(PRESETS.wl12.H0, Math.PI / 2) ** 2, 0.5, 1e-9);
  const w9 = requirements(makeBank(PRESETS.wl9.H0, qmfPartner(PRESETS.wl9.H0)));
  assert.equal(w9.rippleDb, Infinity, 'even N: |T| reaches zero at π/2');
  const custom = requirements(makeBank(PRESETS.short.H0, CUSTOM_H1));
  assert.equal(custom.efficient, false); assert.equal(custom.aliasFree, true);
  assert.equal(requirements(makeBank([1, 1], [1, -1], 'naive')).aliasFree, false);
});

test('the polyphase bank and the direct bank give identical outputs', () => {
  const r = createUniform(29);
  for (let i = 0; i < 40; i++) {
    const bank = makeBank(randTaps(r, 1 + (i % 8)), randTaps(r, 1 + ((i * 5) % 7)), i % 3 ? 'cancel' : 'naive');
    if (i % 4 === 0) Object.assign(bank, { F0: randTaps(r, 1 + (i % 5)), F1: randTaps(r, 2) });
    const x = randomInput(40 + i, i), d = bankDirect(bank, x), p = bankPolyphase(bank, x);
    const n = Math.max(d.length, p.length), pad = a => [...a, ...new Array(n - a.length).fill(0)];
    assert.ok(maxAbsDiff(pad(d), pad(p)) <= 1e-12, `case ${i}`);
  }
});

test('elementary factors: det E is a pure delay, R = adj E is FIR, RE = c·z^(−m)I, and the bank output is a scaled delay', () => {
  const r = createUniform(41);
  const cases = Object.values(FACTOR_PRESETS).map(p => p.factors);
  for (let i = 0; i < 30; i++) {
    const n = 1 + (i % 6), f = Array.from({ length: n }, () => { const t = ['lower', 'upper', 'delay', 'butterfly'][Math.floor(r() * 4)]; return { type: t, c: randTaps(r, 1 + Math.floor(r() * 3)) }; });
    cases.push(f);
  }
  for (const factors of cases) {
    const res = polyphasePR(factors);
    assert.equal(res.fir, true);
    const mono = monomial(res.det); assert.ok(mono);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const want = i === j ? [...new Array(res.m).fill(0), res.c] : [0];
      const got = res.P[i][j], n = Math.max(got.length, want.length), pad = a => [...a, ...new Array(n - a.length).fill(0)];
      assert.ok(maxAbsDiff(pad(got), pad(want)) <= 1e-12 * Math.max(1, Math.abs(res.c)), `P[${i}][${j}]`);
    }
    const x = randomInput(64, 9), y = bankDirect(res.bank, x);
    for (let n = 0; n < x.length + res.delay; n++) close(y[n] ?? 0, n >= res.delay ? res.c * x[n - res.delay] : 0, 1e-12 * Math.max(1, Math.abs(res.c)) * 10);
    const { A } = distortionAlias(res.bank); assert.ok(A.every(v => Math.abs(v) <= 1e-12 * Math.max(1, Math.abs(res.c))));
  }
});

test('a random FIR E has a non-monomial determinant, so E⁻¹ has poles; the roots are correct', () => {
  for (let s = 1; s < 25; s++) {
    const E = randomE(s), d = det(E);
    assert.equal(monomial(d), null, `seed ${s}`);
    for (const [re, im] of detRoots(d)) {
      // Σ d[k] z^(−k) vanishes at the root
      let pr = 0, pi = 0; const m2 = re * re + im * im, inv = [re / m2, -im / m2];
      let zr = 1, zi = 0; for (const c of d) { pr += c * zr; pi += c * zi; [zr, zi] = [zr * inv[0] - zi * inv[1], zr * inv[1] + zi * inv[0]]; }
      assert.ok(Math.hypot(pr, pi) <= 1e-9 * (1 + Math.hypot(re, im) ** -d.length), `seed ${s}`);
    }
  }
  // matrix helpers: adj(M)·M = det(M)·I
  const M = [[[1, 2], [0.5]], [[-1], [3, 0, 1]]], P = matMul(adj(M), M), d = det(M);
  assert.ok(maxAbsDiff(P[0][0], d) <= 1e-12 && maxAbsDiff(P[1][1], d) <= 1e-12 && P[0][1].every(v => v === 0) && P[1][0].every(v => v === 0));
  assert.throws(() => buildE([]), RangeError);
});

test('group delay and the all-pass: |A| = 1 and the closed-form group delay matches a numerical derivative', () => {
  for (const a of [-0.8, -0.3, 0, 0.45, 0.9]) for (const w of [0.1, 0.8, 1.7, 3]) {
    const v = allpass(a, w); close(v.mag, 1, 1e-12);
    const h = 1e-6, dp = (allpass(a, w + h).phase - allpass(a, w - h).phase) / (2 * h);
    const unwrap = Math.abs(dp) > 1e5 ? null : -dp; if (unwrap != null) close(v.gd, unwrap, 1e-5);
  }
  close(groupDelay([0, 0, 1], 0.7), 2, 1e-12);
  const sym = windowedLowpass(9); close(groupDelay(sym, 0.3), 4, 1e-9);
  const R = response([1, 1], 5); close(R.mag[0], 2, 1e-12); close(R.mag[4], 0, 1e-12);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const p = practiceProblem(s);
    assert.ok(p.H0.length >= 3 && p.H0.length <= 4 && p.H0.every(v => Number.isInteger(v) && v !== 0));
    assert.ok(p.H0.some(v => v > 0) && p.H0.some(v => v < 0), 'taps of both signs');
    assert.equal(p.answers.h1, p.k % 2 ? -p.H0[p.k] : p.H0[p.k]);
    // T coefficient by direct summation: t[n] = Σ h0[i]h0[n − i] for odd n (the ½ cancels the factor 2)
    let t = 0; for (let i = 0; i <= p.ti; i++) t += (p.H0[i] ?? 0) * (p.H0[p.ti - i] ?? 0);
    assert.equal(p.ti % 2, 1); close(p.answers.t, t, 1e-12);
    close(p.answers.half, tAtHalfPi(p.H0), 1e-12);
  }
});

test('helpers and inputs', () => {
  assert.deepEqual(modulate([1, 2, 3, 4]), [1, -2, 3, -4]);
  assert.deepEqual(add([1], [0, 2]), [1, 2]); assert.deepEqual(scale([1, -2], 2), [2, -4]);
  assert.deepEqual(monomial([0, 0, 3]), { c: 3, m: 2 }); assert.equal(monomial([1, 1]), null);
  assert.deepEqual(aliasCancelling([1, 2], [3, 4]), { F0: [3, -4], F1: [-1, 2] });
  assert.throws(() => windowedLowpass(1), RangeError); assert.throws(() => allpass(1, 0), RangeError);
  for (const k of ['wl8', 'wl9', 'wl12']) close(PRESETS[k].H0.reduce((a, b) => a + b, 0), 1, 1e-12);
});
