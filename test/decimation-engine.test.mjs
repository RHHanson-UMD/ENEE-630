import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../site/visualizations/decimation-engine.js';

const PI = Math.PI, TAU = 2 * PI;
const SHAPES = Object.keys(E.SHAPES);

// Independent reference spectra, written from the shape definitions rather than from the engine's segments.
function refX(shape, w0, w) {
  const v = w - TAU * Math.round(w / TAU), a = Math.abs(v);
  const tri = (c, h) => Math.max(0, 1 - Math.abs(v - c) / h);
  if (shape === 'triangle') return Math.max(0, 1 - a / w0);
  if (shape === 'twoband') return tri(0.6 * w0, 0.4 * w0) + tri(-0.6 * w0, 0.4 * w0);
  // skew: 0 at −ω₀, rising linearly to 1 at ω₀/2, then down to 0 at ω₀.
  if (v <= -w0 || v >= w0) return 0;
  return v <= 0.5 * w0 ? (v + w0) / (1.5 * w0) : (w0 - v) / (0.5 * w0);
}
// Composite Simpson's rule on [a, b] with 2n panels; breakpoints are passed so that kinks fall on panel ends.
function simpson(f, a, b, n = 2000) {
  const h = (b - a) / (2 * n);
  let s = f(a) + f(b);
  for (let i = 1; i < 2 * n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return s * h / 3;
}
function piecewise(f, breaks, n = 3000) {
  let s = 0;
  for (let i = 0; i + 1 < breaks.length; i++) s += simpson(f, breaks[i], breaks[i + 1], n);
  return s;
}
const knots = (shape, w0) => ({triangle: [-w0, 0, w0], skew: [-w0, 0.5 * w0, w0], twoband: [-w0, -0.6 * w0, -0.2 * w0, 0.2 * w0, 0.6 * w0, w0]})[shape];

test('parameter validation throws RangeError', () => {
  for (const M of [1, 7, 2.5, NaN]) assert.throws(() => E.analyze({shape: 'triangle', M, j: 20}), RangeError);
  for (const j of [2, 61, 10.5]) assert.throws(() => E.omegaFromGrid(j), RangeError);
  assert.throws(() => E.makeSpectrum('square', 1), RangeError);
  for (const w of [0, -1, 4, Infinity]) assert.throws(() => E.makeSpectrum('triangle', w), RangeError);
  assert.throws(() => E.sequence(E.makeSpectrum('triangle', 1), 0.5), RangeError);
  assert.throws(() => E.comb(3, 1.5), RangeError);
  assert.throws(() => E.practiceProblem(-1), RangeError);
});

test('the engine spectra match the shape definitions', () => {
  for (const shape of SHAPES) for (const j of [3, 17, 30, 60]) {
    const w0 = E.omegaFromGrid(j), spec = E.makeSpectrum(shape, w0);
    for (let i = 0; i <= 400; i++) {
      const w = -PI + TAU * i / 400;
      assert.ok(Math.abs(E.X(spec, w) - refX(shape, w0, w)) < 1e-12, `${shape} j=${j} ω=${w}`);
      assert.ok(Math.abs(E.X(spec, w + TAU) - E.X(spec, w)) < 1e-12, 'periodic');
    }
  }
});

test('x[n]: the symmetric triangle matches (ω₀/2π)·sinc²(ω₀n/2), and every shape matches quadrature', () => {
  for (const j of [6, 20, 45]) {
    const w0 = E.omegaFromGrid(j), spec = E.makeSpectrum('triangle', w0);
    for (let n = -30; n <= 30; n++) {
      const u = w0 * n / 2, ref = w0 / TAU * (n === 0 ? 1 : (Math.sin(u) / u) ** 2), got = E.sequence(spec, n);
      assert.ok(Math.abs(got.re - ref) < 1e-14 && Math.abs(got.im) < 1e-14, `n=${n}`);
    }
  }
  for (const shape of SHAPES) for (const j of [9, 33, 60]) {
    const w0 = E.omegaFromGrid(j), spec = E.makeSpectrum(shape, w0), br = knots(shape, w0);
    for (const n of [0, 1, -1, 2, 7, -13, 40]) {
      const re = piecewise(w => refX(shape, w0, w) * Math.cos(w * n), br) / TAU;
      const im = piecewise(w => refX(shape, w0, w) * Math.sin(w * n), br) / TAU;
      const got = E.sequence(spec, n);
      assert.ok(Math.abs(got.re - re) < 1e-9 && Math.abs(got.im - im) < 1e-9, `${shape} j=${j} n=${n}: ${got.re},${got.im} vs ${re},${im}`);
    }
  }
  // A real, even spectrum gives a real sequence; the asymmetric one does not.
  assert.ok(Math.abs(E.sequence(E.makeSpectrum('twoband', 2), 5).im) < 1e-15);
  assert.ok(Math.abs(E.sequence(E.makeSpectrum('skew', 2), 1).im) > 1e-3);
});

test('the periodic sum equals the DTFT of x[Mn] computed directly, for every M and shape', () => {
  // Continuous piecewise-linear spectra give |x[n]| = O(1/n²), so a sum over |m| ≤ 4000 has tail < 1e-3.
  const N = 4000, omegas = [-PI + 1e-9, -2.1, -0.7, 0, 0.4, 1.9, 3];
  for (const shape of SHAPES) for (let M = 2; M <= 6; M++) for (const j of [7, Math.round(60 / M), 37, 60]) {
    const spec = E.makeSpectrum(shape, E.omegaFromGrid(j));
    const y = Array.from({length: 2 * N + 1}, (_, i) => E.sequence(spec, M * (i - N)));
    for (const w of omegas) {
      let re = 0, im = 0;
      for (let i = 0; i <= 2 * N; i++) { const c = Math.cos(w * (i - N)), s = Math.sin(w * (i - N)); re += y[i].re * c + y[i].im * s; im += y[i].im * c - y[i].re * s; }
      const want = E.decimatedSpectrum(spec, M, w);
      assert.ok(Math.abs(re - want) < 2e-3 && Math.abs(im) < 2e-3, `${shape} M=${M} j=${j} ω=${w}: direct ${re} vs sum ${want}`);
    }
  }
});

test('aliasing turns on exactly when ω₀ > π/M; at equality the copies only touch', () => {
  for (const shape of SHAPES) for (let M = 2; M <= 6; M++) for (let j = E.J_MIN; j <= E.J_MAX; j++) {
    const A = E.analyze({shape, M, j});
    assert.equal(A.overlap.aliased, j * M > E.GRID, `${shape} M=${M} j=${j}`);
    assert.equal(A.conditionAliases, j * M > E.GRID);
  }
  // Independent grid count: some midpoint has two positive terms iff the exact overlap is nonempty.
  for (const shape of SHAPES) for (let M = 2; M <= 6; M++) for (const j of [Math.floor(60 / M), 60 / M, Math.floor(60 / M) + 1, 60]) {
    if (!Number.isInteger(j) || j < E.J_MIN) continue;
    const w0 = E.omegaFromGrid(j);
    let both = false;
    for (let i = 0; i < 20000 && !both; i++) {
      const w = -PI + TAU * (i + 0.5) / 20000;
      let count = 0;
      for (let k = 0; k < M; k++) if (refX(shape, w0, (w - TAU * k) / M) > 1e-12) count++;
      both = count >= 2;
    }
    assert.equal(both, j * M > 60, `${shape} M=${M} j=${j}`);
  }
  // Touching case: M = 3, ω₀ = π/3. The sum is continuous and vanishes at ω = ±π.
  const T = E.makeSpectrum('triangle', PI / 3);
  assert.ok(Math.abs(E.decimatedSpectrum(T, 3, PI)) < 1e-12 && Math.abs(E.decimatedSpectrum(T, 3, -PI)) < 1e-12);
});

test('the anti-alias filter removes every overlap and leaves (1/M)X(ω/M) on [−π, π]', () => {
  for (const shape of SHAPES) for (let M = 2; M <= 6; M++) for (const j of [5, 25, 60]) {
    const A = E.analyze({shape, M, j, filter: true});
    assert.equal(A.overlap.aliased, false);
    assert.ok(A.deviation < 1e-12, `${shape} M=${M} j=${j}`);
    const w0 = E.omegaFromGrid(j);
    for (const w of [-3, -1, -0.2, 0.3, 1.1, 2.9]) {
      const want = Math.abs(w) < PI / M ? refX(shape, w0, w) : 0;
      assert.ok(Math.abs(E.X(A.spec, w) - want) < 1e-12);
    }
  }
  // Without the filter an aliased case deviates from the stretch: near ω = π the k = 1 term adds X(−π/4)/4 = 1/16.
  const dev = E.analyze({shape: 'triangle', M: 4, j: 20}).deviation;
  assert.ok(dev > 0.062 && dev <= 0.0625 + 1e-12, String(dev));
});

test('mean value: (1/2π)∫Y_D = y_D[0] = x[0] = area/2π', () => {
  for (const shape of SHAPES) for (let M = 2; M <= 6; M++) {
    const w0 = E.omegaFromGrid(40), spec = E.makeSpectrum(shape, w0);
    const area = piecewise(w => refX(shape, w0, w), knots(shape, w0));
    const mean = simpson(w => E.decimatedSpectrum(spec, M, w), -PI, PI, 6000) / TAU;
    assert.ok(Math.abs(mean - area / TAU) < 1e-5, `${shape} M=${M}`);
    assert.ok(Math.abs(E.decimatedSequence(spec, M, 0).re - area / TAU) < 1e-12);
  }
});

test('comb identity: (1/M) Σ_k e^{j2πkn/M} is 1 on multiples of M and 0 elsewhere', () => {
  for (let M = 2; M <= 6; M++) for (let n = -20; n <= 20; n++) {
    const c = E.comb(M, n), want = n % M === 0 ? 1 : 0;
    assert.equal(c.phasors.length, M);
    assert.ok(Math.abs(c.value.re - want) < 1e-12 && Math.abs(c.value.im) < 1e-12, `M=${M} n=${n}`);
    assert.ok(Math.abs(Math.hypot(c.sum.re, c.sum.im) - M * want) < 1e-12);
    assert.equal(c.divides, want === 1);
  }
});

test('z-domain identity: Σ x[Mn]z^{−n} = (1/M) Σ_k X(W_M^k z^{1/M}) for a finite seeded sequence', () => {
  let a = 12345;
  const rand = () => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return a / 4294967296 - 0.5; };
  const mul = (p, q) => ({re: p.re * q.re - p.im * q.im, im: p.re * q.im + p.im * q.re});
  const pow = (z, t) => { const r = Math.hypot(z.re, z.im) ** t, th = Math.atan2(z.im, z.re) * t; return {re: r * Math.cos(th), im: r * Math.sin(th)}; };
  const zt = (x, z) => x.reduce((s, v, n) => { const p = pow(z, -n); return {re: s.re + v * p.re, im: s.im + v * p.im}; }, {re: 0, im: 0});
  for (let M = 2; M <= 6; M++) {
    const x = Array.from({length: 23}, rand), y = x.filter((_, n) => n % M === 0);
    for (const z of [{re: 1.3, im: 0.4}, {re: -0.7, im: 0.9}, {re: Math.cos(1), im: Math.sin(1)}]) {
      const lhs = zt(y, z), root = pow(z, 1 / M);
      let re = 0, im = 0;
      for (let k = 0; k < M; k++) { const W = {re: Math.cos(-TAU * k / M), im: Math.sin(-TAU * k / M)}, v = zt(x, mul(W, root)); re += v.re; im += v.im; }
      assert.ok(Math.abs(lhs.re - re / M) < 1e-9 && Math.abs(lhs.im - im / M) < 1e-9, `M=${M}`);
    }
  }
});

