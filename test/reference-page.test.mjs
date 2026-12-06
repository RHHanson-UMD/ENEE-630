import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('reference.html'), css = read('visualizations/reference.css'), index = read('index.html'), guide = read('learning-guide.html');
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const text = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const entries = [...html.matchAll(/<article class="ref-entry" id="([^"]+)" data-lesson="([a-z-]+)">([\s\S]*?)<\/article>/g)].map(([, id, slug, body]) => ({ id, slug, body }));
const LECTURE = /Lecture \d+ \([A-Z][a-z]+ \d+, 2026\)/;
/** A lesson's own source text: its "Source …" section if it has one, else the page from its first lecture citation on. */
function sources(page) {
  const at = page.search(/id="(?:source|src)-title"/);
  return text(at >= 0 ? page.slice(page.lastIndexOf('<section', at), page.indexOf('</section>', at)) : page.slice(Math.max(0, page.search(LECTURE))));
}
/** The part of a lesson's source text that follows a lecture citation, up to the next lecture citation. */
function segment(src, lecture) {
  const at = src.indexOf(lecture); if (at < 0) return null;
  const rest = src.slice(at + lecture.length), next = rest.search(LECTURE);
  return next < 0 ? rest : rest.slice(0, next);
}

test('topics follow the index; every entry links a lesson of its topic, and every lesson that cites a lecture or slides has entries', () => {
  const topics = [...index.matchAll(/<details class="topic-group" id="([a-z]+)">([\s\S]*?)<\/details>/g)];
  assert.deepEqual([...html.matchAll(/<section class="ref-topic" id="ref-([a-z]+)"/g)].map(m => m[1]), topics.map(m => m[1]));
  for (const [, id, body] of topics) {
    const section = html.match(new RegExp(`<section class="ref-topic" id="ref-${id}"[\\s\\S]*?</section>`))[0];
    const slugs = [...body.matchAll(/class="topic-lesson" href="\.\/visualizations\/([a-z-]+)\.html"/g)].map(m => m[1]);
    for (const [, slug] of section.matchAll(/data-lesson="([a-z-]+)"/g)) assert.ok(slugs.includes(slug), `${slug} in ${id}`);
    for (const slug of slugs) {
      const page = read(`visualizations/${slug}.html`), cites = LECTURE.test(page) || /spectral[- ]estimation slides/.test(text(page));
      if (cites) assert.ok(section.includes(`data-lesson="${slug}"`), `${id} has no entry for ${slug}`);
      else assert.ok(!section.includes(`data-lesson="${slug}"`), `${slug} cites no lecture, so it has no entry`);
    }
  }
  assert.ok(entries.length >= 60, `${entries.length} entries`);
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
});

test('each citation is the lesson’s own: its lecture and pages, or its slides, appear in that lesson’s sources', () => {
  for (const E of entries) {
    const page = read(`visualizations/${E.slug}.html`), src = sources(page);
    assert.match(E.body, new RegExp(`<a class="ref-lesson" href="\\./visualizations/${E.slug}\\.html" data-short="${E.slug}">`), E.id);
    assert.equal(decode(E.body.match(/class="ref-lesson"[^>]*>([^<]+)</)[1]), decode(page.match(/<title>([\s\S]*?) \| ENEE 630 Learning Lab<\/title>/)[1]), E.id);
    const cites = [...E.body.matchAll(/<span class="ref-cite">([^<]+)<\/span>/g)].map(m => decode(m[1]));
    assert.ok(cites.length >= 1, E.id);
    for (const c of cites) {
      const lec = c.match(/^(Lecture \d+ \([A-Z][a-z]+ \d+, 2026\))(?:, notes ((?:pp?\. \d+(?:–\d+)?(?: and \d+)?)(?: and pp?\. \d+(?:–\d+)?)*))?$/);
      const sl = c.match(/^(Nonparametric|Parametric) spectral-estimation slides?,? (?:frames? )?(\d+(?:–\d+)?)$/);
      assert.ok(lec || sl, `${E.id}: ${c}`);
      if (lec) {
        const seg = segment(src, lec[1]); assert.ok(seg != null, `${E.id}: ${lec[1]} is not cited by ${E.slug}`);
        for (const pages of (lec[2] ?? '').split(/ and (?=pp?\.)/).filter(Boolean)) assert.ok(new RegExp(`(^|[^0-9–])${pages.replace(/\./g, '\\.')}(?![0-9])`).test(seg), `${E.id}: ${pages} not in ${E.slug}'s ${lec[1]} citation`);
      } else {
        const all = text(page);
        assert.ok(all.toLowerCase().includes(`${sl[1].toLowerCase()} spectral`), `${E.id}: ${E.slug} cites no ${sl[1]} slides`);
        assert.ok(new RegExp(`(slides?|frames?)[^.;:]{0,16}?(^|[^0-9–])${sl[2]}(?![0-9])`).test(all), `${E.id}: slides ${sl[2]} not cited by ${E.slug}`);
      }
    }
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
  assert.match(guide, /<nav class="site-nav"[^>]*>[\s\S]*?<a href="\.\/reference\.html">Reference sheet<\/a>[\s\S]*?<\/nav>/);
  assert.doesNotMatch(html, /\bexams?\b|likely|homework|recitation|transcript|recording|\bnotes say\b|\bbut the notes\b/i);
});

test('mastery checklist: one “I can” line per entry, stored on this device under one key', async () => {
  const { STORAGE_KEY, parseTicks, serializeTicks } = await import('../site/visualizations/reference.js');
  const js = read('visualizations/reference.js');
  assert.equal(STORAGE_KEY, 'enee630-mastery-v1');
  for (const E of entries) {
    const id = E.id.replace(/^ref-/, '');
    assert.match(E.body, new RegExp(`<label class="ref-can" for="can-${id}"><input type="checkbox" id="can-${id}" data-mastery="${id}"> I can [^<]+\\.</label>`), E.id);
  }
  assert.equal((html.match(/data-mastery="/g) ?? []).length, entries.length);
  assert.match(html, /saved only in this browser on this device, under the key <code>enee630-mastery-v1<\/code>; nothing is sent anywhere/);
  assert.match(html, /<button id="mastery-clear" type="button"[^>]*>Clear<\/button>/);
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon|document\.cookie|sessionStorage/);
  assert.deepEqual([...parseTicks(serializeTicks(new Set(['b-2', 'a-1'])))], ['a-1', 'b-2']);
  for (const bad of [null, '', 'x', '{"a":1}', '[1,2]', '42']) assert.equal(parseTicks(bad).size, 0, String(bad));
  const print = css.match(/@media print\{[\s\S]*\}\s*$/)[0];
  assert.match(print, /,\.ref-mastery\{display:none!important\}/);
  assert.match(print, /\.ref-can\{display:inline/);
  assert.match(print, /\.ref-can input\{appearance:none;-webkit-appearance:none;[^}]*border:1px solid #000/);
});
