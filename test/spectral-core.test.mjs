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

// ---- AR autocorrelation and PSD (#40 step 2). Originals frozen VERBATIM from main at 9034b66. ----
import {arAcf, arPsd, COURSE_AR2, COURSE_AR4} from '../site/visualizations/spectral-core.js';

function pfTrueAcf({a, sigma2}, maxLag) { // periodogram-frequency-engine.js trueAcf after proc(name)
  const p = a.length;
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new RangeError('maxLag must be a nonnegative integer.');
  const r = new Float64Array(maxLag + 1);
  if (p === 0) { r[0] = sigma2; return r; }
  const M = Array.from({length: p + 1}, () => new Float64Array(p + 2));
  for (let k = 0; k <= p; k++) {
    M[k][k] += 1;
    for (let i = 1; i <= p; i++) M[k][Math.abs(k - i)] -= a[i - 1];
    M[k][p + 1] = k === 0 ? sigma2 : 0;
  }
  for (let c = 0; c <= p; c++) {
    let piv = c; for (let r2 = c + 1; r2 <= p; r2++) if (Math.abs(M[r2][c]) > Math.abs(M[piv][c])) piv = r2;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r2 = 0; r2 <= p; r2++) if (r2 !== c) { const m = M[r2][c] / M[c][c]; for (let j = c; j <= p + 1; j++) M[r2][j] -= m * M[c][j]; }
  }
  const base = M.map((row, i) => row[p + 1] / row[i]);
  for (let k = 0; k <= maxLag; k++) {
    if (k <= p) r[k] = base[k];
    else { let s = 0; for (let i = 1; i <= p; i++) s += a[i - 1] * r[k - i]; r[k] = s; }
  }
  return r;
}
function tpSolve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function tpTrueAcf({a, sigma2}, maxLag) { // taper-engine.js trueAcf after getProcess(name)
  const p = a.length;
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new RangeError('maxLag must be a non-negative integer.');
  const r = new Float64Array(maxLag + 1);
  if (p === 0) { r[0] = sigma2; return r; }
  const A = Array.from({length: p + 1}, () => new Array(p + 1).fill(0)), b = new Array(p + 1).fill(0);
  for (let k = 0; k <= p; k++) {
    A[k][k] += 1;
    for (let i = 1; i <= p; i++) A[k][Math.abs(k - i)] -= a[i - 1];
  }
  b[0] = sigma2;
  const head = tpSolve(A, b);
  for (let k = 0; k <= Math.min(p, maxLag); k++) r[k] = head[k];
  for (let k = p + 1; k <= maxLag; k++) { let s = 0; for (let i = 1; i <= p; i++) s += a[i - 1] * r[k - i]; r[k] = s; }
  return r;
}
function pfTruePsd({a, sigma2}, f) {
  let re = 1, im = 0;
  a.forEach((ak, i) => { re -= ak * Math.cos(2 * Math.PI * f * (i + 1)); im += ak * Math.sin(2 * Math.PI * f * (i + 1)); });
  return sigma2 / (re * re + im * im);
}
function tpTruePsd({a, sigma2}, f) {
  let re = 1, im = 0;
  a.forEach((ak, i) => { const w = 2 * Math.PI * f * (i + 1); re -= ak * Math.cos(w); im += ak * Math.sin(w); });
  return sigma2 / (re * re + im * im);
}

