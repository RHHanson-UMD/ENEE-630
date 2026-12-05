import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTaps, conv, downsample, upsample, expandTaps, maxAbsDiff,
  nobleDecimation, nobleInterpolation, typeI, typeII, recombineTypeI, recombineTypeII,
  iirTaps, iirComponentForm, IIR,
  decimateDirect, decimatePolyphase, interpolateDirect, interpolatePolyphase, opCounts,
  gcd, bezout, rationalDirect, rationalPolyphase, rationalCounts, rationalBranches, rationalByBranches,
  randomInput, createUniform, practiceProblem,
} from '../site/visualizations/polyphase-engine.js';

const randTaps = (n, seed) => { const r = createUniform(seed); return Array.from({ length: n }, () => 2 * r() - 1); };
// Independent reference: evaluate an LTI output straight from the definition y[n] = Σ_k h[k] x[n − k].
const lti = (h, x) => Array.from({ length: h.length + x.length - 1 }, (_, n) => h.reduce((s, hk, k) => s + (n - k >= 0 && n - k < x.length ? hk * x[n - k] : 0), 0));
const TOL = 1e-12;

test('building blocks match their definitions', () => {
  assert.deepEqual(conv([1, 2], [3, 4, 5]), [3, 10, 13, 10]);
  assert.deepEqual(downsample([0, 1, 2, 3, 4, 5, 6], 3), [0, 3, 6]);
  assert.deepEqual(upsample([1, 2, 3], 2), [1, 0, 2, 0, 3]);
  assert.deepEqual(expandTaps([0.6, 1, -0.4], 3), [0.6, 0, 0, 1, 0, 0, -0.4]);
  assert.deepEqual(parseTaps('0.6, 1  -0.4'), [0.6, 1, -0.4]);
  assert.throws(() => parseTaps('1, x'), RangeError);
  assert.throws(() => parseTaps(''), RangeError);
});

test('Noble I and II: both sides agree on seeded random inputs; the broken variant does not', () => {
  for (let t = 0; t < 60; t++) {
    const M = 2 + (t % 5), g = randTaps(1 + (t % 6), 100 + t), x = randomInput(20 + t, 200 + t);
    const d = nobleDecimation(g, x, M), i = nobleInterpolation(g, x, M);
    assert.ok(maxAbsDiff(d.left, d.right) <= TOL, `Noble I, M=${M}`);
    assert.ok(maxAbsDiff(i.left, i.right) <= TOL, `Noble II, L=${M}`);
    // cross-check one side against the definition
    assert.ok(maxAbsDiff(d.right, lti(g, downsample(x, M))) <= TOL);
    if (g.length > 1) {
      const db = nobleDecimation(g, x, M, true), ib = nobleInterpolation(g, x, M, true);
      assert.ok(maxAbsDiff(db.left, db.right) > 1e-6, `broken Noble I differs, M=${M}`);
      assert.ok(maxAbsDiff(ib.left, ib.right) > 1e-6, `broken Noble II differs, L=${M}`);
    }
  }
});

test('Type I and Type II components recombine to h exactly', () => {
  for (let t = 0; t < 80; t++) {
    const M = 1 + (t % 7), h = randTaps(1 + (t % 17), 300 + t);
    const E = typeI(h, M), R = typeII(h, M);
    for (let n = 0; n < h.length; n++) assert.equal(E[n % M][Math.floor(n / M)], h[n]);
    for (let k = 0; k < M; k++) assert.deepEqual(R[k], E[M - 1 - k]);
    const back1 = recombineTypeI(E, M), back2 = recombineTypeII(R, M);
    assert.deepEqual(back1.slice(0, h.length), h); assert.deepEqual(back2.slice(0, h.length), h);
    assert.ok(back1.slice(h.length).every(v => v === 0) && back2.slice(h.length).every(v => v === 0));
  }
});

