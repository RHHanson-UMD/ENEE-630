import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, lengthState, ifirAll, multistageState, problemText, solutionText, grade } from '../site/visualizations/ifir-multistage.js';
import { IFIR_SPECS, M_CHOICES, maxStretch, practiceProblem } from '../site/visualizations/ifir-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/ifir-multistage.html');
const js = read('visualizations/ifir-multistage.js');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 30, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
});

test('defaults, selects and options match the controller and engine', () => {
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="range"[^>]*value="${v}"`), k);
  for (const [k, v] of Object.entries(SELECTS)) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
  const opts = [...html.match(/<select id="ispec">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(IFIR_SPECS));
  for (const [, k, label] of opts) assert.equal(label, IFIR_SPECS[k].label, k);
  const ms = [...html.match(/<select id="mM">[\s\S]*?<\/select>/)[0].matchAll(/<option value="(\d+)"/g)].map(m => +m[1]);
  assert.deepEqual(ms, M_CHOICES);
  assert.ok(DEFAULTS.iM <= maxStretch(IFIR_SPECS[SELECTS.ispec]));
});

test('page states agree with the engine: designs meet specs, IFIR saves, multistage beats single stage', () => {
  const L = lengthState(DEFAULTS.ldw, DEFAULTS.lA, +SELECTS.ldp); assert.ok(L.D.dp <= +SELECTS.ldp && L.D.ds <= 10 ** (-DEFAULTS.lA / 20)); assert.ok(L.D.N >= L.kaiser);
  const rows = ifirAll('wider'); assert.equal(rows.length, maxStretch(IFIR_SPECS.wider)); assert.ok(rows[3].total < rows[0].total);
  const O = multistageState(+SELECTS.mM, DEFAULTS.mrho, DEFAULTS.mA, +SELECTS.mdp); assert.ok(O.best.rate < O.single.rate && O.best.factors.length > 1);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /A = −20 log₁₀ δ/); assert.match(html, /N − 1 ≈ \(A − 7\.95\)\/\(2\.285 Δω\)/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /href="https:\/\/ocw\.mit\.edu\/courses\/6-341-[^"]+" rel="noopener noreferrer">/);
  assert.match(html, /href="https:\/\/waveletsandsubbandcoding\.org\/" rel="noopener noreferrer">/);
  assert.match(html, /href="https:\/\/rhhanson-umd\.github\.io\/math\/fourier-transform\/"/);
  for (const page of ['polyphase-noble', 'decimation-aliasing']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), sol = solutionText(P), t = problemText(P);
    assert.ok(!/-\d/.test(t + sol.join('')), t); assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(`= ${P.answers.direct}.`) && sol[1].includes(`N_G = ${P.answers.G}.`) && sol[2].includes(`N_I = ${P.answers.I}.`));
    assert.deepEqual(grade(P.answers, [P.answers.direct, P.answers.G, P.answers.I].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', '1.5', String(P.answers.I + 1)]), [false, false, false]);
  }
});

test('the index and learning guide list the lesson in the multirate topic', () => {
  for (const page of ['index.html', 'learning-guide.html']) {
    const s = read(page), block = s.match(/id="(?:guide-)?multirate"[\s\S]*?<\/details>/)[0];
    assert.match(block, /href="\.\/visualizations\/ifir-multistage\.html"/, page);
    assert.match(block, /· 7 interactives/, page);
  }
});

test('exactly one convention note states the frequency convention', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  assert.match(notes[0], /[Tt]his page uses/);
  assert.match(notes[0], /rad\/sample/);
});
