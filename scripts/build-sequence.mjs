// Writes the ENEE 630 subject map from site/visualizations/course-sequence.js into the course index,
// the study guide's accordion and the reference sheet's subtopic grouping.
// Run with --check to verify only (exit 1 if anything is stale).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AREAS, SUBTOPICS, SEQUENCE, SUBTOPIC_ALIASES } from '../site/visualizations/course-sequence.js';
/** Hidden anchors for earlier subtopic ids that now point at subtopic `id`, with an id prefix. */
const aliasSpans = (id, prefix) => Object.entries(SUBTOPIC_ALIASES).filter(([, to]) => to === id).map(([old]) => `<span class="anchor-alias" id="${prefix}${old}" aria-hidden="true"></span>`).join('');
import { updateNavigation } from './build-navigation.mjs';
import { buildResources } from './build-resources.mjs';
import { buildSearch } from './build-search-index.js';
import { LESSONS } from '../site/visualizations/review-registry.js';

const site = new URL('../site/', import.meta.url);
const read = f => readFileSync(new URL(f, site), 'utf8');
const pad = i => String(i + 1).padStart(2, '0');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const source = (kind, s) => `<p class="topic-status topic-source">${kind}: <a href="${s.href}" rel="noopener noreferrer">${s.label}</a> (${s.licence}).</p>`;
/** Subtopics with at least one lesson registered on the review page. */
export const REVIEWABLE = new Set(SUBTOPICS.filter(s => s.lessons.some(l => LESSONS.some(R => R.page === l.page))).map(s => s.id));

function subtopic(s, guide) {
  const id = (guide ? 'guide-' : '') + s.id, coming = !s.lessons.length;
  const cards = s.lessons.map(l => `<a class="topic-lesson" href="./visualizations/${l.page}.html"><strong>${guide ? l.guideTitle : l.title}</strong><span>${guide ? l.guideLine : l.line}</span></a>`);
  return [
    `<section class="subtopic${coming ? ' subtopic-coming' : ''}" id="${id}" aria-labelledby="${id}-title">${aliasSpans(s.id, guide ? 'guide-' : '')}<h3 class="subtopic-title" id="${id}-title">${s.title}${coming ? ' <span class="subtopic-badge">Coming</span>' : ''}</h3><p class="subtopic-line">${s.line}</p>`,
    ...cards,
    ...(s.note ? [`<p class="topic-status">${s.note}</p>`] : []),
    source('Open source', s.source),
    ...(s.further ? [source('Further reading', s.further)] : []),
    ...(!guide && REVIEWABLE.has(s.id) ? [`<p class="subtopic-review"><a class="small-link" href="./review.html?chapter=${s.id}">Review this subtopic &rarr;</a></p>`] : []),
    '</section>',
  ].join('\n');
}

export function renderAccordion(guide) {
  return AREAS.map((a, i) => {
    const n = a.subtopics.reduce((k, s) => k + s.lessons.length, 0);
    const list = a.subtopics.map(s => `<li><a href="#${guide ? 'guide-' : ''}${s.id}"><strong>${s.title}</strong></a>${s.lessons.length ? '' : ' <span class="subtopic-badge">Coming</span>'}</li>`).join('');
    return [
      `<details class="topic-group" id="${guide ? 'guide-' : ''}${a.id}"><summary><span class="topic-index">${pad(i)}</span><span class="topic-heading"><strong>${a.title}</strong><small>${plural(a.subtopics.length, 'subtopic')} · ${plural(n, 'interactive')}</small></span></summary>`,
      `<div class="topic-content"><p>${guide ? a.guideBlurb : a.blurb}</p>`,
      `<ul class="topic-subtopics">${list}</ul>`,
      ...(guide ? [] : [`<p class="topic-review-row"><a class="small-link" href="./review.html?topic=${a.id}">Review this topic &rarr;</a></p>`]),
      ...a.subtopics.map(s => subtopic(s, guide)),
      ...(guide ? [] : ['<a class="topic-link" href="./study-guide.html#topics">Study guide</a>']),
      '</div></details>',
    ].join('\n');
  }).join('\n');
}

/** Replace the inner HTML of the first <div> that starts with `open`, matching nested divs. */
function replaceDiv(html, open, inner) {
  const a = html.indexOf(open); if (a < 0 || html.indexOf(open, a + 1) >= 0) throw new Error('need exactly one ' + open);
  let depth = 0;
  for (const m of html.slice(a).matchAll(/<div\b[^>]*>|<\/div>/g)) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) { const end = a + m.index; return html.slice(0, a + open.length) + '\n' + inner + '\n' + html.slice(end); }
  }
  throw new Error('unbalanced ' + open);
}
export const applyIndex = html => replaceDiv(html, '<div class="topic-accordion" aria-label="ENEE 630 subject areas">', renderAccordion(false));
export const applyGuide = html => replaceDiv(html, '<div class="topic-accordion" aria-label="Course subject pillars">', renderAccordion(true));

