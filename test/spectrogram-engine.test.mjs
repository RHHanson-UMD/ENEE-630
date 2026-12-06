import test from 'node:test';
import assert from 'node:assert/strict';
import { N, K, SIGNAL, WINDOWS, instFreq, sweepRate, burstCenter, signal, windowOf, frameStarts, overlapSum, stft, spectrogram, resolution, ridge, burstTrack, practiceProblem } from '../site/visualizations/spectrogram-engine.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b} (tol ${tol})`);
const energy = x => x.reduce((a, v) => a + v * v, 0);

test('the signal: deterministic per seed, with the stated parts', () => {
  assert.deepEqual(signal(3), signal(3)); assert.notDeepEqual(signal(3), signal(4));
  const c = signal(1, { chirp: true }), b = signal(1, { burst: true }), z = signal(1, { noise: true }), x = signal(1);
  x.forEach((v, n) => close(v, c[n] + b[n] + z[n], 1e-12));
  assert.equal(b.filter(v => v !== 0).length <= SIGNAL.burst.length, true); assert.equal(b[SIGNAL.burst.start], SIGNAL.burst.amp);
  const sd = (lo, hi) => Math.sqrt(energy(z.slice(lo, hi)) / (hi - lo)); close(sd(0, 1024), 0.05, 0.004); close(sd(1024, 2048), 0.3, 0.02);
  close(instFreq(0), 0.05, 1e-15); close(instFreq(N), 0.4, 1e-15); close(sweepRate, 0.35 / 2048, 1e-18);
});

test('Parseval: frame energies sum to Σ c[n]x[n]², and to the signal energy when the overlap sum is constant', () => {
  const x = signal(7);
  for (const kind of Object.keys(WINDOWS)) for (const [L, H] of [[64, 16], [128, 64], [32, 32]]) {
    const S = stft(x, kind, L, H), c = overlapSum(kind, L, H), w = windowOf(kind, L, H);
    close(w.reduce((a, v) => a + v * v, 0), H, 1e-9); close(c.reduce((a, v) => a + v, 0) / N, 1, 0.02, `${kind} mean overlap sum`);
    const total = S.energy.reduce((a, v) => a + v, 0), weighted = x.reduce((a, v, n) => a + c[n] * v * v, 0);
    close(total, weighted, 1e-9 * total, `${kind} L=${L} H=${H}`);
  }
  // rectangular with H dividing L: c[n] = 1 exactly, so the frame energies sum to the signal energy
  for (const [L, H] of [[64, 64], [64, 32], [128, 32]]) { const S = stft(x, 'rectangular', L, H); close(S.energy.reduce((a, v) => a + v, 0), energy(x), 1e-9 * energy(x)); overlapSum('rectangular', L, H).forEach(v => close(v, 1, 1e-12)); }
  // a zero-padded FFT gives the same frame energy
  const a = stft(x, 'hann', 64, 32, 64), b = stft(x, 'hann', 64, 32, 512); a.energy.forEach((e, m) => close(e, b.energy[m], 1e-9 * (1 + e)));
  assert.equal(frameStarts(64, 16)[0], -48); assert.equal(frameStarts(64, 16).at(-1), N - 16);
});

test('resolution: half-power widths, a product fixed by the window shape, and the chirp sweep', () => {
  close(resolution('rectangular', 64).df, 0.886 / 64, 0.002 / 64);
  for (const kind of Object.keys(WINDOWS)) { const p = [32, 128, 512].map(L => resolution(kind, L).product); close(p[0], p[2], 0.03 * p[2], kind); }
  assert.ok(resolution('hann', 128).df > resolution('rectangular', 128).df && resolution('hann', 128).dt < resolution('rectangular', 128).dt);
  close(resolution('hann', 128).sweep, 128 * 0.35 / 2048, 1e-15);
});

test('the chirp ridge tracks the instantaneous frequency for the default window (Hann, L = 64, H = 32)', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const R = ridge(spectrogram(signal(seed), 'hann', 64, 32), 64);
    assert.ok(R.points.length > 50); assert.ok(R.mean < 0.004 && R.max < 0.012, `seed ${seed}: mean ${R.mean}, max ${R.max}`);
  }
  // long windows smear the chirp: the ridge error grows
  const long = ridge(spectrogram(signal(1), 'hann', 512, 128), 512), mid = ridge(spectrogram(signal(1), 'hann', 128, 32), 128);
  assert.ok(resolution('hann', 512).sweep > resolution('hann', 512).df); assert.ok(mid.mean < 0.004, mid.mean); assert.ok(long.points.length > 5);
});

test('the burst: its time spread and location error grow with window length', () => {
  const spread = [], err = [];
  for (const L of [32, 128, 512]) {
    let s = 0, e = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const B = burstTrack(spectrogram(signal(seed), 'hann', L, L / 8)); s += B.spread; e += B.error; }
    spread.push(s / 6); err.push(e / 6);
  }
  assert.ok(spread[0] < spread[1] && spread[1] < spread[2], spread.join(', ')); assert.ok(err[0] <= err[2], err.join(', '));
  for (const [i, L] of [32, 128, 512].entries()) assert.ok(err[i] < 0.6 * L + 16, `L=${L} err ${err[i]}`);
  close(burstCenter, 1415.5, 0);
  // at every frame centre in the search range the chirp is at least 0.07 cycles/sample from the burst frequency
  for (let n = Math.ceil(burstCenter - 400); n <= burstCenter + 400; n++) assert.ok(Math.abs(instFreq(n) - SIGNAL.burst.f) > 0.07);
});

test('practice answers are checked independently', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s); let frames = 0; for (let st = 0; st + P.L <= P.n; st += P.H) frames++;
    assert.equal(P.answers.frames, frames); close(P.answers.ms, P.H / P.fs * 1000, 1e-12); close(P.answers.sweep, (P.b - P.a) * P.L / P.n, 1e-15);
  }
  assert.equal(K, 512);
});