test('the IIR example: each component has the single pole a^M and the stated numerator', () => {
  const N = 400, h = iirTaps(N), { a, b } = IIR;
  // closed form h[n] = a^n + b a^(n−1) for n ≥ 1, h[0] = 1, from the power series of (1 + b z^−1)/(1 − a z^−1)
  for (let n = 1; n < 6; n++) assert.ok(Math.abs(h[n] - (a ** n + b * a ** (n - 1))) < 1e-15);
  for (const M of [2, 3, 4, 5]) {
    const E = typeI(h, M), F = iirComponentForm(M);
    for (let l = 0; l < M; l++) {
      // e_l[n] from the rational form: numerator N_l convolved with the geometric series of the pole p = a^M
      const num = F.numerators[l], ref = n => (num[0] ?? 0) * F.pole ** n + (n >= 1 ? (num[1] ?? 0) * F.pole ** (n - 1) : 0);
      for (let n = 0; n < 20; n++) assert.ok(Math.abs(E[l][n] - ref(n)) < 1e-14, `M=${M}, l=${l}, n=${n}`);
    }
  }
});

test('polyphase decimator and interpolator equal the direct forms sample by sample', () => {
  for (let t = 0; t < 50; t++) {
    const M = 2 + (t % 5), h = randTaps(M + (t % 13), 500 + t), x = randomInput(30 + t, 600 + t);
    const dd = decimateDirect(h, x, M), dp = decimatePolyphase(h, x, M);
    assert.ok(maxAbsDiff(dd.y, dp.y) <= TOL, `decimator M=${M}`);
    assert.ok(maxAbsDiff(dd.y, downsample(lti(h, x), M)) <= TOL);
    const id = interpolateDirect(h, x, M), ip = interpolatePolyphase(h, x, M);
    assert.ok(maxAbsDiff(id.y, ip.y) <= TOL, `interpolator L=${M}`);
    assert.ok(maxAbsDiff(id.y, lti(h, upsample(x, M))) <= TOL);
  }
});

test('measured operation counts approach the closed forms per input sample', () => {
  // Instrumented simulations count every multiplication they perform; edge effects vanish as the input grows.
  for (const [N, M] of [[12, 3], [16, 4], [9, 2], [25, 5]]) {
    const h = randTaps(N, N), K = 6000, x = randomInput(K, M);
    const C = opCounts(N, M, 'decimator'), dd = decimateDirect(h, x, M), dp = decimatePolyphase(h, x, M);
    assert.ok(Math.abs(dd.mults / K - C.direct.mults) <= C.direct.mults * N / K + 1e-12);
    assert.ok(Math.abs(dp.mults / K - C.polyphase.mults) <= N / K + 1e-12, `poly dec mults N=${N} M=${M}`);
    assert.ok(Math.abs(dp.adds / K - C.polyphase.adds) <= 2 * N / K + 1e-12, `poly dec adds`);
    const I = opCounts(N, M, 'interpolator'), id = interpolateDirect(h, x, M), ip = interpolatePolyphase(h, x, M);
    assert.ok(Math.abs(id.mults / K - I.direct.mults) <= I.direct.mults * N / K + 1e-12);
    assert.ok(Math.abs(ip.mults / K - I.polyphase.mults) <= 2 * N / K + 1e-12, `poly int mults`);
    assert.ok(Math.abs(ip.adds / K - I.polyphase.adds) <= 2 * N / K + 1e-12, `poly int adds`);
  }
  assert.throws(() => opCounts(2, 3, 'decimator'), RangeError);
});

test('Bezout pairs satisfy n0·L − n1·M = 1 for every coprime pair in 2..12', () => {
  let pairs = 0;
  for (let L = 2; L <= 12; L++) for (let M = 2; M <= 12; M++) {
    if (gcd(L, M) !== 1) { assert.throws(() => bezout(L, M), RangeError); continue; }
    const { n0, n1 } = bezout(L, M); pairs++;
    assert.equal(n0 * L - n1 * M, 1, `${L}/${M}`);
    assert.ok(n0 >= 1 && n0 <= M && n1 >= 0 && Number.isInteger(n1));
  }
  assert.ok(pairs > 50);
});

