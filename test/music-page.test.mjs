import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, modelState, finiteState, problemText, solutionText, grade, fmt } from '../site/visualizations/pisarenko-music.js';
import { PRESETS, practiceProblem } from '../site/visualizations/music-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/pisarenko-music.html');
const js = read('visualizations/pisarenko-music.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  for (const k of Object.keys(DEFAULTS)) { ids.add(k); if (k !== 'fseed') ids.add(`${k}-value`); }
  assert.ok(ids.size > 45, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled, and defaults and presets match the controller and engine', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  const opts = [...html.match(/<select id="mpreset">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(PRESETS));
  for (const [, k, label] of opts) assert.equal(label, PRESETS[k].label, k);
  assert.match(html, /<option value="two" selected>/);
});

test('model state: M is raised to p + 1 when needed, and the trace matches', () => {
  const S = modelState('three', 3); assert.equal(S.M, 4); assert.equal(S.raised, true);
  for (const key of Object.keys(PRESETS)) { const T = modelState(key, 8); assert.ok(Math.abs(T.E.values.reduce((s, v) => s + v, 0) - T.tr) < 1e-9, key); }
});

test('the default finite-data view: MUSIC resolves the pair below 1/N, the periodogram does not', () => {
  const S = finiteState(DEFAULTS.fN, DEFAULTS.fsnr, DEFAULTS.fsep, DEFAULTS.fM, DEFAULTS.fseed, DEFAULTS.op);
  assert.ok(DEFAULTS.fsep < 1 / DEFAULTS.fN); assert.equal(S.musicOk, true); assert.equal(S.pgOk, false);
});

test('the finite-data size is capped at N/2 so R̂ has full rank', async () => {
  const { effectiveM } = await import('../site/visualizations/pisarenko-music.js');
  assert.equal(effectiveM(12, 16), 8); assert.equal(effectiveM(12, 32), 12); assert.equal(effectiveM(5, 512), 5);
  const S = finiteState(16, -5, 0.005, effectiveM(12, 16), 7, 2); assert.ok(Math.min(...S.Mu.values) > 1e-6);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /R_x = E\[x_n x_nᴴ\] = S D Sᴴ \+ σ_w²I/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'cycles/sample', 'r[k] = E', 'entry (k, l) of R_x = E[x_n x_nᴴ] is r_x[l−k]', 'angle −2πfᵢ']) assert.ok(notes[0].includes(s), s);
  assert.match(html, /MUSIC \(MUltiple SIgnal Classification\)/);
  assert.match(html, /e\(f\) = \[1, e\^\{−j2πf\}, …, e\^\{−j2πf\(M−1\)\}\]ᵀ/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open source:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-341-[^"]+" rel="noopener noreferrer">/);
  assert.match(html, /Multiple emitter location and signal parameter estimation/);
  for (const slug of ['eigenvalues-eigenvectors', 'autocorrelation']) assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`));
  for (const page of ['correlation-matrix', 'periodogram', 'spectral-leakage']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 150; s++) {
    const P = practiceProblem(s), sol = solutionText(P);
    assert.ok(problemText(P).includes(`M = ${P.M}`)); assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(fmt(P.answers.lmax, 4)) && sol[1].includes(fmt(P.answers.lmin, 4)) && sol[2].includes(fmt(P.answers.angle, 1)));
    assert.deepEqual(grade(P.answers, [P.answers.lmax, P.answers.lmin, P.answers.angle].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', 'x', String(P.answers.angle + 1)]), [false, false, false]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/pisarenko-music\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/pisarenko-music\.html"/);
});