// Models: both engines' tables, plus stable random AR(1)–AR(6) built from poles inside the unit circle,
// near-unit-root and pure-delay cases, and σ² other than 1.
const arModels = [...Object.values(pf.PROCESSES), ...Object.values(tp.PROCESSES)].map(p => ({a: [...p.a], sigma2: p.sigma2}));
for (let t = 0; t < 60; t++) {
  const p = 1 + (t % 6), poles = [];
  while (poles.length < p) {
    const rad = 0.05 + 0.94 * u(), ang = Math.PI * u();
    if (p - poles.length >= 2 && u() < 0.6) poles.push([rad * Math.cos(ang), rad * Math.sin(ang)], [rad * Math.cos(ang), -rad * Math.sin(ang)]);
    else poles.push([(u() < 0.5 ? -1 : 1) * rad, 0]);
  }
  let c = [[1, 0]]; // ∏(1 − z_k z⁻¹), complex arithmetic; imaginary parts cancel for conjugate pairs
  for (const [zr, zi] of poles) { const n = c.map(v => v.slice()).concat([[0, 0]]); for (let k = 0; k < c.length; k++) { n[k + 1][0] -= zr * c[k][0] - zi * c[k][1]; n[k + 1][1] -= zr * c[k][1] + zi * c[k][0]; } c = n; }
  arModels.push({a: c.slice(1).map(v => -v[0]), sigma2: [1, 0.25, 3.7][t % 3]});
}
arModels.push({a: [0.999], sigma2: 1}, {a: [-0.999], sigma2: 2}, {a: [0, 0, 0.5], sigma2: 1}, {a: [0, -0.81], sigma2: 1});

test('arAcf is bit-for-bit identical to both engine copies (every lag range, including maxLag < p)', () => {
  for (const m of arModels) for (const L of [0, 1, 2, 3, 5, 17, 256, 600]) {
    const s = arAcf(m.a, m.sigma2, L);
    sameArr(s, pfTrueAcf(m, L), `pf a=${m.a} L=${L}`);
    sameArr(s, tpTrueAcf(m, L), `taper a=${m.a} L=${L}`);
  }
});

test('arPsd is bit-for-bit identical to both engine copies', () => {
  const fs = [...Array.from({length: 2001}, (_, i) => -0.5 + i / 2000), 0, -0, 0.5, 0.123456789, 1e-9, 0.75, 3.2];
  for (const m of arModels) for (const f of fs) {
    const v = arPsd(m.a, m.sigma2, f);
    assert.ok(Object.is(v, pfTruePsd(m, f)) && Object.is(v, tpTruePsd(m, f)), `a=${m.a} f=${f}`);
  }
});

test('engine trueAcf / truePsd keep their names, validation, messages and outputs', () => {
  for (const [E, ref, msg] of [[pf, pfTrueAcf, 'maxLag must be a nonnegative integer.'], [tp, tpTrueAcf, 'maxLag must be a non-negative integer.']]) {
    for (const [name, p] of Object.entries(E.PROCESSES)) for (const L of [0, 3, 64, 512]) {
      sameArr(E.trueAcf(name, L), ref(p, L), `${name} L=${L}`);
      for (const f of [0, 0.1, 0.25, 0.5]) assert.ok(Object.is(E.truePsd(name, f), tpTruePsd(p, f)), `${name} f=${f}`);
    }
    for (const bad of [-1, 1.5, NaN, '3']) assert.throws(() => E.trueAcf('white', bad), {name: 'RangeError', message: msg});
    assert.throws(() => E.trueAcf('ar9', 3), /Unknown process/); assert.throws(() => E.truePsd('ar9', 0.1), /Unknown process/);
  }
  assert.deepEqual([...pf.PROCESSES.ar2.a], [...COURSE_AR2]); assert.deepEqual([...tp.PROCESSES.ar4.a], [...COURSE_AR4]);
  assert.equal(pf.PROCESSES.ar2.a, tp.PROCESSES.ar2.a, 'both engines now share one coefficient array');
  assert.ok(Object.isFrozen(COURSE_AR2) && Object.isFrozen(COURSE_AR4));
});