test('rational L/M: the fully polyphase evaluation equals the direct chain and costs N/M per input sample', () => {
  for (const [L, M] of [[3, 4], [4, 5], [5, 3], [7, 2], [2, 9]]) {
    const N = 4 * L * M + 3, h = randTaps(N, L * 10 + M), x = randomInput(L * M * 40, L + M);
    const d = rationalDirect(h, x, L, M), p = rationalPolyphase(h, x, L, M);
    assert.ok(maxAbsDiff(d, p.y) <= TOL, `${L}/${M}`);
    assert.ok(maxAbsDiff(d, downsample(lti(h, upsample(x, L)), M)) <= TOL);
    // over whole periods every residue class of taps is used once per L outputs: average N/L per output
    const C = rationalCounts(N, L, M), outputs = p.y.length;
    assert.ok(Math.abs(p.mults / x.length - C.full) <= 2 * N / x.length, `${L}/${M} count`);
    assert.equal(C.direct, N * L); assert.equal(C.typeIOnly, N); assert.equal(C.typeIIOnly, N * L / M);
    assert.ok(outputs > 0);
  }
});

test('the L·M-branch structure reproduces the converter, uses every tap once per phase, and costs N/M', () => {
  for (const [L, M] of [[3, 4], [4, 5], [5, 3], [2, 7], [7, 3]]) {
    const N = 3 * L * M + 5, h = randTaps(N, 7 * L + M), x = randomInput(L * M * 30, 3 * L + M);
    const B = rationalBranches(L, M), run = rationalByBranches(h, x, L, M);
    assert.equal(B.length, L * M);
    assert.ok(maxAbsDiff(run.y, rationalDirect(h, x, L, M)) <= TOL, `${L}/${M}`);
    // every tap index k belongs to exactly one sub-filter of each output phase j
    for (let j = 0; j < L; j++) {
      const seen = new Array(N).fill(0);
      for (const b of B.filter(b => b.j === j)) for (let p = 0; L * (M * p + b.s) + b.r < N; p++) seen[L * (M * p + b.s) + b.r]++;
      for (let k = 0; k < N; k++) assert.equal(seen[k], k % L === (j * M) % L ? 1 : 0, `${L}/${M} j=${j} k=${k}`);
    }
    assert.ok(Math.abs(run.mults / x.length - N / M) <= 2 * N / x.length, `${L}/${M} cost`);
  }
});

test('practice problems are reproducible and their answers follow from the definition', () => {
  for (let s = 0; s < 200; s++) {
    const p = practiceProblem(s);
    assert.deepEqual(p, practiceProblem(s));
    assert.equal(p.answers.tap, p.h[p.M * p.k + p.l]);
    assert.equal(p.answers.length, Math.ceil((p.h.length - p.l) / p.M));
    assert.equal(p.answers.mults, p.h.length / p.M);
    assert.ok(p.h.every(v => Number.isInteger(v) && v !== 0 && Math.abs(v) <= 3));
    assert.ok(p.M >= 2 && p.M <= 4);
  }
});

test('invalid inputs are rejected', () => {
  assert.throws(() => downsample([1, 2], 0), RangeError);
  assert.throws(() => upsample([1, 2], 13), RangeError);
  assert.throws(() => conv([], [1]), RangeError);
  assert.throws(() => conv([NaN], [1]), RangeError);
  assert.throws(() => recombineTypeI([[1]], 2), RangeError);
  assert.throws(() => iirTaps(10, { a: 1, b: 0 }), RangeError);
  assert.throws(() => opCounts(4, 2, 'other'), RangeError);
  assert.throws(() => rationalCounts(0, 2, 3), RangeError);
});
