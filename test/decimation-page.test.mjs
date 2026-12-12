import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as E from '../site/visualizations/decimation-engine.js';
import {DEFAULTS, PRESETS, fracPi} from '../site/visualizations/decimation-aliasing.js';
import { downsample, upsample } from '../site/visualizations/polyphase-engine.js';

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
  assert.match(read('study-guide.html'), /href="\.\/visualizations\/decimation-aliasing\.html"/);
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

// Shift behaviour of the rate changers, checked from the definitions on two-sided finite-support sequences.
// A sequence is a function of the integer index n, zero outside [lo, hi].
const seq = (vals, lo) => n => (n >= lo && n < lo + vals.length ? vals[n - lo] : 0);
const down = (x, M) => n => x(M * n);
const up = (x, L) => n => (((n % L) + L) % L === 0 ? x(n / L) : 0);
const delay = (x, k) => n => x(n - k);
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; }; };
const same = (a, b, lo = -80, hi = 80) => { for (let n = lo; n <= hi; n++) if (a(n) !== b(n)) return false; return true; };

test('↓M and ↑L are linear on seeded random inputs', () => {
  const r = rng(620);
  for (const F of [2, 3, 4, 5]) {
    const x1 = seq(Array.from({ length: 30 }, r), -11), x2 = seq(Array.from({ length: 30 }, r), -7), a = 1.5, b = -0.75;
    const mix = n => a * x1(n) + b * x2(n);
    for (const op of [x => down(x, F), x => up(x, F)]) {
      const lhs = op(mix), y1 = op(x1), y2 = op(x2);
      for (let n = -80; n <= 80; n++) assert.ok(Math.abs(lhs(n) - (a * y1(n) + b * y2(n))) < 1e-12);
    }
  }
});

test('index maps: an input delay of M is an output delay of 1 for ↓M; an input delay of 1 is an output delay of L for ↑L', () => {
  const r = rng(77);
  for (const F of [2, 3, 4, 5, 6]) for (let trial = 0; trial < 5; trial++) {
    const x = seq(Array.from({ length: 25 }, r), -9 + trial);
    for (const k of [1, 2, 3]) {
      assert.ok(same(down(delay(x, k * F), F), delay(down(x, F), k)), `↓${F}, delay ${k * F}`);
      assert.ok(same(up(delay(x, k), F), delay(up(x, F), k * F)), `↑${F}, delay ${k}`);
    }
    // A delay of 1 into ↓M is not any delay of the output for a generic input.
    const y = down(x, F), y1 = down(delay(x, 1), F);
    for (let d = -40; d <= 40; d++) assert.ok(!same(y1, delay(y, d)), `↓${F}: delay 1 matched output delay ${d}`);
  }
  // The site's array operators agree with the definitions on causal sequences.
  const xs = Array.from({ length: 24 }, r);
  assert.deepEqual(downsample([0, 0, 0, ...xs], 3), [0, ...downsample(xs, 3)]);
  assert.deepEqual(upsample([0, ...xs], 3), [0, 0, 0, ...upsample(xs, 3)]);
});

test('the impulse example on the page: M = 4 and L = 3', () => {
  const imp = k => n => (n === k ? 1 : 0);
  assert.ok(same(down(imp(8), 4), imp(2)));
  assert.ok(same(down(imp(12), 4), imp(3)));
  assert.ok(same(down(imp(9), 4), () => 0));
  for (let d = -40; d <= 40; d++) assert.ok(!same(() => 0, delay(imp(2), d)));
  assert.ok(same(up(imp(2), 3), imp(6)));
  assert.ok(same(up(imp(3), 3), imp(9)));
  const sec = html.match(/<section class="lab-panel" aria-labelledby="blocks-title">[\s\S]*?<\/section>/)[0].replace(/<[^>]+>/g, '');
  for (const s of ['Both rate changers are linear', 'x[Mn − M] = x[M(n − 1)] = yD[n − 1]', 'periodically time-varying',
    'x[n] = δ[n − 8] gives yD[n] = δ[n − 2]', 'x[n] = δ[n − 12]: yD[n] = δ[n − 3]', 'x[n] = δ[n − 9]: no index 4n equals 9, so yD[n] = 0 for every n',
    'x[n] = δ[n − 2] gives yE[n] = δ[n − 6]', 'x[n] = δ[n − 3] gives yE[n] = δ[n − 9]', 'this is yE[n − L]'])
    assert.ok(sec.includes(s), s);
});

test('the band edge: the presets vanish there, and a spectral line at π/M is lost', () => {
  // Every preset spectrum is zero at ±ω₀, so the copies that touch at ω = π at equality add nothing there.
  for (const shape of Object.keys(E.SHAPES)) for (const j of [E.J_MIN, 12, 20, 30, E.J_MAX]) {
    const w0 = E.omegaFromGrid(j), segs = E.makeSpectrum(shape, w0).segments;
    const lo = segs.find(s => Math.abs(s.a + w0) < 1e-15), hi = segs.find(s => Math.abs(s.b - w0) < 1e-15);
    assert.equal(lo.va, 0, `${shape} j=${j}`); assert.equal(hi.vb, 0, `${shape} j=${j}`);
  }
  // M = 2, x[n] = sin(πn/2): y[n] = x[2n] = sin(πn) = 0 for every n.
  const x = n => Math.sin(Math.PI * n / 2);
  assert.ok(Math.max(...Array.from({length: 41}, (_, i) => Math.abs(x(i - 20)))) === 1);
  for (let n = -50; n <= 50; n++) assert.ok(Math.abs(x(2 * n)) < 1e-12, `n=${n}`);
  // In frequency: the lines (1/2j)e^{jπn/2} and −(1/2j)e^{−jπn/2} both move to ω = ±π ≡ π after ↓2 and cancel.
  const lines = [{w: Math.PI / 2, c: [0, -0.5]}, {w: -Math.PI / 2, c: [0, 0.5]}], M = 2;
  const wrap = w => { const t = ((w + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return Math.abs(t + Math.PI) < 1e-12 ? Math.PI : t; };
  const out = new Map();
  for (const {w, c} of lines) { const k = wrap(M * w).toFixed(9), v = out.get(k) ?? [0, 0]; out.set(k, [v[0] + c[0], v[1] + c[1]]); }
  assert.deepEqual([...out.keys()], [Math.PI.toFixed(9)]);
  assert.ok(Math.hypot(...out.get(Math.PI.toFixed(9))) < 1e-15);
  // The page and the reference state the qualifier and the example.
  assert.match(text, /exactly when ω₀ &gt; π\/M, for spectra that vanish on the band edge/);
  assert.match(text, /X\(ω\) = 0 for \|ω\| ≥ π\/M/);
  assert.match(text, /With M = 2, x\[n\] = sin\(πn\/2\) has its lines at ω = ±π\/2 = ±π\/M\. Then yD\[n\] = x\[2n\] = sin\(πn\) = 0 for every n/);
  assert.match(text, /A spectral line exactly at π\/M is different: ↓2 turns sin\(πn\/2\) into sin\(πn\) = 0\./);
  assert.match(read('reference.html'), /nothing overlaps when X vanishes on the band edge; a spectral line at π\/M is lost/);
});
