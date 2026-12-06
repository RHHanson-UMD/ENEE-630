import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {taper, expectedTapered, truePsd, windowMetrics, biasSummary, frequencyGrid} from '../site/visualizations/taper-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/taper-bias-variance.html');
const js = read('visualizations/taper-bias-variance.js');

test('every element id used by the controller exists exactly once in the page', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 30, `found ${ids.size} ids`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('presets exist, controls are labelled, and nothing points at private storage', () => {
  for (const [, key] of html.matchAll(/data-preset="([^"]+)"/g)) assert.ok(js.includes(`${key}: {`), key);
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
  assert.match(html, /ORIGINAL SYNTHETIC EXAMPLE/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'cycles/sample', 'r[k] = E', 'A(z) = 1 +']) assert.ok(notes[0].includes(s), s);
  for (const s of ['Σ h[n]² = 1', 'h[n] = 1/√N', 'P̂<sub>TAPERED</sub>', 'Chebyshev', 'Zeroth-order DPSS', 'Four estimators at a glance']) assert.ok(html.includes(s), s);
  // The page states the correct variance cases and does not comment on the source.
  assert.doesNotMatch(html, /slide 22|discrepanc|not corrected|flagged/i);
  assert.match(html, /Variance at the ends of the band:<\/strong> the variance ratio Var P̂\/\(E P̂\)² rises at f = 0 and ½/);
  assert.match(read('index.html'), /href="\.\/visualizations\/taper-bias-variance\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/taper-bias-variance\.html"/);
});

test('worked-example numbers printed on the page match the engine', () => {
  // Example 1: h = [1, 2, 2, 1], white noise.
  const h = Float64Array.from([1, 2, 2, 1]);
  assert.equal(expectedTapered('white', h, [0.3])[0], 2.5); assert.match(html, /= 10\/4 = 2\.5/);
  assert.ok(Math.abs(Math.sqrt(0.4) - 0.632) < 5e-4); assert.match(html, /√0\.4 ≈ 0\.632/);
  assert.ok(Math.abs(windowMetrics(h).enbwBins - 1.111) < 5e-4); assert.match(html, /4·10\/36 ≈ 1\.111 bins/);
  // Example 2: AR(4), N = 128, f = 0.4.
  const P = truePsd('ar4', 0.4), er = expectedTapered('ar4', taper('rectangular', 128), [0.4])[0], eh = expectedTapered('ar4', taper('hann', 128), [0.4])[0];
  assert.ok(Math.abs(P - 0.0130) < 5e-5 && Math.abs(er - 3.986) < 5e-4 && Math.abs(eh - 0.0130) < 5e-5);
  assert.ok(Math.abs(10 * Math.log10(er / P) - 24.9) < 0.05);
  assert.match(html, /P\(0\.4\) ≈ 0\.0130\.   No taper: E P̂ ≈ 3\.986 \(\+24\.9 dB\)\.   Hann: E P̂ ≈ 0\.0130 \(0\.0 dB\)/);
  const peakDb = 10 * Math.log10(Math.max(...biasSummary('ar4', taper('hann', 128), frequencyGrid(4097)).truth));
  assert.ok(Math.abs(peakDb - 44) < 0.5 && Math.abs(peakDb - 10 * Math.log10(P) - 63) < 0.5);
  const atPeak = name => { const b = biasSummary('ar4', taper(name, 128), frequencyGrid(4097)); return b.errorDb[b.truth.indexOf(Math.max(...b.truth))]; };
  assert.ok(Math.abs(atPeak('hann') + 2.6) < 0.05 && Math.abs(atPeak('rectangular') + 1.9) < 0.05);
  assert.match(html, /about 2\.6 dB low at the peak against 1\.9 dB for the rectangle/);
});
