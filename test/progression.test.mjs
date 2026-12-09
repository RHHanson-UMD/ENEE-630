// The subject map runs in material-progression order: four areas, each split into subtopics.
// content/course-plan.json is the single source (read through scripts/lib/course-map.mjs); scripts/build-sequence.mjs
// writes it into the index, the study guide, the reference sheet, the outline pages and the lesson bars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { COURSE } from '../scripts/lib/course-map.mjs';
import { posix } from 'node:path';
import { FILES, REVIEWABLE } from '../scripts/build-sequence.mjs';
import { execFileSync } from 'node:child_process';
import { LESSONS, TOPICS, subtopicOf, resolveChapter, drawProblem, mulberry } from '../site/visualizations/review-registry.js';
import { startState } from '../site/visualizations/review.js';

const { AREAS, SUBTOPICS, SEQUENCE, PATH, ALIASES, SUBTOPIC_ALIASES } = COURSE;
const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const index = read('index.html'), guide = read('study-guide.html');

test('course plan: every lesson page is assigned to exactly one subtopic', () => {
  const pages = readdirSync(new URL('../site/visualizations/', import.meta.url)).filter(f => f.endsWith('.html')).map(f => f.slice(0, -5)).sort();
  const assigned = SEQUENCE.map(x => x.page);
  assert.deepEqual([...assigned].sort(), pages, 'a lesson page is missing from content/course-plan.json, or a listed page does not exist');
  assert.equal(new Set(assigned).size, assigned.length, 'a page is listed twice');
  assert.equal(new Set(SUBTOPICS.map(s => s.id)).size, SUBTOPICS.length);
  for (const s of SUBTOPICS) {
    assert.match(s.id, /^[a-z0-9-]+$/); assert.ok(s.title && s.line, s.id);
    assert.match(s.source.href, /^https:\/\//, `${s.id} open source`);
  }
});

for (const [page, html, prefix] of [['index.html', index, ''], ['study-guide.html', guide, 'guide-']]) {
  test(`${page}: areas, subtopics and lesson cards match the course plan`, () => {
    const groups = [...html.matchAll(/<details class="topic-group" id="([a-z-]+)">([\s\S]*?)<\/details>/g)];
    assert.deepEqual(groups.map(g => g[1]), AREAS.map(a => prefix + a.id));
    groups.forEach(([, , body], i) => {
      const a = AREAS[i];
      assert.match(body, new RegExp(`<span class="topic-index">0${i + 1}</span><span class="topic-heading"><strong>${a.title}</strong><small>${a.subtopics.length} subtopics? · \\d+ interactives?</small>`));
      const sections = [...body.matchAll(/<section class="subtopic( subtopic-outline)?" id="([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/section>/g)];
      assert.deepEqual(sections.map(s => s[2]), a.subtopics.map(s => prefix + s.id), a.id);
      sections.forEach(([, outline, , inner], k) => {
        const s = a.subtopics[k], cards = [...inner.matchAll(/class="topic-lesson" href="\.\/visualizations\/([a-z-]+)\.html"/g)].map(m => m[1]);
        assert.deepEqual(cards, s.lessons.map(l => l.page), s.id);
        assert.equal(Boolean(outline), s.status === 'outline', `${s.id}: only an outline topic is marked outline`);
        assert.equal(s.status === 'outline', s.lessons.length === 0, `${s.id}: a lesson topic has lessons, an outline topic none`);
        if (outline) {
          assert.match(inner, new RegExp(`<h3 class="subtopic-title" id="${prefix}${s.id}-title">${s.title} <span class="subtopic-badge">Outline</span></h3>`));
          assert.ok(inner.includes(`<a class="topic-lesson topic-outline" href="./topics/${s.id}.html">`), `${s.id} links its outline page`);
        }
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

test('every lesson and outline page ends with a Builds on / Next bar matching its neighbours on the plan path', () => {
  assert.equal(SEQUENCE.length, 25);
  assert.deepEqual(PATH.filter(x => x.status === 'lesson').map(x => x.href), SEQUENCE.map(x => `visualizations/${x.page}.html`));
  assert.deepEqual(PATH.filter(x => x.status === 'outline').map(x => x.href), SUBTOPICS.filter(s => s.status === 'outline').map(s => `topics/${s.id}.html`));
  const rel = (from, to) => { const r = posix.relative(posix.dirname(from), to); return r.startsWith('.') ? r : './' + r; };
  PATH.forEach((x, i) => {
    const html = read(x.href);
    const bars = html.match(/<!-- lesson-sequence --><nav class="lesson-sequence" aria-label="Lesson sequence">(.*?)<\/nav><!-- \/lesson-sequence -->/g) ?? [];
    assert.equal(bars.length, 1, x.href);
    assert.ok(html.indexOf(bars[0]) < html.indexOf('</main>'), `${x.href}: bar sits inside <main>`);
    const prev = bars[0].match(/Builds on: <a href="([^"]+)" rel="prev">/);
    const next = bars[0].match(/Next: <a href="([^"]+)" rel="next">/);
    assert.equal(prev?.[1] ?? null, i > 0 ? rel(x.href, PATH[i - 1].href) : null, `${x.href} prev`);
    assert.equal(next?.[1] ?? null, i < PATH.length - 1 ? rel(x.href, PATH[i + 1].href) : null, `${x.href} next`);
    if (prev) assert.ok(bars[0].includes(`rel="prev">${PATH[i - 1].title}</a>`), `${x.href} prev title`);
    if (next) assert.ok(bars[0].includes(`rel="next">${PATH[i + 1].title}</a>`), `${x.href} next title`);
  });
});

test('the generator reports every page current (node scripts/build-sequence.mjs --check)', () => {
  const out = execFileSync(process.execPath, [new URL('../scripts/build-sequence.mjs', import.meta.url).pathname, '--check'], {encoding: 'utf8'});
  assert.match(out, new RegExp(`checked ${FILES.length} files`));
  assert.equal(FILES.length, 3 + PATH.length);
});
