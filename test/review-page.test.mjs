import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TOPICS, LESSONS, CODE_BASE, MAX_SEED, encodeCode, decodeCode, buildProblem, drawProblem, mulberry, lessonHref } from '../site/visualizations/review-registry.js';
import { startState } from '../site/visualizations/review.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const index = read('index.html'), guide = read('study-guide.html'), html = read('review.html'), js = read('visualizations/review.js');
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
const plain = s => decode(s.replace(/<sub>([^<])<\/sub>/g, '_$1').replace(/<sub>([^<]+)<\/sub>/g, '_{$1}').replace(/<sup>([^<]+)<\/sup>/g, '^{$1}').replace(/<\/?(?:strong|em|span)[^>]*>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const topicOf = {};
for (const [, id, body] of index.matchAll(/<details class="topic-group" id="([a-z]+)">([\s\S]*?)<\/details>/g)) for (const [, page] of body.matchAll(/class="topic-lesson" href="\.\/visualizations\/([a-z-]+)\.html"/g)) topicOf[page] = id;
/** Text of a lesson's practice paragraph(s): from the practice section's start to its form. */
const practiceText = L => { const page = read(`visualizations/${L.page}.html`), f = page.indexOf(`for="${L.engine.PRACTICE_FIELDS[0].id}"`), a = page.lastIndexOf('<section', f); return plain(page.slice(a, page.lastIndexOf('<form', f))); };

test('every page script that imports practiceProblem from an engine is registered, under the topic the index gives its page', () => {
  const vis = new URL('../site/visualizations/', import.meta.url), files = readdirSync(vis);
  const expected = files.filter(f => f.endsWith('.js') && !f.endsWith('-engine.js') && /import \{[^}]*\bpracticeProblem\b[^}]*\} from '\.\/[a-z-]+-engine\.js'/.test(read(`visualizations/${f}`).replace(/\s+/g, ' '))).map(f => f.slice(0, -3));
  assert.deepEqual(LESSONS.map(L => L.slug).sort(), expected.sort());
  for (const L of LESSONS) {
    assert.match(read(`visualizations/${L.page}.html`), new RegExp(`src="\\./${L.slug}\\.js"`), L.slug);
    assert.equal(L.topic, topicOf[L.page], L.slug);
    assert.equal(L.title, decode(read(`visualizations/${L.page}.html`).match(/<title>([\s\S]*?) \| ENEE 630 Learning Lab<\/title>/)[1]), L.slug);
  }
  assert.deepEqual(TOPICS.map(t => t.id), [...index.matchAll(/<details class="topic-group" id="([a-z]+)">/g)].map(m => m[1]));
  for (const t of TOPICS) assert.match(index, new RegExp(`id="${t.id}"><summary><span class="topic-index">\\d+</span><span class="topic-heading"><strong>${t.label}</strong>`));
});

test('problem codes are stable: indices are unique and below the code base, and codes round-trip', () => {
  // Indices are assigned when a lesson is planned, so a lesson can be registered before an earlier-numbered one is merged.
  assert.ok(LESSONS.every((L, i) => Number.isInteger(L.index) && (i === 0 ? L.index === 0 : L.index > LESSONS[i - 1].index)), 'indices increase from 0');
  for (const L of LESSONS) { assert.ok(L.index >= 0 && L.index < CODE_BASE); for (const s of [1, 2, 777, MAX_SEED]) assert.deepEqual(decodeCode(encodeCode(L, s)), { lesson: L, seed: s }); }
  for (const bad of ['-1', 'x', '1.5', String(CODE_BASE - 1), String(MAX_SEED * CODE_BASE)]) assert.equal(decodeCode(bad), null, bad);
});

