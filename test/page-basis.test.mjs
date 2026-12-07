// content/page-basis.json lists the pages built from the syllabus topic list and open sources; each such page marks
// its <main> with the same data-basis value. The two must agree both ways, so neither can drift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'site');
const BASES = new Set(['syllabus-open-sources']);
const walk = dir => readdirSync(dir).flatMap(f => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : []; });
const manifest = JSON.parse(readFileSync(path.join(root, 'content/page-basis.json'), 'utf8')).pages;
const marked = new Map();
for (const file of walk(site)) {
  const html = readFileSync(file, 'utf8');
  const mains = [...html.matchAll(/<main\b[^>]*>/g)].map(m => m[0]);
  const tags = mains.filter(t => /\sdata-basis="/.test(t));
  if (tags.length) marked.set(path.relative(site, file).split(path.sep).join('/'), tags.map(t => t.match(/data-basis="([^"]*)"/)[1]));
  assert.ok(!/data-basis=/.test(html.replace(/<main\b[^>]*>/g, '')), `${file}: data-basis belongs only on <main>`);
}

test('manifest entries are well formed, unique and use a known basis', () => {
  const seen = new Set();
  for (const e of manifest) {
    assert.deepEqual(Object.keys(e).sort(), ['basis', 'page'], JSON.stringify(e));
    assert.ok(BASES.has(e.basis), `${e.page}: unknown basis ${e.basis}`);
    assert.ok(!seen.has(e.page), `${e.page} listed twice`); seen.add(e.page);
  }
});

test('every listed page exists and marks its <main> with the listed basis', () => {
  for (const e of manifest) assert.deepEqual(marked.get(e.page), [e.basis], e.page);
});

test('every page that marks its <main> is listed', () => {
  const listed = new Set(manifest.map(e => e.page));
  for (const page of marked.keys()) assert.ok(listed.has(page), `${page} carries data-basis but is not in content/page-basis.json`);
});
