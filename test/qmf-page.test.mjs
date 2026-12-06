import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, FACTOR_KEYS, polyText, solutionText } from '../site/visualizations/qmf-perfect-reconstruction.js';
import { PRESETS, FACTOR_PRESETS, polyphasePR, practiceProblem, parseTaps } from '../site/visualizations/qmf-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/qmf-perfect-reconstruction.html');
const js = read('visualizations/qmf-perfect-reconstruction.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['ck-alias', 'ck-amp', 'ck-phase', 'ck-sub', 'ck-eff', 'e-r0', 'e-r1', 'r-r0', 'r-r1', 'h-0', 'h-1', 'ans-h1', 'ans-t', 'ans-half']) ids.add(id);
  assert.ok(ids.size > 45, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled; presets and defaults match the page', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [, k] of html.matchAll(/<select id="preset">([\s\S]*?)<\/select>/g)) for (const [, v] of k.matchAll(/value="([^"]+)"/g)) assert.ok(v === 'custom' || PRESETS[v], v);
  assert.match(html, new RegExp(`<option value="${DEFAULTS.preset}" selected>`));
  assert.deepEqual(parseTaps(html.match(/id="h1taps" type="text" value="([^"]+)"/)[1]), parseTaps(DEFAULTS.h1taps));
  for (const [, k] of html.matchAll(/data-factors="([^"]+)"/g)) assert.ok(FACTOR_KEYS.includes(k), k);
  for (const k of FACTOR_KEYS) assert.equal(polyphasePR(FACTOR_PRESETS[k].factors).fir, true, k);
});

test('polynomials render with proper signs', () => {
  assert.equal(polyText([0.35, -0.6]), '0.35 − 0.6z⁻¹');
  assert.equal(polyText([0, 2, 0, -1]), '2z⁻¹ − z⁻³');
  assert.equal(polyText([-1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5]), '−1 + 0.5z⁻¹¹');
  assert.equal(polyText([0, 0]), '0');
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /H\(−z\) has taps \(−1\)<sup>n<\/sup>h\[n\]/);
  assert.match(html, /X\(ω\) means X\(e<sup>jω<\/sup>\)/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open sources:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-341-discrete-time-signal-processing-fall-2005\/" rel="noopener noreferrer">/);
  assert.match(html, /sufficient, not necessary/);
  assert.match(html, /href="\.\/polyphase-noble\.html"/); assert.match(html, /href="\.\/decimation-aliasing\.html"/);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice solutions render and agree with the answers', () => {
  for (let s = 1; s < 120; s++) {
    const p = practiceProblem(s), sol = solutionText(p);
    assert.equal(sol.length, 3);
    assert.ok(sol[0].endsWith(`= ${String(p.answers.h1).replace('-', '−')}.`), sol[0]);
    assert.ok(sol[1].endsWith(`is ${String(+p.answers.t.toFixed(4)).replace('-', '−')}.`), sol[1]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/qmf-perfect-reconstruction\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/qmf-perfect-reconstruction\.html"/);
});

test('exactly one convention note states the frequency convention', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  assert.match(notes[0], /[Tt]his page uses/);
  assert.match(notes[0], /rad\/sample/);
});