test('arAcf is the autocorrelation of the model (independent checks)', () => {
  // AR(1) closed form r[k] = σ² a^k / (1 − a²).
  for (const a1 of [0.9, -0.5, 0.999]) { const r = arAcf([a1], 2, 6); for (let k = 0; k <= 6; k++) assert.ok(Math.abs(r[k] - 2 * a1 ** k / (1 - a1 * a1)) <= 1e-9 * r[0], `a=${a1} k=${k}`); }
  // Inverse DTFT of arPsd (midpoint rule; the integrand is smooth and periodic, so convergence is spectral).
  for (const m of arModels.filter(m => m.a.every(v => Math.abs(v) < 3)).slice(0, 30)) {
    const r = arAcf(m.a, m.sigma2, 4), K = 4096;
    for (let k = 0; k <= 4; k++) {
      let s = 0; for (let i = 0; i < K; i++) { const f = -0.5 + (i + 0.5) / K; s += arPsd(m.a, m.sigma2, f) * Math.cos(2 * Math.PI * f * k); }
      assert.ok(Math.abs(s / K - r[k]) <= 1e-6 * r[0], `a=${m.a.map(v => v.toFixed(3))} k=${k}: ${s / K} vs ${r[k]}`);
    }
  }
});

// ---- Shared taper shapes and energy scaling (issue #40, step 3). Frozen originals from main at d90dec0. ----
import {taperValue, scaleToEnergy} from '../site/visualizations/spectral-core.js';

function pfRawTaperFrozen(kind, N) { // periodogram-frequency-engine.js (private rawTaper)
  return Float64Array.from({length: N}, (_, n) => {
    if (kind === 'rectangular') return 1;
    const c = Math.cos(2 * Math.PI * n / (N - 1));
    if (kind === 'hann') return 0.5 - 0.5 * c;
    if (kind === 'hamming') return 0.54 - 0.46 * c;
    throw new RangeError(`Unknown taper "${kind}".`);
  });
}
function pfTaperFrozen(kind, N, normalization = 'energy') { // periodogram-frequency-engine.js, after its N and normalization checks
  const w = pfRawTaperFrozen(kind, N);
  const s1 = w.reduce((s, v) => s + v, 0), s2 = w.reduce((s, v) => s + v * v, 0);
  const k = normalization === 'energy' ? Math.sqrt(N / s2) : N / s1;
  return w.map(v => v * k);
}
function pfConstantsFrozen(kind, N) {
  const w = pfRawTaperFrozen(kind, N);
  const s1 = w.reduce((s, v) => s + v, 0), s2 = w.reduce((s, v) => s + v * v, 0), s4 = w.reduce((s, v) => s + v ** 4, 0);
  return {coherentGain: s1 / N, energy: s2 / N, enbwBins: N * s2 / (s1 * s1), fourthMoment: s4 / (s2 * s2)};
}
function tpRawTaperFrozen(name, N) { // taper-engine.js, after its checkN
  const h = new Float64Array(N), L = N - 1;
  for (let n = 0; n < N; n++) {
    const u = Math.abs(2 * n / L - 1);
    switch (name) {
      case 'rectangular': h[n] = 1; break;
      case 'bartlett': h[n] = 1 - u; break;
      case 'hann': h[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / L); break;
      case 'hamming': h[n] = 0.54 - 0.46 * Math.cos(2 * Math.PI * n / L); break;
      case 'parzen': h[n] = u <= 0.5 ? 1 - 6 * u * u + 6 * u ** 3 : 2 * (1 - u) ** 3; break;
      default: throw new RangeError(`Unknown taper "${name}".`);
    }
  }
  return h;
}
function tpTaperFrozen(name, N) {
  const h = tpRawTaperFrozen(name, N);
  const s = Math.sqrt(N / h.reduce((a, v) => a + v * v, 0));
  return h.map(v => v * s);
}
const sameArray = (a, b) => a.constructor === b.constructor && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const sameObject = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.is(a[k], b[k]));
const sameThrow = (f, g, label) => {
  let e1 = null, e2 = null, v1, v2;
  try { v1 = f(); } catch (e) { e1 = e; }
  try { v2 = g(); } catch (e) { e2 = e; }
  if (e1 || e2) { assert.ok(e1 && e2 && e1.constructor === e2.constructor && e1.message === e2.message, `${label}: ${e1?.message} vs ${e2?.message}`); return null; }
  return [v1, v2];
};

