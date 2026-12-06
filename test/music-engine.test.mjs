import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_M, steering, project, PRESETS, preset, exactR, trace, eig, record, sampleR, zeros, zeroFreq, pseudo, pisarenko, music, peaks, resolves, periodogram, finiteModel, practiceProblem } from '../site/visualizations/music-engine.js';
import { createUniform } from '../site/visualizations/polyphase-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const fdist = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
function randomModel(r, p) {
  const f = []; while (f.length < p) { const c = -0.5 + r(); if (f.every(x => fdist(x, c) > 0.08)) f.push(c); }
  return { f, A: f.map(() => 0.4 + r()), s2: 0.05 + 0.5 * r() };
}

test('the exact R: Hermitian, trace M(ΣAᵢ² + σ²), p signal eigenvalues and M − p equal to σ²', () => {
  const r = createUniform(5);
  for (let t = 0; t < 40; t++) {
    const p = 1 + Math.floor(r() * 3), M = p + 1 + Math.floor(r() * (MAX_M - p)), m = randomModel(r, p), R = exactR(m, M), E = eig(R);
    for (let i = 0; i < M; i++) for (let k = 0; k < M; k++) { close(R[i][k][0], R[k][i][0], 1e-13); close(R[i][k][1], -R[k][i][1], 1e-13); }
    const tr = M * (m.A.reduce((s, a) => s + a * a, 0) + m.s2);
    close(trace(R), tr, 1e-10); close(E.values.reduce((s, v) => s + v, 0), tr, 1e-9, 'eigenvalue sum');
    for (let k = 0; k < M - p; k++) close(E.values[k], m.s2, 1e-9, `noise eigenvalue ${k}`);
    assert.ok(E.values[M - p] > m.s2 + 1e-3, 'signal eigenvalues exceed σ²');
  }
});

test('with the exact R, Sᴴv = 0 to 1e−10 for every noise eigenvector, for random models', () => {
  const r = createUniform(17);
  for (let t = 0; t < 40; t++) {
    const p = 1 + Math.floor(r() * 3), M = p + 1 + Math.floor(r() * (MAX_M - p)), m = randomModel(r, p), E = eig(exactR(m, M));
    for (let k = 0; k < M - p; k++) for (const f of m.f) assert.ok(Math.hypot(...project(f, E.vectors[k])) < 1e-10, `M=${M} p=${p}`);
    for (let k = M - p; k < M; k++) assert.ok(Math.max(...m.f.map(f => Math.hypot(...project(f, E.vectors[k])))) > 1e-3);
  }
  // project(f, v) is e(f)ᴴv
  const v = [[0.3, -0.2], [1, 0.5], [-0.4, 0.1]], e = steering(0.17, 3); let re = 0, im = 0;
  e.forEach(([a, b], k) => { re += a * v[k][0] + b * v[k][1]; im += a * v[k][1] - b * v[k][0]; });
  close(project(0.17, v)[0], re, 1e-15); close(project(0.17, v)[1], im, 1e-15);
});

test('Pisarenko: zeros on the unit circle at angles −2πfᵢ (to 1e−8), and λ_min = σ²', () => {
  const r = createUniform(29);
  for (const m of [...Object.keys(PRESETS).map(preset), ...Array.from({ length: 25 }, () => randomModel(r, 1 + Math.floor(r() * 4)))]) {
    const P = pisarenko(m), want = [...m.f].sort((a, b) => a - b);
    close(P.lambdaMin, m.s2, 1e-9); assert.equal(P.zeros.length, m.f.length);
    for (const z of P.zeros) close(Math.hypot(...z), 1, 1e-8, 'on the circle');
    P.freqs.forEach((q, i) => assert.ok(fdist(q, want[i]) < 1e-8, `${q} vs ${want[i]}`));
  }
  close(zeroFreq([Math.cos(-2 * Math.PI * 0.3), Math.sin(-2 * Math.PI * 0.3)]), 0.3, 1e-15);
});

test('zeros(): roots of a known complex polynomial', () => {
  const want = [[0.5, 0.2], [-0.3, 0.9], [1.1, -0.4]];
  let c = [[1, 0]]; for (const w of want) { const n = Array.from({ length: c.length + 1 }, () => [0, 0]); c.forEach((v, i) => { n[i][0] += v[0]; n[i][1] += v[1]; n[i + 1][0] -= v[0] * w[0] - v[1] * w[1]; n[i + 1][1] -= v[0] * w[1] + v[1] * w[0]; }); c = n; }
  const got = zeros(c.map(([a, b]) => [2 * a - b, a + 2 * b])); // scaled by (2 + j): same roots
  for (const w of want) assert.ok(got.some(g => Math.hypot(g[0] - w[0], g[1] - w[1]) < 1e-10));
});

