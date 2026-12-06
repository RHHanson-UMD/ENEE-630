import test from 'node:test';
import assert from 'node:assert/strict';
import {
  polar, polyFromRoots, rootsFromPairs, freq, mag2, psd, impulse, seriesDivide, acfFromImpulse, acfFromPsd, simulate, sampleAcf, stable,
  rootsOfMonic, mirror, notch, boost, AR_PRESETS, arPreset, yuleWalker, ARMA11, arma11, maInfClosed, arInf, arTruncationError, practiceProblem,
} from '../site/visualizations/arma-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const MODELS = [
  { name: 'ARMA(2,2)', b: polyFromRoots(rootsFromPairs([{ r: 1, theta: 0.75 * Math.PI }])), a: polyFromRoots(rootsFromPairs([{ r: 0.9, theta: 0.3 * Math.PI }])), s2: 1.5 },
  { name: 'ARMA(1,1)', ...arma11() },
  ...Object.keys(AR_PRESETS).map(k => { const P = arPreset(k); return { name: k, b: [1], a: P.a, s2: P.s2 }; }),
];

test('polynomials from roots: real coefficients whose roots are the given ones', () => {
  const roots = rootsFromPairs([{ r: 0.8, theta: 1.1 }, { r: 0.5, theta: 2.4 }], [0.3]), c = polyFromRoots(roots);
  assert.equal(c.length, 6); assert.equal(c[0], 1);
  for (const z of roots) { let s = [0, 0]; c.forEach((v, k) => { const p = polar(Math.hypot(...z) ** -k, -k * Math.atan2(z[1], z[0])); s = [s[0] + v * p[0], s[1] + v * p[1]]; }); close(Math.hypot(...s), 0, 1e-12); }
  const found = rootsOfMonic(c); for (const z of roots) assert.ok(found.some(w => Math.hypot(w[0] - z[0], w[1] - z[1]) < 1e-9));
  close(mirror([0.5, 0.5])[0], 1, 1e-15); close(mirror([0.5, 0.5])[1], 1, 1e-15);
});

test('PSD from the pole-zero form equals the DTFT of the exact ACF, computed independently by long impulse-response convolution', () => {
  for (const m of MODELS) {
    const r = acfFromImpulse(m.b, m.a, m.s2, 400, 20000);
    for (const w of [0, 0.37, 1, 1.9, 2.6, Math.PI]) { let s = r[0]; for (let k = 1; k <= 400; k++) s += 2 * r[k] * Math.cos(w * k); close(psd(m.b, m.a, m.s2, w), s, 1e-8 * Math.max(1, s), `${m.name} ω=${w}`); }
  }
});

test('white noise through H: the time-domain route and the frequency-domain route give the same r_y', () => {
  for (const m of MODELS) { const t = acfFromImpulse(m.b, m.a, m.s2, 20), f = acfFromPsd(m.b, m.a, m.s2, 20); t.forEach((v, k) => close(v, f[k], 1e-9 * Math.max(1, Math.abs(t[0])), `${m.name} k=${k}`)); }
});

test('the sample ACF of a seeded realization lies within 0.06·r[0] of the exact ACF (N = 40 000)', () => {
  for (const m of MODELS) {
    const exact = acfFromImpulse(m.b, m.a, m.s2, 10), est = sampleAcf(simulate(m.b, m.a, m.s2, 40000, 17), 10);
    est.forEach((v, k) => close(v, exact[k], 0.06 * exact[0], `${m.name} k=${k}`));
  }
});

test('MA notch: zeros on the circle make P exactly 0 at the tone; zeros inside leave a shallow dip', () => {
  for (const wt of [0.4, 1.3, 2.7]) {
    close(psd(notch(wt, 1), [1], 1, wt), 0, 1e-24);
    const inside = psd(notch(wt, 0.85), [1], 1, wt); assert.ok(inside > 1e-3 && inside < 0.1 * psd(notch(wt, 0.85), [1], 1, wt + 1.2 > Math.PI ? wt - 1.2 : wt + 1.2));
  }
});

test('AR boost: poles near the circle make sharp peaks near the band centre', () => {
  for (const wb of [0.6, 1.7, 2.5]) {
    const peak = rho => { let best = 0, at = 0; for (let i = 0; i <= 4000; i++) { const w = (Math.PI * i) / 4000, v = psd([1], boost(wb, rho), 1, w); if (v > best) { best = v; at = w; } } return { best, at }; };
    const lo = peak(0.6), hi = peak(0.96);
    assert.ok(hi.best > 50 * lo.best, `ωb=${wb}`); close(hi.at, wb, 0.05, `ωb=${wb}`);
    assert.ok(stable(boost(wb, 0.96)));
  }
  assert.throws(() => boost(1, 1), RangeError);
});

test('Yule–Walker recovers a and σ² to 1e−10 for each AR preset', () => {
  for (const k of Object.keys(AR_PRESETS)) {
    const P = arPreset(k), p = P.a.length - 1, r = acfFromImpulse([1], P.a, P.s2, p, 40000), Y = yuleWalker(r, p);
    Y.a.forEach((v, i) => close(v, P.a[i], 1e-10, `${k} a[${i}]`)); close(Y.s2, P.s2, 1e-10, `${k} σ²`);
    assert.ok(stable(P.a), k);
  }
});

test('ARMA(1,1): MA(∞) coefficients match the closed form for k ≤ 30, and the AR(N) truncation error decreases with N', () => {
  for (const m of [arma11(), arma11({ p: -0.5, q: 0.8, s2: 2 }), arma11({ p: 0.9, q: -0.3, s2: 1 })]) {
    const h = impulse(m.b, m.a, 31); for (let k = 0; k <= 30; k++) close(h[k], maInfClosed(m, k), 1e-13, `k=${k}`);
    let prev = Infinity; for (const N of [1, 2, 4, 8, 16, 32]) { const e = arTruncationError(m, N); assert.ok(e < prev, `N=${N}: ${e} vs ${prev}`); prev = e; }
    assert.ok(prev < 1e-2, `N=32 error ${prev} dB`);
    // AR(∞) coefficients times B equal A
    const g = arInf(m, 40), back = seriesDivide(g, [1], 40).map((v, k) => v + (k ? m.q * g[k - 1] : 0));
    close(back[0], 1, 1e-15); close(back[1], -m.p, 1e-14); for (let k = 2; k <= 40; k++) close(back[k], 0, 1e-12);
  }
  assert.deepEqual([ARMA11.p, ARMA11.q], [0.7, 0.4]); assert.throws(() => arma11({ p: 1, q: 0, s2: 1 }), RangeError);
});

test('frequency response helpers', () => {
  const [re, im] = freq([1, 0.5], Math.PI / 2); close(re, 1, 1e-15); close(im, -0.5, 1e-15); close(mag2([1, 0.5], Math.PI / 2), 1.25, 1e-15);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), A = polyFromRoots(rootsFromPairs([{ r: P.rho, theta: P.thetaDeg * Math.PI / 180 }])), B = polyFromRoots(rootsFromPairs([{ r: 1, theta: P.phiDeg * Math.PI / 180 }]));
    close(P.answers.a1, A[1], 1e-12); close(P.answers.a2, A[2], 1e-12); close(P.answers.b1, B[1], 1e-12);
    close(psd(B, A, 1, P.phiDeg * Math.PI / 180), 0, 1e-20);
  }
});
