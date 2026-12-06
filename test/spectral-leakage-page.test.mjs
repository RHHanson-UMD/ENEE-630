import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../site/visualizations/spectral-leakage.html', import.meta.url), 'utf8');

test('one convention note states the frequency convention', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'cycles/sample', 'Some references']) assert.ok(notes[0].includes(s), s);
});

test('the Fejér kernel, its sidelobes and the two parts of resolution are stated', () => {
  for (const s of ['W<sub>B</sub>(f) = (1/N) (sin πfN / sin πf)²', 'rect ∗ rect = triangle', 'f = ±1/N', 'about 13 dB below the peak whatever N is', 'curse of sidelobes', 'Local smearing', 'Global leakage']) assert.ok(html.includes(s), s);
  assert.ok(html.indexOf('id="kernel"') < html.indexOf('Understand each transformation'));
});
