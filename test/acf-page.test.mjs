import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {acfEstimate, symmetricEigenvalues, toeplitz} from '../site/visualizations/acf-engine.js';

const html = readFileSync(new URL('../site/visualizations/acf-estimation.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../site/visualizations/acf-estimation.js', import.meta.url), 'utf8');

test('every element id the controller reads exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const f of js.match(/const FIELDS = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)) ids.add(f[1]);
  assert.ok(ids.size > 30, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, id);
});

test('presets referenced in the page exist in the controller', () => {
  for (const [, key] of html.matchAll(/data-preset="([^"]+)"/g)) assert.match(js, new RegExp(String.raw`\b${key}: \{`), key);
});

test('inputs are labelled and the page stays within publication boundaries', () => {
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label for="${id}"`), id);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
  assert.match(html, /original supplemental material/i);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'r[k] = E', 'cycles/sample', 'A(z) = 1 +']) assert.ok(notes[0].includes(s), s);
  assert.match(html, /“biased”/); assert.match(html, /“unbiased”/);
  assert.match(html, /lags \|k\| ≥ N cannot be estimated/); assert.match(html, /ergodic/);
  assert.match(html, /href="\.\.\/index\.html#spectral"/);
});

test('worked-example values printed on the page match the engine', () => {
  assert.match(html, /r̂ = \[14\/3, 8\/3, 1\]/); assert.match(html, /\[14\/3, 8\/2, 3\/1\]/);
  assert.deepEqual(acfEstimate([1, 2, 3], 'unbiased'), [14 / 3, 4, 3]);
  assert.match(html, /λ = −1\/3/);
  const ev = symmetricEigenvalues(toeplitz(acfEstimate([1, 0, 1], 'unbiased'), 3));
  assert.ok(Math.abs(ev[0] + 1 / 3) < 1e-12);
  assert.match(html, /eigenvalues 1\/3, 2\/3, 1/);
});