/** Reference sheet: group each area's entries under its subtopics, in lesson order, each citing the subtopic's open source. */
export function applyReference(html) {
  for (const a of AREAS) {
    const re = new RegExp(`(<section class="ref-topic" id="ref-${a.id}"[^>]*>\\n<h2[^>]*>[^<]*</h2>\\n)([\\s\\S]*?)(</section>)`);
    const m = html.match(re); if (!m) throw new Error('reference section ' + a.id);
    const entries = [...m[2].matchAll(/<article class="ref-entry" id="[^"]+" data-lesson="([a-z-]+)">[\s\S]*?<\/article>/g)].map(x => ({ slug: x[1], body: x[0] }));
    const rest = m[2].replace(/<article class="ref-entry"[\s\S]*?<\/article>/g, '').replace(/(?:<span class="anchor-alias"[^>]*><\/span>)*<h3 class="ref-subtopic"[^>]*>[^<]*<\/h3>/g, '');
    if (rest.trim()) throw new Error('unexpected reference content in ' + a.id + ': ' + rest.trim().slice(0, 120));
    const out = [];
    for (const s of a.subtopics) {
      const pages = s.lessons.map(l => l.page), mine = entries.filter(e => pages.includes(e.slug));
      if (!mine.length) continue;
      mine.sort((x, y) => pages.indexOf(x.slug) - pages.indexOf(y.slug));
      out.push(`${aliasSpans(s.id, 'ref-')}<h3 class="ref-subtopic" id="ref-${s.id}">${s.title}</h3>`);
      for (const e of mine) out.push(e.body.replace(/<p class="ref-meta">[\s\S]*?<\/p>/, meta => {
        const lesson = meta.match(/<a class="ref-lesson"[^>]*>[^<]*<\/a>/); if (!lesson) throw new Error('no lesson link in ' + e.slug);
        return `<p class="ref-meta">${lesson[0]} · <span class="ref-source">Open source: <a href="${s.source.href}" rel="noopener noreferrer">${s.source.label}</a></span></p>`;
      }));
    }
    const placed = out.filter(x => x.startsWith('<article')).length;
    if (placed !== entries.length) throw new Error(`reference ${a.id}: ${entries.length - placed} entries have no subtopic`);
    html = html.replace(re, (_, head, __, tail) => head + out.join('\n') + '\n' + tail);
  }
  return html;
}

/** "Builds on / Next" bar for a lesson page, from its neighbours in SEQUENCE (titles are already HTML). */
export const NAV_OPEN = '<!-- lesson-sequence -->', NAV_CLOSE = '<!-- /lesson-sequence -->';
export function renderNav(page) {
  const i = SEQUENCE.findIndex(x => x.page === page);
  if (i < 0) throw new Error(`${page} is not in SEQUENCE`);
  const parts = [];
  if (i > 0) parts.push(`<span>Builds on: <a href="./${SEQUENCE[i - 1].page}.html" rel="prev">${SEQUENCE[i - 1].title}</a></span>`);
  if (i < SEQUENCE.length - 1) parts.push(`<span>Next: <a href="./${SEQUENCE[i + 1].page}.html" rel="next">${SEQUENCE[i + 1].title}</a></span>`);
  return `${NAV_OPEN}<nav class="lesson-sequence" aria-label="Lesson sequence">${parts.join('')}</nav>${NAV_CLOSE}`;
}
export function applyNav(html, page) {
  const block = renderNav(page), a = html.indexOf(NAV_OPEN);
  if (a >= 0) { const b = html.indexOf(NAV_CLOSE, a); return html.slice(0, a) + block + html.slice(b + NAV_CLOSE.length); }
  const m = html.indexOf('</main>');
  if (m < 0 || html.indexOf('</main>', m + 1) >= 0) throw new Error(`${page}: expected exactly one </main>`);
  return html.slice(0, m) + block + '\n' + html.slice(m);
}

export const FILES = [['index.html', applyIndex], ['study-guide.html', applyGuide], ['reference.html', applyReference],
  ...SEQUENCE.map(x => [`visualizations/${x.page}.html`, html => applyNav(html, x.page)])];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check'), stale = [];
  for (const [f, fn] of FILES) { const before = read(f), after = fn(before); if (after !== before) { stale.push(f); if (!check) writeFileSync(new URL(f, site), after); } }
  stale.push(...updateNavigation(check),...buildResources(check),...buildSearch(check));
  if (check && stale.length) { console.error('stale: ' + stale.join(', ') + ' (run node scripts/build-sequence.mjs)'); process.exit(1); }
  console.log(check ? `checked ${FILES.length} files` : `updated ${stale.length} file(s)`);
}
