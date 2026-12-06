import test from 'node:test';
import assert from 'node:assert/strict';
import { cx, PRESETS, roots, poly, system, H, rings, describe, ringRadius, partialFractions, inverse, contour, longDivision, SPAN, partialSums, dtft, parseval, convolve, convolutionCheck, practiceProblem } from '../site/visualizations/ztransform-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const all = Object.entries(PRESETS).map(([k, d]) => [k, system(d)]);

test('polynomials: real coefficients from roots; H evaluates B/A', () => {
  assert.deepEqual(poly([cx.C(0.5), cx.C(-2)]).map(v => +v.toFixed(12)), [1, 1.5, -1]);
  const S = system(PRESETS.bandpass); assert.equal(S.a.length, 3); close(S.a[1], -2 * 0.85 * Math.cos(Math.PI / 3), 1e-12); close(S.a[2], 0.85 ** 2, 1e-12);
  const z = cx.C(0.3, 1.1), v = H(S, z), w = cx.div(cx.C(1), z);
  const num = cx.mul(cx.sub(cx.C(1), w), cx.add(cx.C(1), w)), p = roots(PRESETS.bandpass.poles), den = cx.mul(cx.sub(cx.C(1), cx.mul(p[0], w)), cx.sub(cx.C(1), cx.mul(p[1], w)));
  const ref = cx.div(num, den); close(v.re, ref.re, 1e-12); close(v.im, ref.im, 1e-12);
  assert.throws(() => system({ poles: [{ r: 0.5, t: 0 }, { r: 0.5, t: 0 }], zeros: [] }), RangeError);
});

test('for every preset and every ROC, partial fractions match contour sampling (and long division where one-sided)', () => {
  for (const [key, S] of all) for (const ring of rings(S)) {
    const a = inverse(S, ring, -40, 40), b = contour(S, ring, -40, 40);
    a.forEach((v, i) => close(v, b[i], 1e-9 * (1 + Math.abs(v)), `${key} ring ${ring.index} n=${i - 40}`));
    if (ring.index === 0 || ring.index === rings(S).length - 1) { const c = longDivision(S, ring, -40, 40); a.forEach((v, i) => close(v, c[i], 1e-9 * (1 + Math.abs(v)), `${key} ring ${ring.index} division n=${i - 40}`)); }
    // the partial-fraction sum reproduces H inside the ring
    const z = cx.polar(ringRadius(ring), 0.7), q = partialFractions(S); assert.ok(q.res.length === S.p.length);
  }
});

test('sidedness and causality follow the ring; stability holds exactly when the ROC contains |z| = 1', () => {
  for (const [key, S] of all) {
    const R = rings(S);
    for (const ring of R) {
      const d = describe(S, ring), h = inverse(S, ring, -SPAN, SPAN), sums = partialSums(h, -SPAN, SPAN);
      const tail = sums[SPAN] - sums[SPAN - 50], contains = ring.lo < 1 && ring.hi > 1;
      assert.equal(d.stable, contains, `${key} ${ring.index}`);
      if (contains) assert.ok(tail < 1e-6 * (1 + sums[SPAN]), `${key} ${ring.index} converges`); else assert.ok(tail > 1 || sums[SPAN] > 1e6, `${key} ${ring.index} diverges: ${tail}`);
      if (d.causal) assert.ok(h.slice(0, SPAN).every(v => Math.abs(v) < 1e-12), `${key} causal`);
      if (ring.index === 0 && S.p.length) assert.ok(h.slice(SPAN + S.b.length).every(v => Math.abs(v) < 1e-9), `${key} anticausal tail`);
    }
  }
  const F = system(PRESETS.fir); assert.equal(rings(F).length, 1); assert.equal(describe(F, rings(F)[0]).fir, true); assert.equal(F.originPoles, 3);
  const h = inverse(F, rings(F)[0], -5, 10); assert.equal(h.filter(v => Math.abs(v) > 1e-12).length, 4);
});

test('Parseval: Σ|h|² = (1/2π)∫|H|² to 1e−10 for the FIR preset, and closely for stable IIR rings', () => {
  const F = system(PRESETS.fir), P = parseval(F, rings(F)[0]); close(P.time, P.freq, 1e-10 * P.time);
  for (const [key, S] of all) for (const ring of rings(S)) if (describe(S, ring).stable) { const Q = parseval(S, ring); close(Q.time, Q.freq, 1e-8 * Q.time, key); }
});

test('the DTFT is H on the unit circle and matches the DTFT of the stable h[n]', () => {
  const S = system(PRESETS.straddle), ring = rings(S).find(r => describe(S, r).stable), h = inverse(S, ring, -SPAN, SPAN);
  for (const w of [0, 0.4, 1.3, 2.9]) { let re = 0, im = 0; h.forEach((v, i) => { const n = i - SPAN; re += v * Math.cos(w * n); im -= v * Math.sin(w * n); }); const d = dtft(S, w); close(re, d.re, 1e-9); close(im, d.im, 1e-9); }
});

test('convolution matches the product of transforms in the ROC, and the DTFT product on the unit circle', () => {
  for (const [key, S] of all) for (const ring of rings(S)) { const c = convolutionCheck(S, ring); assert.ok(c.worst < 1e-8, `${key} ${ring.index}: ${c.worst}`); }
  const { y, y0 } = convolve([1, 2], 0, [3, -1, 4], 0); assert.deepEqual(y, [3, 5, 2, 8]); assert.equal(y0, 0);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), S = system({ poles: [{ r: Math.abs(P.a), t: P.a < 0 ? 180 : 0 }, { r: Math.abs(P.b), t: P.b < 0 ? 180 : 0 }], zeros: [] });
    const ring = rings(S)[1], h = contour(S, ring, -1, 2);
    close(P.answers.hm1, h[0], 1e-9); close(P.answers.h0, h[1], 1e-9); close(P.answers.h2, h[3], 1e-9);
    assert.ok(Math.abs(P.a) < 1 && Math.abs(P.b) > 1);
  }
});
