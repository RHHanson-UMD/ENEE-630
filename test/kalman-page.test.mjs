import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as K from '../site/visualizations/kalman-engine.js';
import {DEFAULTS, PRESETS, N_STEPS} from '../site/visualizations/kalman-predictor.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/kalman-predictor.html');
const js = read('visualizations/kalman-predictor.js');
const text = html.replace(/<[^>]+>/g, '');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (let i = 1; i <= 5; i++) ids.add(`val-${i}`);
  assert.ok(ids.size > 25, `found ${ids.size} ids`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const p of [DEFAULTS, ...Object.values(PRESETS)]) for (const k of ['q', 'r', 'k0']) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${p[k]}"`), `${k}=${p[k]}`);
  assert.match(html, new RegExp(`Run to n = ${N_STEPS}`));
});

test('presets exist on both sides and do what their labels say', () => {
  const keys = [...html.matchAll(/data-(?:preset|load)="([^"]+)"/g)].map(m => m[1]);
  for (const k of keys) assert.ok(k in PRESETS, k);
  for (const k of Object.keys(PRESETS)) assert.ok(keys.includes(k), k);
  const P = k => ({q: Number(PRESETS[k].q), r: Number(PRESETS[k].r), k0: Number(PRESETS[k].k0)});
  const g = k => K.steadyState(P(k)).G[0];
  assert.ok(g('model') < g('base'), 'trusting the model lowers the gain');
  assert.ok(g('sensor') > g('base'), 'trusting the sensor raises the gain');
  // The confident start reaches the same steady state.
  const a = K.run({...P('sure'), N: 200}).at(-1).G, b = K.run({...P('base'), N: 200}).at(-1).G;
  assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9);
});

test('sources, conventions and publication boundaries', () => {
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_|[A-Z]:\\\\/i);
  assert.match(html, /ORIGINAL SYNTHETIC EXAMPLE/);
  assert.match(html, /ENEE 630 Lecture 17 \(November 4, 2026\), class notes p\. 2, board photos and lecture transcript/);
  assert.match(html, /ENEE 630 Lecture 18 \(November 9, 2026\), class notes pp\. 1–4, board photos pp\. 5–6 and lecture transcript/);
  assert.match(html, /\[HAY\] Ch\. 7/);
  assert.match(html, /Journal of Basic Engineering<\/em> 82\(1\), 1960/);
  assert.match(html, /TR 95-041; it uses the predict\/correct form/);
  for (const eq of ['① G(n) = F K(n,n−1) Cᵀ [C K(n,n−1) Cᵀ + Q₂]⁻¹', '② α(n) = y(n) − C x̂(n|𝒴', '④ K(n) = K(n,n−1) − F⁻¹ G(n) C K(n,n−1)', '⑤ K(n+1,n) = F K(n) Fᵀ + Q₁']) assert.ok(html.includes(eq), eq);
  assert.match(html, /det F = 1/);
  assert.match(html, /Beyond the lecture/);
  assert.match(html, /not an official UMD course website/);
  assert.match(html, /href="\.\/wiener-error-surface\.html"/);
  // Avoid list: no "FPE" abbreviation, no finance examples, no derivation of the K(n) identities.
  assert.doesNotMatch(text, /\bFPE\b|stock|volatility|rolling[- ]window|price/i);
  assert.doesNotMatch(text, /prove that K\(n\)|proof that K\(n\)|show that K\(n\) is/i);
  assert.doesNotMatch(text, /homework|\bHW\s*\d|recitation|\bexams?\b|project|course staff|discrepanc/i);
  assert.match(read('index.html'), /href="\.\/visualizations\/kalman-predictor\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/kalman-predictor\.html"/);
});

test('numbers printed in the worked examples match the engine', () => {
  const [r1] = K.run({q: 0.05, r: 4, k0: 10, N: 2, seed: 1}), f = v => v.toFixed(4);
  assert.equal(r1.S, 14); assert.equal(f(r1.G[0]), '0.7143'); assert.equal(r1.G[1], 0);
  assert.deepEqual(r1.Kf.flat().map(f), ['2.8571', '0.0000', '0.0000', '10.0000']);
  assert.deepEqual(r1.Knext.flat().map(f), ['12.8738', '10.0250', '10.0250', '10.0500']);
  assert.match(html, /K\(1\) = \[\[10 − 100\/14, 0\], \[0, 10\]\] ≈ \[\[2\.8571, 0\], \[0, 10\]\],  K\(2,1\) = F K\(1\) Fᵀ \+ Q₁ ≈ \[\[12\.8738, 10\.025\], \[10\.025, 10\.05\]\]/);
  const s = K.steadyState({q: 0.05, r: 4});
  assert.equal(f(s.G[0]), '0.4650'); assert.equal(f(s.G[1]), '0.0883'); assert.equal(f(s.K[0][0]), '2.4184'); assert.equal(f(s.K[0][0] + 4), '6.4184');
  assert.match(html, /G\(n\) → \[0\.4650, 0\.0883\]ᵀ,  K₁₁\(n\+1,n\) → 2\.4184,  innovation variance → 2\.4184 \+ 4 = 6\.4184/);
  const g20 = K.run({q: 0.05, r: 4, k0: 10, N: 20, seed: 1}).at(-1).G;
  assert.ok(Math.abs(g20[0] - s.G[0]) < 1e-3 && Math.abs(g20[1] - s.G[1]) < 1e-3); assert.match(html, /By n = 20 the gain is within 0\.001/);
  assert.ok(Math.abs(K.scalarFixedPoint(1, 1, 1) - (1 + Math.sqrt(5)) / 2) < 1e-15); assert.match(html, /\(1 \+ √5\)\/2 ≈ 1\.6180/);
  // Misconception: the gain does not depend on the seed.
  assert.deepEqual(K.run({q: 0.05, r: 4, k0: 10, N: 30, seed: 1}).map(r => r.G), K.run({q: 0.05, r: 4, k0: 10, N: 30, seed: 99}).map(r => r.G));
});
