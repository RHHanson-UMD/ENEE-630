import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, bankState, dftState, problemText, solutionText, grade, fmt } from '../site/visualizations/m-channel-filter-bank.js';
import { PRESETS, practiceProblem } from '../site/visualizations/mchannel-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/m-channel-filter-bank.html');
const js = read('visualizations/m-channel-filter-bank.js');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 30, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
});

test('defaults, selects and preset options match the controller and engine', () => {
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="range"[^>]*value="${v}"`), k);
  for (const [k, v] of Object.entries(SELECTS)) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
  const opts = [...html.match(/<select id="bpreset">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(PRESETS));
  for (const [, k, label] of opts) assert.equal(label, PRESETS[k].label, k);
  for (const P of Object.values(PRESETS)) assert.ok(P.M >= 3 && P.M <= 8);
});

test('page states: PR presets reconstruct with delay Mm₀ + M − 1; the others do not; the DFT routes agree', () => {
  for (const key of ['pu3', 'pu4']) { const S = bankState(key, DEFAULTS.btheta); assert.ok(S.A.energy < 1e-10 && S.R.err < 1e-10 && S.pr.err < 1e-10); assert.equal(S.R.d, S.bank.M * S.pr.m + S.bank.M - 1); }
  for (const key of ['pu6q', 'dft5']) assert.ok(bankState(key, DEFAULTS.btheta).A.energy > 1e-6);
  assert.ok(dftState(DEFAULTS.dM, DEFAULTS.dN).diff < 1e-10);
});

test('one convention note states the frequency unit and the page choices', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1); assert.match(notes[0], /[Tt]his page uses/i); assert.match(notes[0], /rad\/sample/); assert.match(notes[0], /W = e\^\{−j2π\/M\}/);
  assert.match(html, /maximally decimated<\/strong> when the decimation factor equals the number of channels M/);
  assert.match(html, /X̂\(z\) = Σ_\{ℓ=0\}\^\{M−1\} A_ℓ\(z\) X\(W\^ℓ z\)/); assert.match(html, /<strong>P<\/strong>\(z\) = <strong>R<\/strong>\(z\)<strong>E<\/strong>\(z\), in that order/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /the course|the instructor|in class|lecture|slides|syllabus|course convention/i);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /W = e\^\{−j2π\/M\}/); assert.match(html, /its pole is at z = −a/); assert.match(html, /per block of M input samples, which gives one output sample per channel/); assert.match(html, /R\(z\)E\(z\) = c z\^\{−m₀\} I/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /href="https:\/\/waveletsandsubbandcoding\.org\/" rel="noopener noreferrer">/);
  for (const slug of ['roots-of-unity', 'z-transform']) assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`));
  for (const page of ['qmf-perfect-reconstruction', 'polyphase-noble']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), sol = solutionText(P), t = problemText(P);
    assert.ok(!/-\d/.test(t + sol.join('')), t); assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(`= ${P.answers.kept}.`) && sol[1].includes(`Total ${P.answers.polyphase}.`) && sol[2].includes(`${fmt(P.answers.centre, 4)}π`));
    assert.deepEqual(grade(P.answers, [P.answers.kept, P.answers.polyphase, P.answers.centre].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', '1.5', String(P.answers.centre + 0.01)]), [false, false, false]);
  }
});

test('the index and learning guide list the lesson in the multirate topic', () => {
  for (const page of ['index.html', 'learning-guide.html']) {
    const s = read(page), block = s.match(/id="(?:guide-)?multirate"[\s\S]*?<\/details>/)[0];
    assert.match(block, /href="\.\/visualizations\/m-channel-filter-bank\.html"/, page);
    assert.match(block, /· 7 interactives/, page);
  }
});
