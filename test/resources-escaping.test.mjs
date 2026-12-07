// Resources is generated from content/open-sources.json and the pages' titles. Both are escaped exactly once: the
// registry stores plain text, and page titles are decoded before escaping. Group headings drop the site suffix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const page = read('site/resources.html');

test('resources.html never double-escapes an entity', () => {
  assert.doesNotMatch(page, /&amp;(?:amp|lt|gt|quot|#\d+);/);
});

test('open-sources.json stores titles and licences as plain text', () => {
  for (const s of JSON.parse(read('content/open-sources.json')).sources) assert.doesNotMatch(s.title + s.license, /&(?:[a-z]+|#\d+);/i, s.url);
});

test('an ampersand in a source title appears once-escaped on the page', () => {
  const amp = JSON.parse(read('content/open-sources.json')).sources.filter(s => s.title.includes('&'));
  assert.ok(amp.length > 0, 'the registry has a title with an ampersand to check');
  for (const s of amp) assert.ok(page.includes(`>${s.title.replaceAll('&', '&amp;')}</a>`), s.title);
});

test('group headings use the page title without the site suffix', () => {
  const heads = [...page.matchAll(/<section class="resource-group"><h3><a href="[^"]+">([^<]+)<\/a><\/h3>/g)].map(m => m[1]);
  assert.ok(heads.length > 5, `found ${heads.length} groups`);
  for (const h of heads) assert.doesNotMatch(h, /\| ENEE 630 Learning Lab/, h);
});
