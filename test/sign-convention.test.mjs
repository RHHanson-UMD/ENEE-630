// Lessons that write an AR model, an autocorrelation or a Fourier/z-transform formula state the
// conventions they use, once, in a convention note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const dir = fileURLToPath(new URL('../site/visualizations/', import.meta.url));
const lessons = readdirSync(dir).filter(f => f.endsWith('.html'));
const text = html => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const notesOf = html => html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
const FAMILIES = [
  { name: 'AR sign', shows: /\bAR\(\d|\bAR\(p\)|\bARMA\b|A\(z\) = 1/, note: /A\(z\) = 1 \+/ },
  { name: 'autocorrelation', shows: /\br[_\w]*\[k\] = E/, note: /r\[k\] = E/ },
  { name: 'frequency', shows: /e\^?[({]?−j|\bDTFT\b|\bDFT\b|X\(z\) = Σ/, note: /rad\/sample|cycles\/sample/ },
];

test('lessons that write AR, autocorrelation or Fourier formulas carry one convention note', () => {
  let checked = 0;
  for (const f of lessons) {
    const html = readFileSync(join(dir, f), 'utf8'), body = text(html);
    const families = FAMILIES.filter(F => F.shows.test(body));
    if (!families.length) continue;
    checked++;
    const notes = notesOf(html);
    assert.equal(notes.length, 1, `${f}: one convention note`);
    const note = text(notes[0]);
    assert.match(note, /this page uses/i, f);
    for (const F of families) assert.match(note, F.note, `${f}: the note states the ${F.name} convention`);
  }
  assert.ok(checked >= 15, `${checked} lessons checked`);
});

test('no lesson carries more than one convention note', () => {
  for (const f of lessons) assert.ok(notesOf(readFileSync(join(dir, f), 'utf8')).length <= 1, f);
});
