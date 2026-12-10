// The site carries no calendar dates and no lecture or lesson numbers: pages follow the material
// progression instead. Citation years such as "(2009)" are fine. Text, titles, meta, alt and title
// attributes, captions and comments are all scanned.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {prohibitedWording} from './lib/no-dates.mjs';

const site = fileURLToPath(new URL('../site/', import.meta.url));
const SCANNED = new Set(['.html', '.js', '.mjs', '.json', '.css', '.md', '.svg', '.xml', '.webmanifest']);
// Genuine data that happens to match a pattern would be listed here, file by file. None today.
const EXCLUDED = new Set([]);
const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const PATTERNS = [
  ['month and day', new RegExp(`\\b${MONTH}\\.? \\d{1,2}\\b|\\b\\d{1,2} ${MONTH}\\b`)],
  ['numeric date', /\b20\d\d-\d\d-\d\d\b|\b\d{1,2}\/\d{1,2}\/20\d\d\b/],
  ['lecture number', /\blectures? ?\d/i],
  ['lesson number', /\blessons? ?\d/i],
  ['class number', /\bclass ?\d/i],
  ['lecture of', /\blecture of\b/i],
  ['updated stamp', /\b(?:last )?updated:? (?:on )?\d/i],
];
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

test('patterns flag dates and lecture numbers but allow citation years and counts', () => {
  const hit = s => PATTERNS.some(([, re]) => re.test(s));
  for (const bad of ['November 16', 'Sept. 3', '3 Dec', 'Lectures 1–9', 'Lecture 20', 'lesson 4', 'Class1', 'lecture of the day', '2026-11-24', 'Last updated 12/06/2026'])
    assert.ok(hit(bad), bad);
  for (const good of ['Kay (1988)', 'Haykin, 4th ed. (2002)', '4 subtopics · 7 interactives', 'Mayer 2', 'Decimation', 'a class of signals', 'lecture notes of 6.341'])
    assert.ok(!hit(good), good);
});

test('no page, script or data file carries a date or a lecture or lesson number', () => {
  const offenders = [];
  for (const path of walk(site)) {
    const rel = relative(site, path);
    if (!SCANNED.has(extname(path).toLowerCase()) || EXCLUDED.has(rel)) continue;
    readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
      for (const [name, re] of PATTERNS) { const m = line.match(re); if (m) offenders.push(`${rel}:${i + 1}: ${name}: ${m[0]}`); }
    });
  }
  assert.deepEqual(offenders, []);
});

// Pages cite only textbooks and open sources: no lecture, slides (as a source), syllabus or instructor.
// Link targets are excluded explicitly, so an open-source URL such as an OCW ".../lecture-notes/" page is allowed, and
// so is the page-basis marker on <main> (data-basis, checked by test/page-basis.test.mjs), which is not visible text.
const SOURCE_WORDS = [
  ['lecture', /\blectures?\b/i],
  ['slides as a source', /\b(?:the|these|course|parametric|nonparametric|on|from) slides?\b|\bslides? \d|\bframes? \d/i],
  ['syllabus', /\bsyllabus\b/i],
  ['instructor', /\binstructors?\b/i],
];
const withoutLinkTargets = line => line.replace(/\b(?:href|src|data-basis)="[^"]*"/g, '').replace(/https?:\/\/[^\s<"]+/g, '');

test('source-word patterns flag lecture, slides, syllabus and instructor, not the verb "slide"', () => {
  const hit = s => SOURCE_WORDS.some(([, re]) => re.test(withoutLinkTargets(s)));
  for (const bad of ['as in the lecture notes', 'the slides define', 'course slides', 'slide 9', 'frames 2–3', 'the syllabus lists', 'the instructor draws'])
    assert.ok(hit(bad), bad);
  for (const good of ['slide a window along the record', 'slide ρ in the notch card', 'a part that slides through ↑L', 'the Slider', '<a href="https://ocw.mit.edu/courses/x/pages/lecture-notes/">6.341</a>', '<main class="lab-shell" data-basis="syllabus-open-sources">'])
    assert.ok(!hit(good), good);
});

test('no page or script cites a lecture, slides, the syllabus or an instructor', () => {
  const offenders = [];
  for (const path of walk(site)) {
    const rel = relative(site, path);
    if (!SCANNED.has(extname(path).toLowerCase()) || EXCLUDED.has(rel)) continue;
    readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
      const scanned = withoutLinkTargets(line);
      for (const [name, re] of SOURCE_WORDS) { const m = scanned.match(re); if (m) offenders.push(`${rel}:${i + 1}: ${name}: ${m[0]}`); }
    });
  }
  assert.deepEqual(offenders, []);
});

test('section labels on the homepage carry no "NN / " numbering',()=>{
 const html=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
 const labels=[...html.matchAll(/class="section-label"[^>]*>([^<]*)</g)].map(m=>m[1].trim());
 assert.ok(labels.length>0,'index.html has no section labels');
 for(const label of labels)assert.doesNotMatch(label,/^\d+\s*\/\s/,label);
});

test('a numbered section label right after "Lesson" reads as a lesson number',()=>{
 assert.ok(prohibitedWording('<p>Lesson</p><div>03 / EXTRA RESOURCES</div>').length);
 assert.deepEqual(prohibitedWording('<p>Lesson</p><div>EXTRA RESOURCES</div>'),[]);
});