test('taper-engine rawTaper and taper are bit-for-bit identical to the originals (every taper, N = 2..1200 and up to 4096)', () => {
  const Ns = []; for (let N = 2; N <= 1200; N++) Ns.push(N); Ns.push(2047, 2048, 4095, 4096);
  let values = 0;
  for (const k of tp.TAPERS) for (const N of Ns) {
    assert.ok(sameArray(tp.rawTaper(k, N), tpRawTaperFrozen(k, N)), `rawTaper ${k} ${N}`);
    assert.ok(sameArray(tp.taper(k, N), tpTaperFrozen(k, N)), `taper ${k} ${N}`);
    values += 2 * N;
  }
  assert.ok(values > 7e6, 'sweep size');
  for (const k of ['bogus', 'Hann', '']) assert.throws(() => tp.taper(k, 16), {name: 'RangeError', message: `Unknown taper "${k}".`});
  for (const N of [0, 1, 4097, 2.5, -3, NaN]) assert.throws(() => tp.taper('hann', N), {name: 'RangeError', message: 'Record length N must be an integer from 2 to 4096.'});
});

test('periodogram-frequency taper and taperConstants are bit-for-bit identical to the originals, including errors', () => {
  for (const k of [...pf.TAPERS, 'bartlett', 'parzen', 'bogus']) {
    for (const N of pf.LENGTHS) for (const norm of pf.NORMALIZATIONS) {
      const r = sameThrow(() => pf.taper(k, N, norm), () => pfTaperFrozen(k, N, norm), `taper ${k} ${N} ${norm}`);
      if (r) assert.ok(sameArray(r[0], r[1]), `taper ${k} ${N} ${norm}`);
    }
    // taperConstants does not validate N; N = 0 must still return (NaN constants) without throwing.
    for (const N of [...pf.LENGTHS, 0, 1, 2, 3, 17, 100, 4096]) {
      const r = sameThrow(() => pf.taperConstants(k, N), () => pfConstantsFrozen(k, N), `constants ${k} ${N}`);
      if (r) assert.ok(sameObject(r[0], r[1]), `constants ${k} ${N}`);
    }
  }
  assert.throws(() => pf.taper('bartlett', 64), {name: 'RangeError', message: 'Unknown taper "bartlett".'}, 'this lesson still offers only its three tapers');
  assert.doesNotThrow(() => pf.taperConstants('bogus', 0));
});

test('shared taper shapes are the textbook windows (independent small-N values)', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-15;
  const shape = (k, N) => Array.from({length: N}, (_, n) => taperValue(k, n, N));
  assert.deepEqual(shape('rectangular', 4), [1, 1, 1, 1]);
  assert.deepEqual(shape('bartlett', 5), [0, 0.5, 1, 0.5, 0]);
  [[0, 0.75, 0.75, 0]].forEach(ex => shape('hann', 4).forEach((v, i) => assert.ok(near(v, ex[i]), `hann ${i}`)));       // sin²(πn/3)
  [[0.08, 0.77, 0.77, 0.08]].forEach(ex => shape('hamming', 4).forEach((v, i) => assert.ok(near(v, ex[i]), `hamming ${i}`)));
  const pz = shape('parzen', 5); // u = 1, 0.5, 0, 0.5, 1
  [0, 0.25, 1, 0.25, 0].forEach((v, i) => assert.ok(near(pz[i], v), `parzen ${i}`));
  for (const k of tp.TAPERS) { const h = shape(k, 33); assert.ok(h.every((v, i) => near(v, h[32 - i])), `${k} symmetric`); assert.ok(near(h[16], 1), `${k} peak 1`); }
  const e = scaleToEnergy(Float64Array.from([1, 2, 2]));
  assert.ok(e instanceof Float64Array && near(e.reduce((s, v) => s + v * v, 0), 3), 'Σh² = N');
});
