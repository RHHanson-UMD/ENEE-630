import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, state, verdict, heat, problemText, solutionText, grade, fmt } from '../site/visualizations/spectrogram.js';
import { WINDOWS, SIGNAL, sweepRate, resolution, practiceProblem } from '../site/visualizations/spectrogram-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/spectrogram.html');
const js = read('visualizations/spectrogram.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['sL-value', 'st-value']) ids.add(id);
  assert.ok(ids.size > 30, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled; defaults and options match the controller and engine', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  for (const [k, v] of Object.entries(SELECTS)) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
  const opts = [...html.match(/<select id="swin">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)].map(m => [m[1], m[2]]);
  assert.deepEqual(opts, Object.entries(WINDOWS));
});

test('the signal and the numbers printed on the page match the engine', () => {
  assert.match(html, /x\[n\] = cos\(2π\(0\.05n \+ 0\.35n²\/\(2N\)\)\) \+ a burst of 1\.5·cos\(2π·0\.15\(n − 1400\)\) for 1400 ≤ n &lt; 1432/);
  assert.equal(SIGNAL.f0, 0.05); assert.ok(Math.abs(SIGNAL.f1 - SIGNAL.f0 - 0.35) < 1e-15); assert.deepEqual([SIGNAL.burst.start, SIGNAL.burst.length, SIGNAL.burst.amp, SIGNAL.burst.f], [1400, 32, 1.5, 0.15]);
  assert.match(html, /standard deviation 0\.05 before n = 1024 and 0\.3 after/);
  // "about 0.886 for the rectangle and 0.524 for Hann"; "with Hann that equals Δf near L ≈ 92"
  assert.equal(fmt(resolution('rectangular', 64).product, 3), '0.886'); assert.equal(fmt(resolution('hann', 64).product, 3), '0.524');
  const k = resolution('hann', 128).df * 128; assert.ok(Math.abs(Math.sqrt(k / sweepRate) - 92) < 1, Math.sqrt(k / sweepRate));
  // the default state: Parseval with the overlap sum, and a good ridge
  const S = state(DEFAULTS.sL, +SELECTS.shop, SELECTS.swin, DEFAULTS.sseed);
  assert.ok(Math.abs(S.total - S.weighted) < 1e-9 * S.total); assert.ok(S.R.mean < 0.004); assert.equal(verdict(S.res).startsWith('balanced'), true);
  assert.equal(verdict(resolution('hann', 512)).startsWith('longer than ideal'), true); assert.equal(verdict(resolution('hann', 16)).startsWith('short'), true);
  assert.match(heat(0), /^rgb\(/);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /frequency f in cycles\/sample/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'cycles/sample']) assert.ok(notes[0].includes(s), s);
  assert.match(html, /X_m\(f\) = Σ_\{i=0\}\^\{L−1\} w\[i\]x\[s_m \+ i\]e\^\{−j2πfi\}/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /<strong>Open source:<\/strong> <a href="https:\/\/ccrma\.stanford\.edu\/~jos\/sasp\/" rel="noopener noreferrer">/);
  assert.match(html, /Spectrograms are usually applied to measured signals whose spectrum changes over time\./);
  for (const page of ['periodogram', 'spectral-leakage', 'welch-multitaper']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|discussion|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 150; s++) {
    const P = practiceProblem(s), sol = solutionText(P);
    assert.ok(problemText(P).includes(`L = ${P.L}`)); assert.equal(sol.length, 3);
    assert.ok(sol[0].endsWith(`= ${P.answers.frames}.`) && sol[1].includes(fmt(P.answers.ms, 4)) && sol[2].includes(fmt(P.answers.sweep, 5)));
    assert.deepEqual(grade(P.answers, [P.answers.frames, P.answers.ms, P.answers.sweep].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', String(P.answers.ms * 2), '0']), [false, false, false]);
  }
});

test('the lesson is listed on the course index and in the learning guide', () => {
  for (const page of ['index.html', 'learning-guide.html']) assert.match(read(page), /<a class="topic-lesson" href="\.\/visualizations\/spectrogram\.html">/);
});