test('worked-example numbers', () => {
  // Example 1: M = 4, ω₀ = π/5 (no aliasing): Y_D(0) = 1/4, output band edge 4π/5.
  const A = E.analyze({shape: 'triangle', M: 4, j: 12});
  assert.equal(A.overlap.aliased, false);
  assert.ok(Math.abs(E.decimatedSpectrum(A.spec, 4, 0) - 0.25) < 1e-15);
  assert.ok(E.decimatedSpectrum(A.spec, 4, 4 * PI / 5 - 1e-9) < 1e-8 && E.decimatedSpectrum(A.spec, 4, 4 * PI / 5 - 0.1) > 0);
  // Example 2: M = 4, ω₀ = π/3 (aliasing): overlap for 2π/3 < |ω| ≤ π, Y_D(π) = 1/8.
  const B = E.analyze({shape: 'triangle', M: 4, j: 20});
  assert.equal(B.overlap.aliased, true);
  assert.deepEqual(B.overlap.intervals.map(([a, b]) => [+(a / PI).toFixed(12), +(b / PI).toFixed(12)]), [[-1, -0.666666666667], [0.666666666667, 1]]);
  assert.ok(Math.abs(E.decimatedSpectrum(B.spec, 4, PI) - 0.125) < 1e-15);
  // With the filter: Y_D(ω) = (1/4)(1 − |ω|/(4π/3)) for |ω| < π.
  const C = E.analyze({shape: 'triangle', M: 4, j: 20, filter: true});
  assert.ok(Math.abs(E.decimatedSpectrum(C.spec, 4, PI / 2) - 0.25 * (1 - 3 / 8)) < 1e-15);
});

test('practice answers agree with an independent triangle sum', () => {
  for (let seed = 0; seed < 200; seed++) {
    const P = E.practiceProblem(seed), w0 = E.omegaFromGrid(P.j);
    const Y = w => Array.from({length: P.M}, (_, k) => refX('triangle', w0, (w - TAU * k) / P.M)).reduce((s, v) => s + v, 0) / P.M;
    assert.ok(Math.abs(P.y0 - Y(0)) < 1e-12 && Math.abs(P.yPi - Y(PI)) < 1e-12, `seed ${seed}`);
    assert.equal(P.aliased, w0 > PI / P.M);
    assert.notEqual(P.j * P.M, 60);
  }
});
