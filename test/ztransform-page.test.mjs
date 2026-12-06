import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, view, formula, factorText, problemText, solutionText, grade, fmt } from '../site/visualizations/z-transform-roc.js';
import { PRESETS, practiceProblem, rings, system, describe } from '../site/visualizations/ztransform-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/z-transform-roc.html');
const js = read('visualizations/z-transform-roc.js');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 30, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="range"[^>]*value="${v}"`), k);
  const opts = [...html.match(/<select id="zpreset">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"( selected)?>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(PRESETS));
  for (const [, k, sel, label] of opts) { assert.equal(label, PRESETS[k].label, k); assert.equal(Boolean(sel), k === SELECTS.zpreset, k); }
});

test('the default preset: three rings give right-, two- and left-sided sequences; only the middle one is stable', () => {
  const d = PRESETS.straddle, S = system(d), R = rings(S);
  assert.equal(R.length, 3);
  assert.deepEqual(R.map(r => describe(S, r).kind), ['left-sided', 'two-sided', 'right-sided']);
  assert.deepEqual(R.map(r => describe(S, r).stable), [false, true, false]);
  assert.deepEqual(R.map(r => describe(S, r).causal), [false, false, true]);
  for (const r of R) assert.ok(view(d.poles, d.zeros, r.index).check < 1e-9);
  assert.equal(formula(d.poles, d.zeros), '(1 + 0.35z⁻¹) / (1 − 0.55z⁻¹)(1 + 1.30z⁻¹)');
  assert.equal(factorText({ r: 0.85, t: 60 }), '(1 − 0.850z⁻¹ + 0.722z⁻²)');
  assert.equal(factorText({ r: 0.3, t: 90 }), '(1 + 0.090z⁻²)'); assert.equal(formula([], [{ r: 0.5, t: 0 }]), '(1 − 0.50z⁻¹)');
});

test('the page text agrees with the presets: the bandpass pair, the outside pole and the FIR preset', () => {
  const b = system(PRESETS.bandpass); assert.equal(rings(b).length, 2); assert.equal(describe(b, rings(b)[1]).stable, true);
  const o = system(PRESETS.outside); assert.ok(rings(o).every(r => !(describe(o, r).causal && describe(o, r).stable)));
  const f = system(PRESETS.fir); assert.equal(f.originPoles, 3); assert.equal(describe(f, rings(f)[0]).stable, true);
  assert.match(html, /x = \(1, 2, −1, 0\.5\) at n = 0, 1, 2, 3/);
  assert.match(html, /The default preset has three rings/);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /H\(z\) = Σₙ h\[n\]z⁻ⁿ/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /<li>[^<]*BIBO stability/);
  assert.match(html, /Open source:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-341-[^"]+" rel="noopener noreferrer">/);
  for (const slug of ['z-transform', 'fourier-transform']) assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`));
  for (const page of ['sampling-aliasing', 'arma-shaping']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 150; s++) {
    const P = practiceProblem(s), sol = solutionText(P), t = problemText(P);
    assert.ok(!/-\d/.test(t + sol.join('')), t);
    assert.equal(sol.length, 3);
    assert.ok(sol[2].includes(fmt(P.answers.h0, 4)) && sol[2].includes(fmt(P.answers.h2, 4)) && sol[2].includes(fmt(P.answers.hm1, 4)));
    assert.deepEqual(grade(P.answers, [P.answers.h0, P.answers.h2, P.answers.hm1].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', 'x', String(P.answers.hm1 + 0.01)]), [false, false, false]);
  }
});

test('the index and learning guide list the lesson in the multirate topic', () => {
  for (const page of ['index.html', 'learning-guide.html']) {
    const s = read(page), block = s.match(/id="(?:guide-)?multirate"[\s\S]*?<\/details>/)[0];
    assert.match(block, /href="\.\/visualizations\/z-transform-roc\.html"/, page);
    assert.match(block, /4 subtopics · 7 interactives/, page);
  }
});

test('exactly one convention note states the frequency convention', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  assert.match(notes[0], /[Tt]his page uses/);
  assert.match(notes[0], /rad\/sample/);
});
