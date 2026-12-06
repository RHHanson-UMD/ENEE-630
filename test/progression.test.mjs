// The subject map runs in material-progression order: four areas, each split into subtopics.
// site/visualizations/course-sequence.js is the single source; scripts/build-sequence.mjs writes it
// into the index, the study guide and the reference sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { AREAS, SUBTOPICS, SEQUENCE, ALIASES, SUBTOPIC_ALIASES } from '../site/visualizations/course-sequence.js';
import { FILES, REVIEWABLE } from '../scripts/build-sequence.mjs';
import { execFileSync } from 'node:child_process';
import { LESSONS, TOPICS, subtopicOf, resolveChapter, drawProblem, mulberry } from '../site/visualizations/review-registry.js';
import { startState } from '../site/visualizations/review.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const index = read('index.html'), guide = read('learning-guide.html');

test('sequence file: every lesson page is assigned to exactly one subtopic', () => {
  const pages = readdirSync(new URL('../site/visualizations/', import.meta.url)).filter(f => f.endsWith('.html')).map(f => f.slice(0, -5)).sort();
  const assigned = SEQUENCE.map(x => x.page);
  assert.deepEqual([...assigned].sort(), pages, 'a lesson page is missing from course-sequence.js, or a listed page does not exist');
  assert.equal(new Set(assigned).size, assigned.length, 'a page is listed twice');
  assert.equal(new Set(SUBTOPICS.map(s => s.id)).size, SUBTOPICS.length);
  for (const s of SUBTOPICS) {
    assert.match(s.id, /^[a-z0-9-]+$/); assert.ok(s.title && s.line, s.id);
    assert.match(s.source.href, /^https:\/\//, `${s.id} open source`);
  }
});

for (const [page, html, prefix] of [['index.html', index, ''], ['learning-guide.html', guide, 'guide-']]) {
  test(`${page}: areas, subtopics and lesson cards match the sequence file`, () => {
    const groups = [...html.matchAll(/<details class="topic-group" id="([a-z-]+)">([\s\S]*?)<\/details>/g)];
    assert.deepEqual(groups.map(g => g[1]), AREAS.map(a => prefix + a.id));
    groups.forEach(([, , body], i) => {
      const a = AREAS[i];
      assert.match(body, new RegExp(`<span class="topic-index">0${i + 1}</span><span class="topic-heading"><strong>${a.title}</strong><small>${a.subtopics.length} subtopics? · \\d+ interactives?</small>`));
      const sections = [...body.matchAll(/<section class="subtopic( subtopic-coming)?" id="([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/section>/g)];
      assert.deepEqual(sections.map(s => s[2]), a.subtopics.map(s => prefix + s.id), a.id);
      sections.forEach(([, coming, , inner], k) => {
        const s = a.subtopics[k], cards = [...inner.matchAll(/class="topic-lesson" href="\.\/visualizations\/([a-z-]+)\.html"/g)].map(m => m[1]);
        assert.deepEqual(cards, s.lessons.map(l => l.page), s.id);
        assert.equal(Boolean(coming), s.lessons.length === 0, `${s.id}: only a subtopic without lessons is marked coming`);
        if (coming) assert.match(inner, /<span class="subtopic-badge">Coming<\/span>/);
        assert.ok(inner.includes(`href="${s.source.href}"`), `${s.id} links its open source`);
      });
      const outside = body.replace(/<section class="subtopic[\s\S]*?<\/section>/g, '');
      assert.doesNotMatch(outside, /class="topic-lesson"/, `${a.id}: every lesson card sits in a subtopic`);
    });
  });
}

test('generated pages are up to date (run node scripts/build-sequence.mjs)', () => {
  for (const [file, apply] of FILES) { const html = read(file); assert.equal(apply(html), html, file); }
});

test('review links resolve: subtopic ids, area ids and earlier aliases', () => {
  for (const L of LESSONS) {
    const sub = subtopicOf(L); assert.ok(sub, `${L.slug} has a subtopic`);
    assert.equal(SUBTOPICS.find(s => s.id === sub).area, L.topic, `${L.slug}: registry topic matches its area`);
  }
  assert.deepEqual(TOPICS.map(t => t.id), AREAS.map(a => a.id));
  // Earlier links used the area ids (#multirate, ?topic=spectral, ...): each still names its own area.
  for (const a of AREAS) { assert.equal(resolveChapter(a.id).topic, a.id); assert.deepEqual(startState(`?topic=${a.id}`).topics, [a.id]); assert.match(index, new RegExp(`id="${a.id}"`)); }
  for (const [old, area] of Object.entries(ALIASES)) { assert.equal(resolveChapter(old).topic, area); assert.deepEqual(startState(`?topic=${old}`).topics, [area]); }
  // Earlier subtopic ids resolve to the subtopic that now holds their lessons, as ?chapter= values and as anchors.
  for (const [old, to] of Object.entries(SUBTOPIC_ALIASES)) {
    assert.ok(SUBTOPICS.some(s => s.id === to) && !SUBTOPICS.some(s => s.id === old), old);
    assert.equal(resolveChapter(old).subtopic, to, old);
    for (const [page, prefix] of [[index, ''], [guide, 'guide-'], [read('reference.html'), 'ref-']]) assert.ok(page.includes(`<span class="anchor-alias" id="${prefix}${old}" aria-hidden="true"></span>`), prefix + old);
  }
  const links = [...index.matchAll(/href="\.\/review\.html\?chapter=([a-z0-9-]+)"/g)].map(m => m[1]);
  assert.deepEqual(links, SUBTOPICS.filter(s => REVIEWABLE.has(s.id)).map(s => s.id));
  for (const id of links) {
    const r = resolveChapter(id), S = startState(`?chapter=${id}`);
    assert.equal(r.subtopic, id); assert.deepEqual(S.topics, [r.topic]); assert.equal(S.focus.subtopic, id);
    const rng = mulberry(7);
    for (let k = 0; k < 30; k++) assert.equal(subtopicOf(drawProblem(rng, S.topics, id).lesson), id);
  }
  for (const s of SUBTOPICS.filter(x => !REVIEWABLE.has(x.id))) assert.equal(resolveChapter(s.id), null, s.id);
  assert.equal(resolveChapter('nope'), null); assert.equal(startState('?chapter=nope').topics.length, AREAS.length);
});

test('every lesson page ends with a Builds on / Next bar matching its neighbours in SEQUENCE', () => {
  assert.equal(SEQUENCE.length, 23);
  SEQUENCE.forEach((x, i) => {
    const html = read(`visualizations/${x.page}.html`);
    const bars = html.match(/<!-- lesson-sequence --><nav class="lesson-sequence" aria-label="Lesson sequence">(.*?)<\/nav><!-- \/lesson-sequence -->/g) ?? [];
    assert.equal(bars.length, 1, x.page);
    assert.ok(html.indexOf(bars[0]) < html.indexOf('</main>'), `${x.page}: bar sits inside <main>`);
    const prev = bars[0].match(/Builds on: <a href="\.\/([a-z0-9-]+)\.html" rel="prev">/);
    const next = bars[0].match(/Next: <a href="\.\/([a-z0-9-]+)\.html" rel="next">/);
    assert.equal(prev?.[1] ?? null, i > 0 ? SEQUENCE[i - 1].page : null, `${x.page} prev`);
    assert.equal(next?.[1] ?? null, i < SEQUENCE.length - 1 ? SEQUENCE[i + 1].page : null, `${x.page} next`);
    if (prev) assert.ok(bars[0].includes(`rel="prev">${SEQUENCE[i - 1].title}</a>`), `${x.page} prev title`);
    if (next) assert.ok(bars[0].includes(`rel="next">${SEQUENCE[i + 1].title}</a>`), `${x.page} next title`);
  });
});

test('the generator reports every page current (node scripts/build-sequence.mjs --check)', () => {
  const out = execFileSync(process.execPath, [new URL('../scripts/build-sequence.mjs', import.meta.url).pathname, '--check'], {encoding: 'utf8'});
  assert.match(out, new RegExp(`checked ${FILES.length} files`));
  assert.equal(FILES.length, 3 + SEQUENCE.length);
});