test('each note and frame is the lesson\'s own wording, and every field is a control on the lesson page', () => {
  for (const L of LESSONS) {
    const text = practiceText(L), page = read(`visualizations/${L.page}.html`);
    if (L.note) {
      // The instruction line comes from the practice paragraph; a definition sentence before it may come from elsewhere on the page.
      const whole = plain(page), [head, ...rest] = L.note.split(/(?<=\.) (?=[A-Z])/), tail = rest.join(' ');
      if (text.includes(L.note)) assert.ok(true);
      else {
        // The definition sentence is verbatim after its subject, which names the lesson instead of saying "This page".
        const m = head.match(/^The [^.]+? lesson (writes .*)$/); assert.ok(m, `${L.slug} note subject: ${head}`);
        assert.ok(whole.includes(`This page ${m[1]}`), `${L.slug} note definition: ${head}`); assert.ok(tail && text.includes(tail), `${L.slug} note: ${tail}`); }
    }
    else assert.ok(L.engine.problemText(L.engine.practiceProblem(1)).trim().length > 40, `${L.slug} has no note, so its prompt must be a full sentence`);
    if (L.frame) {
      const framed = L.frame('@@'), [before, after] = framed.split('@@');
      assert.ok(text.toLowerCase().includes(before.trim().toLowerCase()) && text.includes(after.replace(/^\. /, '').replace(/\.$/, '').trim()), `${L.slug} frame`);
    }
    for (const f of L.engine.PRACTICE_FIELDS) {
      assert.match(page, new RegExp(`<label[^>]*for="${f.id}"`), `${L.slug} ${f.id}`);
      if (f.options) for (const [v] of f.options) assert.match(page, new RegExp(`<option value="${v}"`), `${L.slug} ${f.id} ${v}`);
    }
  }
});

test('for seeds 1–200 every entry renders a prompt and a solution, and grading its own answers is all-true', () => {
  for (const L of LESSONS) for (let s = 1; s <= 200; s++) {
    const p = buildProblem(L, s);
    assert.ok(typeof p.prompt === 'string' && p.prompt.trim().length > 0, `${L.slug} ${s}`);
    assert.ok(Array.isArray(p.steps) && p.steps.length >= 1 && p.steps.every(t => typeof t === 'string' && t.trim()), `${L.slug} ${s}`);
    assert.ok(p.fields.length >= 1); const key = p.key(); assert.equal(key.length, p.fields.length);
    assert.deepEqual(p.grade(key), p.fields.map(() => true), `${L.slug} seed ${s}: ${key}`);
    assert.ok(p.grade(p.fields.map(() => '')).every(v => v === false), `${L.slug} blank`);
  }
});

test('the same seed gives the same problem and the same session', () => {
  for (const L of LESSONS) assert.equal(buildProblem(L, 31).prompt, buildProblem(L, 31).prompt);
  const ids = TOPICS.map(t => t.id), a = mulberry(4242), b = mulberry(4242);
  for (let k = 0; k < 40; k++) { const x = drawProblem(a, ids), y = drawProblem(b, ids); assert.equal(x.code, y.code); assert.equal(x.prompt, y.prompt); }
  const one = mulberry(9); for (let k = 0; k < 60; k++) assert.equal(drawProblem(one, ['multirate']).lesson.topic, 'multirate');
  assert.equal(drawProblem(mulberry(1), []), null);
  const code = encodeCode(LESSONS[3], 123), S = startState(`?seed=${code}`);
  assert.equal(S.decoded.lesson, LESSONS[3]); assert.equal(S.decoded.seed, 123); assert.equal(S.sessionSeed, code);
  assert.ok(startState('?seed=abc').badSeed); assert.deepEqual(startState('?topic=spectral').topics, ['spectral']); assert.equal(startState('?topic=nope').topics.length, TOPICS.length);
});

test('the page has its controls, keeps the tally in memory, and is linked from the index and the study guide', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const t of TOPICS) {
    assert.match(html, new RegExp(`<label class="topic-check" for="tp-${t.id}"><input type="checkbox" id="tp-${t.id}" checked> ${t.label}</label>`));
    const block = index.match(new RegExp(`<details class="topic-group" id="${t.id}">[\\s\\S]*?</details>`))[0];
    assert.match(block, new RegExp(`<p class="topic-review-row"><a class="small-link" href="\\./review\\.html\\?topic=${t.id}">Review this topic &rarr;</a></p>`));
  }
  assert.match(index, /<a class="text-link" href="\.\/review\.html">Mixed review &rarr;<\/a>/);
  assert.match(guide, /<nav class="site-nav"[^>]*>[\s\S]*?<a href="\.\/review\.html">Mixed review<\/a>[\s\S]*?<\/nav>/);
  assert.doesNotMatch(js, /localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon|document\.cookie/);
  assert.match(html, /not saved on your device or sent anywhere/);
  for (const L of LESSONS) assert.ok(lessonHref(L).startsWith('./visualizations/'));
  assert.doesNotMatch(html + js, /\bexams?\b|likely|predict(?!ion)|homework|recitation|transcript/i);
});
