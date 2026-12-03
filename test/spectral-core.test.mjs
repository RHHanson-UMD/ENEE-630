// Shared FFT (issue #40). Both copies it replaces are frozen below VERBATIM (from main at c87744f)
// so the refactor is checked bit for bit, independently of the new module.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fftInPlace, fftReal} from '../site/visualizations/spectral-core.js';
import * as pf from '../site/visualizations/periodogram-frequency-engine.js';
import * as tp from '../site/visualizations/taper-engine.js';
import {seededUniform} from '../site/visualizations/periodogram-engine.js';

// ---- Frozen originals ----
function pfFft(x) { // periodogram-frequency-engine.js (exported as fft)
  const n = x.length;
  if (n & (n - 1)) throw new RangeError('FFT length must be a power of two.');
  const re = Float64Array.from(x), im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  return {re, im};
}
function tpFft(re, im) { // taper-engine.js (private)
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const sameArr = (a, b, msg) => { assert.equal(a.length, b.length, msg); for (let i = 0; i < a.length; i++) assert.ok(Object.is(a[i], b[i]), `${msg} [${i}]: ${a[i]} vs ${b[i]}`); };
const u = seededUniform(40);
const specials = [0, -0, 1e-310, -1e-310, 1e300, -1e300, Infinity, -Infinity, NaN, 1, -1];
const lengths = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];
const inputs = [];
for (const L of lengths) {
  inputs.push(Array.from({length: L}, () => u() - 0.5));                              // ordinary
  inputs.push(Array.from({length: L}, () => (u() - 0.5) * 10 ** Math.floor(u() * 16 - 8))); // mixed scales
  inputs.push(Array.from({length: L}, (_, i) => (i === 0 ? 1 : 0)));                 // impulse
  inputs.push(Array.from({length: L}, () => 1));                                     // constant
  inputs.push(Array.from({length: L}, (_, i) => specials[i % specials.length]));     // ±0, subnormal, huge, ±∞, NaN
}

test('fftReal is bit-for-bit identical to the periodogram-frequency copy, and the engine export is unchanged', () => {
  for (const x of inputs) {
    const a = fftReal(x), b = pfFft(x), c = pf.fft(Float64Array.from(x));
    sameArr(a.re, b.re, `re L=${x.length}`); sameArr(a.im, b.im, `im L=${x.length}`);
    sameArr(c.re, b.re, `engine re L=${x.length}`); sameArr(c.im, b.im, `engine im L=${x.length}`);
  }
  for (const L of [3, 6, 12, 100]) { assert.throws(() => fftReal(new Float64Array(L)), RangeError); assert.throws(() => pf.fft(new Float64Array(L)), RangeError); }
});

test('fftInPlace is bit-for-bit identical to the taper copy for real and complex input', () => {
  for (const x of inputs) for (const complex of [false, true]) {
    const im0 = x.map((v, i) => (complex ? x[(i * 7 + 3) % x.length] * 0.5 : 0));
    const r1 = Float64Array.from(x), i1 = Float64Array.from(im0), r2 = Float64Array.from(x), i2 = Float64Array.from(im0);
    fftInPlace(r1, i1); tpFft(r2, i2);
    sameArr(r1, r2, `re L=${x.length} complex=${complex}`); sameArr(i1, i2, `im L=${x.length} complex=${complex}`);
  }
});

test('engine outputs that use the FFT are unchanged (taper kernels and periodograms)', () => {
  // Recompute with the frozen copy and compare with the engines, which now call the shared FFT.
  for (const name of tp.TAPERS) for (const N of [64, 256]) for (const M of [N, 4 * N]) {
    const h = tp.taper(name, N);
    let L = 1; while (L < Math.max(M, h.length)) L <<= 1;
    const re = new Float64Array(L), im = new Float64Array(L); re.set(h); tpFft(re, im);
    sameArr(tp.kernelGrid(h, M), Array.from({length: L / 2 + 1}, (_, k) => re[k] * re[k] + im[k] * im[k]), `kernelGrid ${name} N=${N} M=${M}`);
  }
  const x = Array.from({length: 128}, () => u() - 0.5), h = tp.taper('hann', 128);
  const re = new Float64Array(256), im = new Float64Array(256); for (let n = 0; n < 128; n++) re[n] = h[n] * x[n]; tpFft(re, im);
  sameArr(tp.taperedPeriodogram(x, h, 256), Array.from({length: 129}, (_, k) => (re[k] * re[k] + im[k] * im[k]) / 128), 'taperedPeriodogram');
});

test('the shared FFT matches a direct DFT (independent accuracy check, X[k] = Σ x[n]e^{−j2πkn/L})', () => {
  for (const L of [1, 2, 8, 64, 512]) {
    const x = Array.from({length: L}, () => u() - 0.5), {re, im} = fftReal(x);
    for (let k = 0; k < L; k++) {
      let dr = 0, di = 0;
      for (let n = 0; n < L; n++) { const w = -2 * Math.PI * ((k * n) % L) / L; dr += x[n] * Math.cos(w); di += x[n] * Math.sin(w); }
      assert.ok(Math.abs(re[k] - dr) < 1e-12 * L && Math.abs(im[k] - di) < 1e-12 * L, `L=${L} k=${k}`);
    }
  }
});
