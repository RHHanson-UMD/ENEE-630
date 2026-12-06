import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOBLE_PRESETS, FRAC_PRESETS, DEFAULTS, solutionText } from '../site/visualizations/polyphase-noble.js';
import { parseTaps, practiceProblem, gcd, nobleDecimation, nobleInterpolation, randomInput } from '../site/visualizations/polyphase-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/polyphase-noble.html');
const js = read('visualizations/polyphase-noble.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['op-d-m', 'op-d-a', 'op-p-m', 'op-p-a', 'ms-d-m', 'ms-d-a', 'ms-p-m', 'ms-p-a', 'ans-tap', 'ans-len', 'ans-mults']) ids.add(id);
  assert.ok(ids.size > 40, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled and defaults match the page', () => {
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  assert.match(html, new RegExp(`id="gtaps" type="text" value="${DEFAULTS.gtaps}"`));
  assert.doesNotThrow(() => parseTaps(html.match(/id="htaps" type="text" value="([^"]+)"/)[1]));
  assert.match(html, /<option selected>3<\/option>/);
});

test('presets exist, are coprime where needed, and the identities hold or break as their labels say', () => {
  for (const [, k] of html.matchAll(/data-noble="([^"]+)"/g)) assert.ok(NOBLE_PRESETS[k], k);
  for (const [, k] of html.matchAll(/data-frac="([^"]+)"/g)) assert.ok(FRAC_PRESETS[k], k);
  for (const [L, M] of Object.values(FRAC_PRESETS)) assert.equal(gcd(L, M), 1);
  const g = parseTaps(DEFAULTS.gtaps), x = randomInput(30, DEFAULTS.nseed);
  for (const p of Object.values(NOBLE_PRESETS)) {
    const R = p.nkind === 'dec' ? nobleDecimation(g, x, p.nf, p.broken) : nobleInterpolation(g, x, p.nf, p.broken);
    const d = Math.max(...R.left.map((v, i) => Math.abs(v - (R.right[i] ?? 0))));
    assert.equal(d > 1e-6, p.broken);
  }
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /W<sub>M<\/sub> = e<sup>−j2π\/M<\/sup>/);
  assert.match(html, /X\(ω\) means X\(e<sup>jω<\/sup>\)/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open sources:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/6-341-discrete-time-signal-processing-fall-2005\/" rel="noopener noreferrer">/);
  assert.match(html, /href="\.\/decimation-aliasing\.html"/); assert.match(html, /href="\.\/sampling-aliasing\.html"/);
  assert.match(html, /n₀L − n₁M = 1/);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|homework|HW ?\d|recitation|\bexam\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice solutions render and agree with the answers', () => {
  for (let s = 1; s < 120; s++) {
    const p = practiceProblem(s), sol = solutionText(p);
    assert.equal(sol.length, 3);
    assert.match(sol[0], new RegExp(`= ${String(p.answers.tap).replace('-', '−')}\\.$`));
    assert.match(sol[1], new RegExp(`^It has ${p.answers.length} taps`));
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/polyphase-noble\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/polyphase-noble\.html"/);
});

test('exactly one convention note states the frequency convention', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  assert.match(notes[0], /[Tt]his page uses/);
  assert.match(notes[0], /rad\/sample/);
});
