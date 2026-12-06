import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, modelText, problemText, solutionText, grade, fmt, cfmt, wrap, rankState } from '../site/visualizations/correlation-matrix.js';
import { PRESETS, model, practiceProblem } from '../site/visualizations/correlation-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/correlation-matrix.html');
const js = read('visualizations/correlation-matrix.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['mmu-value', 'mp-value', 'mb-value', 'mf0-value', 'mB-value', 'ms2-value', 'mM-value', 'hf0-value', 'hB-value', 'hs2-value', 'hM-value', 'eN-value', 'ans-r0', 'ans-r1', 'ans-lmin', 'ans-lmax']) ids.add(id);
  assert.ok(ids.size > 50, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled, and defaults and options match the engine', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) {
    if (typeof v === 'string') assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
    else assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  }
  const opts = [...html.match(/<select id="model">[\s\S]*?<\/select>/)[0].matchAll(/value="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(opts.sort(), Object.keys(PRESETS).sort());
  for (const k of opts) assert.ok(modelText(model(k)).length > 20, k);
});

test('formatting helpers and the phase wrap', () => {
  assert.equal(fmt(-0.25, 2), '−0.25'); assert.equal(fmt(Infinity), '∞'); assert.equal(cfmt([1, -0.5], 1), '1.0−0.5j'); assert.equal(cfmt([2, 0], 1), '2.0');
  for (const t of [-7, -Math.PI, 0, 3, Math.PI, 10]) { const w = wrap(t); assert.ok(w > -Math.PI - 1e-12 && w <= Math.PI + 1e-12); assert.ok(Math.abs(Math.cos(w) - Math.cos(t)) < 1e-12 && Math.abs(Math.sin(w) - Math.sin(t)) < 1e-12); }
});

test('the rank panel: rank 1 without noise, full rank with it, and the eigenvector phase is −2πf₀m', () => {
  const a = rankState(0.22, 1.5, 0, 10), b = rankState(0.22, 1.5, 0.4, 10);
  assert.equal(a.rank, 1); assert.equal(b.rank, 10);
  for (const S of [a, b]) S.phase.forEach((p, m) => { const want = wrap(-2 * Math.PI * 0.22 * m); assert.ok(Math.abs(Math.cos(p) - Math.cos(want)) < 1e-9 && Math.abs(Math.sin(p) - Math.sin(want)) < 1e-9, `m=${m}`); });
});

test('one convention note states the autocorrelation, AR sign and frequency units', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1); assert.match(notes[0], /[Tt]his page uses/i);
  for (const s of ['r[k] = E', 'A(z) = 1 +', 'rad/sample', 'cycles/sample']) assert.ok(notes[0].includes(s), s);
  const order = ['<strong>Hermitian.</strong>', '<strong>Toeplitz.</strong>', '<strong>Nonnegative definite.</strong>'].map(s => html.indexOf(s));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
  assert.match(html, /R_M = \[ r\[0\] r\[1\] ⋯ r\[M−1\]/); assert.match(html, /lag k = n − n′ occurs N − \|k\| times/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /the course|the instructor|in class|lecture|slides|syllabus|course convention/i);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /r\[k\] = E\[u\[n\]u\*\[n−k\]\]/);
  assert.match(html, /u\[n\] = \[u\[n\], u\[n−1\], …, u\[n−M\+1\]\]ᵀ/);
  assert.match(html, /x\[n\] = −Σ a\[k\]x\[n−k\] \+ v\[n\]/);
  assert.match(html, /Beyond the core material/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open sources:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-432-[^"]+" rel="noopener noreferrer">/);
  assert.match(html, /href="\.\/acf-estimation\.html"/); assert.match(html, /href="\.\/levinson-durbin\.html"/);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|\bHW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 150; s++) {
    const P = practiceProblem(s), sol = solutionText(P);
    assert.ok(problemText(P).includes(`variance ${P.s2}`)); assert.equal(sol.length, 3);
    assert.ok(sol[2].includes(fmt(P.answers.lmin, 4)) && sol[2].includes(fmt(P.answers.lmax, 4)), sol[2]);
    assert.deepEqual(grade(P.answers, [P.answers.r0, P.answers.r1, P.answers.lmin, P.answers.lmax].map(String)), [true, true, true, true]);
    assert.deepEqual(grade(P.answers, ['', 'x', String(P.answers.lmin + 0.1), String(P.answers.lmax * 1.05)]), [false, false, false, false]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/correlation-matrix\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/correlation-matrix\.html"/);
});
