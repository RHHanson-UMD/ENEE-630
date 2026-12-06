import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as E from '../site/visualizations/decimation-engine.js';
import {DEFAULTS, PRESETS, fracPi} from '../site/visualizations/decimation-aliasing.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/decimation-aliasing.html');
const js = read('visualizations/decimation-aliasing.js');
const text = html.replace(/<[^>]+>/g, '');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 25, `found ${ids.size} ids`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const name of Object.keys(E.SHAPES)) assert.match(html, new RegExp(`<option value="${name}"`), name);
  assert.match(html, /id="factor" type="range" min="2" max="6"/);
  assert.match(html, new RegExp(`id="edge" type="range" min="${E.J_MIN}" max="${E.J_MAX}"`));
});

test('presets exist on both sides and show what their labels claim', () => {
  const keys = [...html.matchAll(/data-(?:preset|load)="([^"]+)"/g)].map(m => m[1]);
  for (const k of keys) assert.ok(k in PRESETS, k);
  for (const k of Object.keys(PRESETS)) assert.ok(keys.includes(k), k);
  const run = p => E.analyze({shape: p.shape, M: p.factor, j: p.edge, filter: p.filter});
  for (const p of [DEFAULTS, ...Object.values(PRESETS)]) run(p);
  assert.equal(run(PRESETS.safe).overlap.aliased, false);
  assert.equal(run(PRESETS.alias).overlap.aliased, true);
  assert.equal(PRESETS.touch.factor * PRESETS.touch.edge, E.GRID); assert.equal(run(PRESETS.touch).overlap.aliased, false);
  assert.equal(run(PRESETS.filtered).overlap.aliased, false); assert.equal(run(PRESETS.filtered).conditionAliases, true);
  assert.equal(PRESETS.skew.shape, 'skew'); assert.equal(PRESETS.twoband.shape, 'twoband');
});

test('ω₀ labels reduce correctly', () => {
  assert.equal(fracPi(12), 'π/5'); assert.equal(fracPi(40), '2π/3'); assert.equal(fracPi(60), 'π'); assert.equal(fracPi(80), '4π/3'); assert.equal(fracPi(27), '9π/20');
});

test('sources, conventions and publication boundaries', () => {
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_|[A-Z]:\\\\/i);
  assert.match(html, /ORIGINAL SYNTHETIC EXAMPLE/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /\[PPV\] Ch\. 4/);
  assert.match(html, /href="https:\/\/ocw\.mit\.edu\/courses\/6-341-discrete-time-signal-processing-fall-2005\/resources\/lec05\/"/);
  assert.match(html, /href="https:\/\/ccrma\.stanford\.edu\/~jos\/resample\/"/);
  assert.match(html, /<p class="convention-note"><strong>Conventions:<\/strong> some references[^<]*cycles\/sample; this page uses ω in rad\/sample/);
  assert.match(html, /W<sub>M<\/sub> = e<sup>−j2π\/M<\/sup>/);
  assert.match(html, /X\(ω\) means X\(e<sup>jω<\/sup>\)/);
  assert.match(html, /Beyond the core material/);
  assert.match(html, /not an official UMD course website/);
  assert.match(html, /href="\.\/sampling-aliasing\.html"/);
  // Avoid-list material stays off the page: no expanders in the experiment, no cascades or
  // rational-rate examples, and no "which signals survive" lists.
  assert.doesNotMatch(text, /↑\s*\d|↓\s*2\s*[–-]|L\/M|4\/3 rate|3\/5|survives|cascade|noble|polyphase/i);
  assert.doesNotMatch(text, /homework|\bHW\s*\d|recitation|\bexams?\b/i);
  assert.match(read('index.html'), /href="\.\/visualizations\/decimation-aliasing\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/decimation-aliasing\.html"/);
});

test('numbers printed in the worked examples match the engine', () => {
  const A = E.analyze({shape: 'triangle', M: 4, j: 12});
  assert.equal(A.overlap.aliased, false); assert.equal(E.decimatedSpectrum(A.spec, 4, 0), 0.25);
  assert.match(html, /Y<sub>D<\/sub>\(0\) = 1\/4,  band edge 4ω₀ = 4π\/5/);
  const B = E.analyze({shape: 'triangle', M: 4, j: 20});
  assert.ok(Math.abs(E.decimatedSpectrum(B.spec, 4, Math.PI) - 1 / 8) < 1e-15);
  assert.ok(Math.abs(E.X(B.spec, Math.PI / 4) / 4 - 1 / 16) < 1e-15);
  assert.match(html, /overlap for 2π\/3 &lt; \|ω\| ≤ π\./);
  assert.match(html, /= \(1\/4\)\(1\/4 \+ 1\/4\) = 1\/8/);
  assert.match(html, /would be \(1\/4\)X\(π\/4\) = 1\/16/);
  const C = E.analyze({shape: 'triangle', M: 4, j: 20, filter: true});
  assert.ok(Math.abs(E.decimatedSpectrum(C.spec, 4, Math.PI / 2) - 5 / 32) < 1e-15);
  assert.match(html, /Y<sub>D<\/sub>\(π\/2\) = \(1\/4\)\(1 − 3\/8\) = 5\/32/);
  // Misconception: M = 6, ω₀ = π makes every copy positive almost everywhere on [−π, π].
  const D = E.analyze({shape: 'triangle', M: 6, j: 60}), sup = E.termSupports(D.spec, 6);
  for (const s of sup) assert.ok(s.reduce((t, [a, b]) => t + b - a, 0) > 2 * Math.PI - 1e-9);
});

test('exactly one convention note states the frequency convention', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  assert.match(notes[0], /[Tt]his page uses/);
  assert.match(notes[0], /rad\/sample/);
});
