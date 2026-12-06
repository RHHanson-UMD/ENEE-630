// Deliberately broken mini-sites for test/static-site.test.mjs. They are written to a temporary directory at test
// time and never touch site/.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const page = body => `<!doctype html><html lang="en"><head><title>Fixture</title></head><body>${body}</body></html>`;
export const FIXTURES = {
  'index.html': page('<a href="./..notes.html">dot-dot name, inside</a><a href="../site-sibling/x.html">sibling folder</a><a href="/x.html">root-relative</a><a href="./good.html#intro">ok</a><a href="./missing.html">broken</a><a href="./good.html#nowhere">bad anchor</a><a href="#top">self</a><a href="https://example.org/">external</a><a href="./visualizations/">folder index</a>'),
  '..notes.html': page('<p>A file whose name starts with two dots is still inside the site.</p>'),
  'good.html': page('<h1 id="intro">Intro</h1><p id="dup">a</p><p id="dup">b</p><script src="./good.js"></script>'),
  'good.js': "const $ = id => document.getElementById(id);\n$('intro'); $('missing-node'); const n = document.createElement('p'); n.id = 'made-here'; $('made-here');\n",
  'form.html': page('<label for="a">A<input id="a"></label><label>B <input id="b"></label><input id="c"><input id="d" aria-label="D"><select id="e"></select><label for="ghost">Ghost</label><input type="hidden" id="h"><textarea id="t"></textarea>'),
  'visualizations/index.html': page('<p>folder</p>'),
  'bad.js': 'export const x = ;\n', // a module-syntax error that `node --check bad.js` misses on Node 22
  'bad-script.js': 'const = 1;\n',
};
/** The problems each check must report for the fixtures, in order. */
export const EXPECTED = {
  links: ['index.html: href="../site-sibling/x.html" leaves the site', 'index.html: href="/x.html" leaves the site', 'index.html: href="./missing.html" points to a missing file', 'index.html: href="./good.html#nowhere" names no id "nowhere" on good.html', 'index.html: href="#top" names no id "top" on index.html'],
  ids: ['good.html: id "dup" appears 2 times'],
  scriptIds: ['good.html: good.js looks up id "missing-node", which the page does not have'],
  labels: ['form.html: <label for="ghost"> names no form control', 'form.html: <input id="c"> has no label', 'form.html: <select id="e"> has no label', 'form.html: <textarea id="t"> has no label'],
  syntax: ['bad-script.js', 'bad.js'],
};
/** Writes the mini-site to <tmp>/site, next to <tmp>/site-sibling (whose name shares the prefix "site"), and returns
 *  the site directory. Remove dirname(root) afterwards. */
export function writeFixtures() {
  const base = mkdtempSync(join(tmpdir(), 'static-fixtures-')), root = join(base, 'site');
  mkdirSync(join(base, 'site-sibling'), { recursive: true }); writeFileSync(join(base, 'site-sibling', 'x.html'), page('<p>sibling</p>'));
  for (const [name, text] of Object.entries(FIXTURES)) { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); }
  return root;
}