test('MUSIC with the exact R: peaks at fᵢ to 1e−6, and noise-polynomial zeros include the true ones', () => {
  for (const key of Object.keys(PRESETS)) for (const M of [6, 9, 12]) {
    const m = preset(key), Mu = music(exactR(m, M), m.f.length), pk = peaks(Mu.spectrum, m.f.length), want = [...m.f].sort((a, b) => a - b);
    pk.forEach((q, i) => assert.ok(fdist(q, want[i]) < 1e-6, `${key} M=${M}: ${q} vs ${want[i]}`));
    for (const zs of Mu.zerosEach) for (const f of m.f) assert.ok(zs.some(z => Math.abs(Math.hypot(...z) - 1) < 1e-6 && fdist(zeroFreq(z), f) < 1e-6), `${key} M=${M} f=${f}`);
  }
});

test('MUSIC with a seeded sample R̂ (N = 4000): peaks within 0.003 of fᵢ, and the sample R̂ is Hermitian and near R', () => {
  for (const key of Object.keys(PRESETS)) {
    const m = preset(key), M = 8, x = record(m, 4000, 11), Rh = sampleR(x, M), R = exactR(m, M);
    let worst = 0; for (let i = 0; i < M; i++) for (let k = 0; k < M; k++) { close(Rh[i][k][0], Rh[k][i][0], 1e-13); worst = Math.max(worst, Math.hypot(Rh[i][k][0] - R[i][k][0], Rh[i][k][1] - R[i][k][1])); }
    assert.ok(worst < 0.15, `${key}: ${worst}`);
    const pk = peaks(music(Rh, m.f.length).spectrum, m.f.length), want = [...m.f].sort((a, b) => a - b);
    pk.forEach((q, i) => assert.ok(fdist(q, want[i]) < 0.003, `${key}: ${q} vs ${want[i]}`));
  }
});

test('resolution over 40 seeds (a peak counts within Δ/4): MUSIC beats the periodogram below 1/N, and both succeed far above it', () => {
  const rate = (sep, snr, N, M) => { const m = finiteModel(sep, snr); let pg = 0, mu = 0; for (let s = 1; s <= 40; s++) { const x = record(m, N, s); if (resolves(periodogram(x), m.f, sep / 4)) pg++; if (resolves(music(sampleR(x, M), 2).spectrum, m.f, sep / 4)) mu++; } return { pg, mu }; };
  const below = rate(0.02, 20, 32, 12); assert.ok(0.02 < 1 / 32);
  assert.ok(below.mu >= 38 && below.pg <= 8, JSON.stringify(below));
  const wide = rate(0.15, 10, 128, 8); assert.ok(wide.mu === 40 && wide.pg === 40, JSON.stringify(wide));
});

test('wrong model order: too small loses a peak (exact R); the eigenvalue gap sits at the true p', () => {
  const m = preset('three'), R = exactR(m, 8), right = music(R, 3), low = music(R, 2);
  assert.equal(resolves(right.spectrum, m.f, 1e-4), true); assert.equal(resolves(low.spectrum, m.f, 0.01), false);
  const v = right.values, ratios = v.slice(1).map((x, i) => x / v[i]), gapAt = ratios.indexOf(Math.max(...ratios));
  assert.equal(8 - 1 - gapAt, 3);
  assert.throws(() => music(R, 8), RangeError); assert.throws(() => exactR(m, 3), RangeError);
});

test('pseudo-spectra are positive and periodic', () => {
  const m = preset('two'), Mu = music(exactR(m, 6), 2);
  for (const f of [-0.4, 0, 0.2]) { assert.ok(Mu.spectrum(f) > 0); close(Mu.spectrum(f), Mu.spectrum(f + 1), 1e-9 * Mu.spectrum(f)); close(pseudo(f, Mu.noise), Mu.spectrum(f), 1e-12); }
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), E = eig(exactR({ f: [P.f], A: [P.A], s2: P.s2 }, P.M));
    close(E.values[P.M - 1], P.answers.lmax, 1e-9); close(E.values[0], P.answers.lmin, 1e-9);
    const z = pisarenko({ f: [P.f], A: [P.A], s2: P.s2 }).zeros[0]; close(Math.atan2(z[1], z[0]) * 180 / Math.PI, P.answers.angle, 1e-6);
  }
});
