import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, welchState, mtState, problemText, solutionText, grade, fmt } from '../site/visualizations/welch-multitaper.js';
import { PROCESSES, TAPERS, COMPARE, practiceProblem } from '../site/visualizations/welch-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/welch-multitaper.html');
const js = read('visualizations/welch-multitaper.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['wL-value', 'wov-value', 'mK-value', 'w-status', 'm-status', 'c-status']) ids.add(id);
  assert.ok(ids.size > 35, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled; defaults and options match the controller and engine', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  for (const [k, v] of Object.entries(SELECTS)) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
  const opts = (sel) => [...html.match(new RegExp(`<select id="${sel}">[\\s\\S]*?</select>`))[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts('proc').map(o => [o[1], o[2]]), Object.entries(PROCESSES).map(([k, P]) => [k, P.label]));
  assert.deepEqual(opts('wtaper').map(o => [o[1], o[2]]), Object.entries(TAPERS));
  assert.deepEqual(opts('cshow').map(o => [o[1], o[2]]), Object.entries(COMPARE).map(([k, c]) => [k, c.label]));
});

test('the misconception numbers printed on the page match the engine', () => {
  assert.equal(welchState('peaky', 6, 0, 'hann').segments, 8); assert.equal(welchState('peaky', 6, 0.75, 'hann').segments, 29);
  assert.match(html, /raises the segment count from 8 to 29/);
  // shorter segments cost resolution and smear the sharp peak
  const long = welchState('peaky', 9, 0.5, 'hann'), short = welchState('peaky', 4, 0.5, 'hann');
  assert.ok(short.res > 10 * long.res && short.peakDb < long.peakDb - 3, `${long.peakDb} ${short.peakDb}`);
  // the last concentration at K = 2NW is visibly below the others
  const M = mtState('peaky', 2, 4); assert.ok(M.lambdas[3] < 0.95 && M.lambdas[2] > M.lambdas[3]);
  assert.ok(Math.abs(mtState('peaky', 4, 7).bw - 8 / 512) < 1e-15);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /Frequency f is in cycles\/sample/);
  assert.match(html, /X\(f\) = Σₙ x\[n\]e\^\{−j2πfn\}/);
  assert.match(html, /x\[n\] = −Σₖ aₖx\[n−k\] \+ w\[n\], so A\(z\) = 1 \+ Σₖ aₖz\^\{−k\}/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'A(z) = 1 +', 'cycles/sample']) assert.ok(notes[0].includes(s), s);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /<strong>Open source:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-341-[^"]+" rel="noopener noreferrer">/);
  assert.match(html, /href="https:\/\/ccrma\.stanford\.edu\/~jos\/sasp\/" rel="noopener noreferrer"/);
  for (const page of ['periodogram', 'taper-bias-variance', 'ar-spectral-estimation']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|discussion|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 150; s++) {
    const P = practiceProblem(s), sol = solutionText(P);
    assert.ok(problemText(P).includes(`L = ${P.L}`)); assert.equal(sol.length, 3);
    assert.ok(sol[0].endsWith(`= ${P.answers.segments}.`) && sol[1].includes(String(P.answers.tapers)) && sol[2].includes(fmt(P.answers.bandwidth, 6)));
    assert.deepEqual(grade(P.answers, [P.answers.segments, P.answers.tapers, P.answers.bandwidth].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', String(P.answers.tapers + 1), `${2 * P.NW}/${P.n}`]), [false, false, true]);
  }
});

test('the lesson is listed on the course index and in the learning guide', () => {
  for (const page of ['index.html', 'learning-guide.html']) assert.match(read(page), /<a class="topic-lesson" href="\.\/visualizations\/welch-multitaper\.html">/);
});
