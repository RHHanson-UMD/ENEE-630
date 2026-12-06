import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, basisState, errorTable, estimateState, problemText, solutionText, grade, fmt } from '../site/visualizations/innovations.js';
import { PRESETS, MAX_N, MIN_N, practiceProblem } from '../site/visualizations/innovations-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/innovations.html');
const js = read('visualizations/innovations.js');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 25, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
});

test('defaults, ranges and options match the controller and engine', () => {
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="range" min="${MIN_N}" max="${MAX_N}" step="1" value="${v}"`), k);
  assert.match(html, new RegExp(`id="in" type="range" min="0" max="${DEFAULTS.iN - 1}" step="1" value="${DEFAULTS.iN - 1}"`));
  for (const [k, v] of Object.entries(SELECTS)) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
  const opts = [...html.match(/<select id="ipreset">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(PRESETS)); for (const [, k, label] of opts) assert.equal(label, PRESETS[k].label, k);
});

test('page states: the factorization, the error table and the estimate agree with the engine', () => {
  for (const key of Object.keys(PRESETS)) {
    const S = basisState(key, 6, 630); assert.ok(S.ldlErr < 1e-10 && S.offA < 0.1 && S.offU > 0.15, key);
    const rows = errorTable(S.r, S.L, S.D); assert.equal(rows.length, 6); assert.ok(rows.every(q => q.diff < 1e-10), key);
    for (const s of [1, 2, 3]) { const { E, u, d } = estimateState(key, 6, s, 630); assert.equal(E.T, 5 + s); assert.equal(d, u[5 + s]); assert.ok(E.steps.every(q => Math.abs(q.est - q.direct) < 1e-10)); }
  }
  assert.throws(() => basisState('arma', 6, -1), RangeError);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /real-valued, zero-mean processes, so Lᴴ = Lᵀ/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'A(z) = 1 +', 'r[k] = E']) assert.ok(notes[0].includes(s), s);
  const order = ['id="fpe"', 'id="props"', 'id="basis"', 'id="errors"', 'id="estimate"'].map(s => html.indexOf(s));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), 'forward prediction error properties come before the innovations');
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /<a href="https:\/\/ocw\.mit\.edu\/courses\/6-011-[^"]+" rel="noopener noreferrer">MIT OCW 6\.011/);
  for (const page of ['correlation-matrix', 'levinson-durbin', 'wiener-error-surface', 'kalman-predictor']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`), page);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), sol = solutionText(P), t = problemText(P);
    assert.ok(!/-\d/.test(t + sol.join('')), t); assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(fmt(P.answers.l10, 4)) && sol[1].includes(fmt(P.answers.D1, 4)) && sol[2].includes(fmt(P.answers.alpha1, 4)));
    assert.deepEqual(grade(P.answers, [P.answers.l10, P.answers.D1, P.answers.alpha1].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', 'x', String(P.answers.alpha1 + 0.01)]), [false, false, false]);
  }
});

test('the index and learning guide list the lesson in the prediction chapter', () => {
  for (const page of ['index.html', 'learning-guide.html']) {
    const s = read(page), i = s.indexOf('./visualizations/innovations.html');
    assert.ok(i > s.indexOf('./visualizations/wiener-error-surface.html') && i < s.indexOf('./visualizations/kalman-predictor.html'), page);
  }
});
