import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('reference.html'), css = read('visualizations/reference.css'), index = read('index.html'), guide = read('study-guide.html'), mastery = read('mastery.html');
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const text = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const entries = [...html.matchAll(/<article class="ref-entry" id="([^"]+)" data-lesson="([a-z-]+)">([\s\S]*?)<\/article>/g)].map(([, id, slug, body]) => ({ id, slug, body }));
const { AREAS, SUBTOPICS } = (await import('../scripts/lib/course-map.mjs')).COURSE;
/** Lessons with no reference entries; every other lesson in the subject map has at least one. */
const NO_ENTRIES = ['sampling-aliasing'];

test('entries follow the subject map: each area groups its entries by subtopic, in lesson order', () => {
  assert.deepEqual([...html.matchAll(/<section class="ref-topic" id="ref-([a-z]+)"/g)].map(m => m[1]), AREAS.map(a => a.id));
  assert.deepEqual([...index.matchAll(/<details class="topic-group" id="([a-z]+)">/g)].map(m => m[1]), AREAS.map(a => a.id));
  for (const a of AREAS) {
    const section = html.match(new RegExp(`<section class="ref-topic" id="ref-${a.id}"[\\s\\S]*?</section>`))[0];
    const order = [...section.matchAll(/<h3 class="ref-subtopic" id="ref-([a-z0-9-]+)">|data-lesson="([a-z-]+)"/g)];
    let current = null, last = -1;
    const seen = [];
    for (const [, sub, slug] of order) {
      if (sub) { current = a.subtopics.find(s => s.id === sub); assert.ok(current, `${sub} is a subtopic of ${a.id}`); seen.push(sub); last = -1; continue; }
      assert.ok(current, `${slug} sits under a subtopic heading`);
      const at = current.lessons.findIndex(l => l.page === slug);
      assert.ok(at >= 0, `${slug} belongs to ${current.id}`); assert.ok(at >= last, `${slug} in lesson order`); last = at;
    }
    assert.deepEqual(seen, a.subtopics.filter(s => s.status === 'outline' || s.lessons.some(l => !NO_ENTRIES.includes(l.page))).map(s => s.id), a.id);
    // An outline topic has exactly one generated entry, right under its heading: summary, textbook chapter, open source.
    for (const s of a.subtopics.filter(x => x.status === 'outline')) {
      const block = section.match(new RegExp(`<h3 class="ref-subtopic" id="ref-${s.id}">${s.title}</h3>\\n(<article class="ref-entry ref-outline" id="ref-${s.id}-outline" data-outline>[\\s\\S]*?</article>)`));
      assert.ok(block, `${s.id} has its generated entry`);
      assert.ok(block[1].includes(`<span class="topic-status">Outline</span> ${s.line}`), s.id);
      assert.ok(block[1].includes(`<a class="ref-lesson" href="./topics/${s.id}.html" data-short="${s.id}">`), s.id);
      assert.ok(block[1].includes(`Open source: <a href="${s.source.href}"`), s.id);
      if (s.textbook) assert.ok(block[1].includes(s.textbook), s.id);
    }
    assert.equal((section.match(/data-outline/g) ?? []).length, a.subtopics.filter(x => x.status === 'outline').length, a.id);
    for (const s of a.subtopics) for (const l of s.lessons) assert.equal(section.includes(`data-lesson="${l.page}"`), !NO_ENTRIES.includes(l.page), l.page);
  }
  assert.ok(entries.length >= 60, `${entries.length} entries`);
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
});

test('each entry links its lesson and at least one open source', () => {
  for (const E of entries) {
    const page = read(`visualizations/${E.slug}.html`), sub = SUBTOPICS.find(s => s.lessons.some(l => l.page === E.slug));
    assert.match(E.body, new RegExp(`<a class="ref-lesson" href="\\./visualizations/${E.slug}\\.html" data-short="${E.slug}">`), E.id);
    assert.equal(decode(E.body.match(/class="ref-lesson"[^>]*>([^<]+)</)[1]), decode(page.match(/<title>([\s\S]*?) \| ENEE 630 Learning Lab<\/title>/)[1]), E.id);
    const src = [...E.body.matchAll(/<span class="ref-source">Open source: <a href="(https:\/\/[^"]+)" rel="noopener noreferrer">/g)].map(m => m[1]);
    assert.ok(src.length >= 1, `${E.id} links an open source`);
    assert.equal(src[0], sub.source.href, E.id);
    assert.doesNotMatch(E.body, /ref-cite|Lecture \d|notes pp?\./, E.id);
  }
});

