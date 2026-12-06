import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, editorModel, extremes, threeRoutes, ywState, problemText, solutionText, grade, fmt, TOL } from '../site/visualizations/arma-shaping.js';
import { AR_PRESETS, practiceProblem } from '../site/visualizations/arma-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/arma-shaping.html');
const js = read('visualizations/arma-shaping.js');
const defaults = { ...DEFAULTS, p2on: false, z1on: true, z2on: false };

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  for (const k of Object.keys(DEFAULTS)) { ids.add(k); if (k !== 'xseed') ids.add(`${k}-value`); }
  assert.ok(ids.size > 50, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled, and defaults and presets match the controller and engine', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  assert.match(html, /id="p2on" type="checkbox">/); assert.match(html, /id="z1on" type="checkbox" checked>/); assert.match(html, /id="z2on" type="checkbox">/);
  const opts = [...html.match(/<select id="arp">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(AR_PRESETS));
  for (const [, k, label] of opts) assert.equal(label, AR_PRESETS[k].label, k);
});

test('the default model: zeros on the circle at 135° give P = 0 there, and the three routes agree', () => {
  const m = editorModel(defaults), E = extremes(m);
  assert.equal(m.a.length, 3); assert.equal(m.b.length, 3);
  assert.ok(E.dip < 1e-6 && Math.abs(E.dipAt - 0.75 * Math.PI) < 0.01, `${E.dip} at ${E.dipAt}`);
  assert.ok(Math.abs(E.peakAt - 0.3 * Math.PI) < 0.06, `peak at ${E.peakAt}`);
  const R = threeRoutes(m, DEFAULTS.xseed);
  assert.ok(R.tf < 1e-9, R.tf); assert.ok(R.se < TOL, R.se);
  const off = editorModel({ ...defaults, z1on: false });
  assert.deepEqual(off.b, [1]);
});

test('Yule–Walker readouts recover each preset', () => {
  for (const k of Object.keys(AR_PRESETS)) assert.ok(ywState(k).err < 1e-10, k);
});

test('one convention note states the AR sign, the autocorrelation and the frequency unit', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1); assert.match(notes[0], /[Tt]his page uses/i);
  for (const s of ['A(z) = 1 +', 'r[k] = E', 'rad/sample', 'r_yx[k] = E[y[n+k]x*[n]]']) assert.ok(notes[0].includes(s), s);
  assert.match(html, /r_y = r_x \* h\[k\] \* h\*\[−k\]/); assert.match(html, /P_y\(z\) = P_x\(z\)H\(z\)H\*\(1\/z\*\)/);
  assert.match(html, /−R_pᵀa = r/); assert.match(html, /σ² = r\[0\] \+ Σ_k a\[k\]r\*\[k\] = r\[0\] \+ aᵀr\*/);
  assert.match(html, /stated here, not proved/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /the course|the instructor|in class|lecture|slides|syllabus|course convention/i);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /P_x\(ω\) = σ²\|B\(e\^\{jω\}\)\|²\/\|A\(e\^\{jω\}\)\|²/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open source:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-341-[^"]+" rel="noopener noreferrer">/);
  for (const slug of ['z-transform', 'autocorrelation', 'power-spectral-density']) assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`));
  for (const page of ['ar-spectral-estimation', 'levinson-durbin', 'prediction', 'correlation-matrix']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 150; s++) {
    const P = practiceProblem(s), sol = solutionText(P);
    assert.ok(problemText(P).includes(`${P.thetaDeg}°`)); assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(fmt(P.answers.a1, 4)) && sol[0].includes(fmt(P.answers.a2, 4)) && sol[1].includes(fmt(P.answers.b1, 4)));
    assert.deepEqual(grade(P.answers, [P.answers.a1, P.answers.a2, P.answers.b1].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', 'x', String(P.answers.b1 + 0.01)]), [false, false, false]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/arma-shaping\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/arma-shaping\.html"/);
});
