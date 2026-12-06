import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {levinson, makeSequence, toeplitzEigenvalues} from '../site/visualizations/levinson-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/levinson-durbin.html');
const js = read('visualizations/levinson-durbin.js');

test('every element id used by the controller exists exactly once in the page', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 30, `found ${ids.size} ids`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const id of ['order', 'rho1', 'ar2rho', 'ar2f', 'f0', 'noise', 'inspect']) assert.match(html, new RegExp(`id="${id}-value"`), id);
});

test('presets and load buttons exist, controls are labelled, and nothing points at private storage', () => {
  for (const [, key] of html.matchAll(/data-(?:preset|load)="([^"]+)"/g)) assert.ok(js.includes(`  ${key}: {`), key);
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [, src] of html.matchAll(/data-for="([^"]+)"/g)) assert.match(html, new RegExp(`<option value="${src}"`), src);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_|[A-Z]:\\\\/i);
  assert.match(html, /ORIGINAL SYNTHETIC EXAMPLE/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /not an official UMD course website/);
  assert.match(read('index.html'), /href="\.\/visualizations\/levinson-durbin\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/levinson-durbin\.html"/);
});

test('one convention note, the B* recursion and its proof order', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1); assert.match(notes[0], /[Tt]his page uses/i);
  for (const s of ['r[k] = E', 'A(z) = 1 +', 'cycles/sample']) assert.ok(notes[0].includes(s), s);
  assert.match(html, /Γ<sub>m<\/sub>\[0; a<sup>B\*<\/sup><sub>m−1<\/sub>\]/); assert.match(html, /\(1 − \|Γ<sub>m<\/sub>\|²\)P<sub>m−1<\/sub>/);
  const order = ['Order m − 1, forward:', 'Order m − 1, backward:', 'Pad and apply', '<strong>Combine.</strong>', '<strong>Power.</strong>'].map(s => html.indexOf(s));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), String(order));
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' ') + js, /the course|the instructor|in class|lecture|slides|syllabus|course convention|the notes/i);
});

test('worked-example and misconception numbers printed on the page match the engine', () => {
  // Example 1: AR(1), ρ = 0.8.
  const ar = levinson(makeSequence({kind: 'ar1', rho: 0.8}, 3).r, 3);
  assert.ok(Math.abs(ar.orders[0].P - 2.7778) < 5e-5 && Math.abs(ar.orders[1].P - 1) < 1e-12 && Math.abs(ar.orders[2].Gamma) < 1e-12);
  assert.match(html, /r\[0\] ≈ 2\.7778, r\[1\] ≈ 2\.2222, r\[2\] ≈ 1\.7778/);
  const r1 = makeSequence({kind: 'ar1', rho: 0.8}, 2).r;
  assert.deepEqual(r1.map(v => v.toFixed(4)), ['2.7778', '2.2222', '1.7778']);
  assert.match(html, /Δ₁ = r\[2\] \+ a₁\[1\]r\[1\] = 1\.7778 − 0\.8·2\.2222 = 0/);
  // Example 2: [1, 0.9, 0.1].
  const bad = levinson([1, 0.9, 0.1], 2);
  assert.equal(bad.orders[2].Gamma.toFixed(4), '3.7368'); assert.equal(bad.orders[2].P.toFixed(4), '-2.4632');
  assert.match(html, /Γ₂ = 0\.71\/0\.19 ≈ 3\.7368,  P₂ = \(1 − 3\.7368²\)·0\.19 ≈ −2\.4632/);
  assert.equal(toeplitzEigenvalues([1, 0.9, 0.1], 3)[0].toFixed(3), '-0.224'); assert.match(html, /≈ −0\.224/);
  // Example 3: sinusoid at f0 = 0.1.
  const sine = levinson(makeSequence({kind: 'sinusoid', f0: 0.1}, 3).r, 3);
  assert.deepEqual(makeSequence({kind: 'sinusoid', f0: 0.1}, 2).r.map(v => v.toFixed(4)), ['1.0000', '0.8090', '0.3090']);
  assert.match(html, /r\[0\] = 1, r\[1\] ≈ 0\.8090, r\[2\] ≈ 0\.3090/);
  assert.equal(sine.orders[1].Gamma.toFixed(4), '-0.8090'); assert.equal(sine.orders[1].P.toFixed(4), '0.3455');
  assert.match(html, /Γ₁ = −cos\(0\.2π\) ≈ −0\.8090,  P₁ = sin²\(0\.2π\) ≈ 0\.3455/);
  // Misconceptions: the 1/(N−k) record and r = [1, 0, 0.5].
  const unb = levinson(makeSequence({kind: 'record', text: '1, 3, 4, 2, 1, -1', estimator: 'unbiased'}).r, 5);
  assert.equal(Math.abs(unb.orders[2].Gamma).toFixed(3), '1.303'); assert.match(html, /\|Γ₂\| ≈ 1\.303/);
  assert.equal(levinson([1, 0, 0.5], 2).orders[2].Gamma, -0.5); assert.match(html, /r = \[1, 0, 0\.5\], Γ₁ = 0 and then Γ₂ = −0\.5/);
  // The HTML defaults match the controller defaults.
  assert.match(html, /<textarea id="record"[^>]*>1, 3, 4, 2, 1, -1</); assert.match(js, /record: '1, 3, 4, 2, 1, -1'/);
  assert.match(html, /<textarea id="custom"[^>]*>1, 0\.9, 0\.1</);
});