test('conventions name the lessons they come from, and list both AR sign conventions with the lessons that use them', () => {
  const box = html.match(/<section class="ref-conventions"[\s\S]*?<\/section>/)[0], conv = text(box);
  for (const [, li] of box.matchAll(/<li data-from="([^"]+)">/g)) for (const slug of li.split('; ')) assert.match(read(`visualizations/${slug}.html`), /<title>/, slug);
  for (const li of box.match(/<li[\s\S]*?<\/li>/g)) assert.match(li, /class="ref-lesson" href="\.\/visualizations\/[a-z-]+\.html"/);
  assert.match(conv, /rad\/sample/); assert.match(conv, /cycles\/sample/); assert.match(conv, /↓M keeps x\[Mn\]/);
  assert.match(conv, /x\[n\] = −Σ a\[k\]x\[n−k\]/); assert.match(conv, /x\[n\] = Σ a_k x\[n−k\]/);
  assert.match(conv, /\|Σ x\[n\]e\^\{−j2πfn\}\|²\/N/);
});

test('print styles, links and wording', () => {
  const print = css.match(/@media print\{[\s\S]*\}\s*$/)?.[0] ?? '';
  assert.match(print, /\.site-header[^{]*\.ref-controls[^{]*\{display:none!important\}/); assert.match(print, /\.ref-entry\{break-inside:avoid/);
  assert.match(print, /a\[data-short\]::after\{content:" \[" attr\(data-short\) "\]"\}/); assert.match(print, /@page\{size:letter/);
  assert.match(index, /<a class="text-link" href="\.\/reference\.html">Reference sheet &rarr;<\/a>/);
  assert.match(guide, /<nav class="study-tools[^"]*"[^>]*>[\s\S]*?<a href="\.\/reference\.html">Reference sheet<\/a>[\s\S]*?<\/nav>/);
  assert.doesNotMatch(html, /\bexams?\b|likely|homework|recitation|transcript|recording|\bnotes say\b|\bbut the notes\b/i);
});

test('mastery checklist: one “I can” line per entry, stored on this device under one key', async () => {
  const { STORAGE_KEY, parseTicks, serializeTicks } = await import('../site/visualizations/reference.js');
  const js = read('visualizations/mastery.js');
  assert.equal(STORAGE_KEY, 'enee630-mastery-v1');
  for (const E of entries) {
    const id = E.id.replace(/^ref-/, '');
    assert.match(mastery, new RegExp(`<label class="ref-can" for="can-${id}"><input type="checkbox" id="can-${id}" data-mastery="${id}"> I can [^<]+\\.</label>`), E.id);
  }
  assert.equal((mastery.match(/data-mastery="/g) ?? []).length, entries.length + 8);
  assert.doesNotMatch(html, /data-mastery="/);
  assert.match(mastery, /saved only in this browser on this device, under the key <code>enee630-mastery-v1<\/code>; nothing is sent anywhere/);
  assert.match(mastery, /<button id="mastery-clear" type="button"[^>]*>Clear<\/button>/);
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon|document\.cookie|sessionStorage/);
  assert.deepEqual([...parseTicks(serializeTicks(new Set(['b-2', 'a-1'])))], ['a-1', 'b-2']);
  for (const bad of [null, '', 'x', '{"a":1}', '[1,2]', '42']) assert.equal(parseTicks(bad).size, 0, String(bad));
  const print = css.match(/@media print\{[\s\S]*\}\s*$/)[0];
  assert.match(print, /,\.ref-mastery\{display:none!important\}/);
  assert.match(print, /\.ref-can\{display:inline/);
  assert.match(print, /\.ref-can input\{appearance:none;-webkit-appearance:none;[^}]*border:1px solid #000/);
});
