// Regression tests for the review of the all-frequencies periodogram extension.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {taper, exactMoments, derivationSteps, sinusoidReadout} from '../site/visualizations/periodogram-frequency-engine.js';

const html = readFileSync(new URL('../site/visualizations/periodogram.html', import.meta.url), 'utf8');

test('at f = 0 and ½ the derivation includes the kurtosis term for non-Gaussian i.i.d. data', () => {
  for (const p of ['uniform', 'laplace']) for (const f of [0, 0.5]) {
    const m = exactMoments(p, taper('rectangular', 64, 'energy'), f);
    assert.notEqual(m.kurtTerm, 0);
    const step = derivationSteps(p, 'rectangular', 64, f)[3].formula;
    assert.match(step, /κσ⁴Σh⁴\/N²/);
    assert.match(step, new RegExp(`= ${m.variance.toFixed(4)}$`));
  }
  assert.doesNotMatch(derivationSteps('white', 'rectangular', 64, 0)[3].formula, /κ/);
});

test('Q vanishes on f = k/(2N) for white noise with the rectangular taper, but not for coloured noise', () => {
  const N = 32, h = taper('rectangular', N, 'energy');
  for (const k of [3, 7, 20]) assert.ok(Math.abs(exactMoments('white', h, k / (2 * N)).pseudo) < 1e-12);
  const worst = Math.max(...[3, 7, 20].map(k => { const m = exactMoments('ar1', h, k / (2 * N)); return Math.abs(m.pseudo) / m.mean; }));
  assert.ok(worst > 1e-3, `AR(1) |Q|/E ${worst}`);
  assert.match(html, /white noise with the rectangular taper at f = k\/\(2N\)/);
});

test('the sinusoid readout excludes DC and Nyquist, and the page says why', () => {
  for (const f0 of [0, 0.5]) assert.throws(() => sinusoidReadout({taperKind: 'hann', N: 64, amplitude: 1, f0, sigma2: 0.1}), RangeError);
  assert.match(html, /0 &lt; f₀ &lt; ½/);
  assert.match(html, /random power A²cos²φ/);
});

test('coherent-gain amplitude reading is accurate on a bin, up to image leakage', () => {
  for (const taperKind of ['hann', 'hamming']) {
    const r = sinusoidReadout({taperKind, N: 128, amplitude: 2, f0: 20 / 128, sigma2: 0.5});
    assert.ok(Math.abs(r.coherent.amplitudeAtBin - 2) < 0.01, `${taperKind}: ${r.coherent.amplitudeAtBin}`);
    assert.ok(r.energy.amplitudeAtBin < 2 * 0.95, 'energy scaling underestimates amplitudes');
  }
});
