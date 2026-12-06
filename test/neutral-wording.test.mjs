// Public pages describe the course neutrally (issue #57; this test was described in #58 but first committed here): no page cites a lecture, and every
// topic section links at least one open source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const site = fileURLToPath(new URL('../site/', import.meta.url));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const pages = walk(site).filter(f => f.endsWith('.html'));
const BANNED = ['transcript', 'board photo', 'audit', 'pending verification', 'not yet verified', 'coverage unverified',
  'confirmed in', 'confirmed from', 'remain private', 'evidence checked', 'visual inspection', 'inspected visually',
  'inspected december', 'handwritten', 'verification pending', 'source pdfs'];

test('no page describes how course material was checked or what is kept private', () => {
  assert.ok(pages.length >= 10, `found ${pages.length} pages`);
  for (const file of pages) {
    const text = readFileSync(file, 'utf8').toLowerCase();
    for (const phrase of BANNED) assert.ok(!text.includes(phrase), `"${phrase}" in ${file.slice(site.length)}`);
  }
});

test('every topic section on the index and the learning guide links an open source', () => {
  for (const page of ['index.html', 'learning-guide.html']) {
    const html = readFileSync(join(site, page), 'utf8');
    const sections = html.match(/<details class="topic-group"[\s\S]*?<\/details>/g) ?? [];
    assert.equal(sections.length, 4, page);
    for (const s of sections) {
      const id = s.match(/id="([^"]+)"/)[1];
      assert.match(s, /<small>\d+ subtopics? · \d+ interactives?<\/small>/, `${page} #${id} subtitle`);
      const external = [...s.matchAll(/<a href="(https:\/\/[^"]+)" rel="noopener noreferrer">/g)];
      assert.ok(external.length >= 1, `${page} #${id} has an open source`);
      assert.match(s, /Open source: <a href="https:\/\//, `${page} #${id} open-source line`);
      // the interactive count in the subtitle matches the lessons listed
      const count = s.match(/· (\d+) interactives?</);
      if (count) assert.equal((s.match(/class="topic-lesson"/g) ?? []).length, +count[1], `${page} #${id} count`);
    }
  }
});

// Visible text only: markup, scripts, styles and comments are removed first.
const visible = html => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
const ATTRIBUTION = ['the course', 'the instructor', 'in class', 'in lecture'];
// The single Resources statement about topic order is the one allowed mention.
const RESOURCES_LINE = 'topics, their order and conventions follow the course.';

test('pages never attribute content or conventions to the course or an instructor', () => {
  for (const file of pages) {
    let text = visible(readFileSync(file, 'utf8'));
    if (file.endsWith('resources.html')) text = text.replace(RESOURCES_LINE, ' ');
    for (const phrase of ATTRIBUTION) assert.ok(!text.includes(phrase), `"${phrase}" in ${file.slice(site.length)}`);
  }
});
