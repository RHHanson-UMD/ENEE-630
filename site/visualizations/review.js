// Controller for the mixed review page. Problems come from the lesson engines through review-registry.js.
// The tally lives in memory only: nothing is stored on the device or sent anywhere.
import { TOPICS, LESSONS, lessonHref, decodeCode, buildProblem, drawProblem, mulberry, resolveChapter } from './review-registry.js';

const $ = id => document.getElementById(id);
let rng, problem = null, attempted = false, solved = false, focus = null;
const tally = Object.fromEntries(TOPICS.map(c => [c.id, { attempted: 0, correct: 0 }]));

const checked = () => TOPICS.filter(c => $(`tp-${c.id}`).checked).map(c => c.id);
function renderTally() {
  $('tally-body').replaceChildren(...TOPICS.map(c => { const tr = document.createElement('tr'), t = tally[c.id]; for (const v of [c.label, String(t.attempted), String(t.correct)]) { const td = document.createElement(v === c.label ? 'th' : 'td'); if (v === c.label) td.scope = 'row'; td.textContent = v; tr.append(td); } return tr; }));
}
function show(p) {
  problem = p; attempted = false; solved = false;
  const topic = TOPICS.find(c => c.id === p.lesson.topic);
  $('rv-topic').textContent = topic.label; $('rv-title').textContent = p.lesson.title; $('rv-prompt').textContent = p.prompt; $('rv-note').textContent = p.note; $('rv-note').hidden = !p.note;
  const learn = $('rv-learn'); learn.href = lessonHref(p.lesson); learn.textContent = `Learn this: ${p.lesson.title}`;
  $('rv-code').textContent = String(p.code); $('rv-code-link').href = `?seed=${p.code}`;
  $('rv-fields').replaceChildren(...p.fields.map((f, i) => {
    const label = document.createElement('label'); label.htmlFor = `rv-ans-${i}`; label.className = 'select-label'; label.append(f.label);
    let ctl;
    if (f.options) { ctl = document.createElement('select'); const blank = document.createElement('option'); blank.value = ''; blank.textContent = 'Choose…'; ctl.append(blank, ...f.options.filter(([v]) => v !== '').map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; })); }
    else { ctl = document.createElement('input'); ctl.inputMode = 'decimal'; ctl.autocomplete = 'off'; }
    ctl.id = `rv-ans-${i}`; label.append(ctl); return label;
  }));
  $('rv-feedback').textContent = ''; $('rv-solution').hidden = true; $('rv-solution').replaceChildren();
}
function next() {
  const ids = checked();
  if (!ids.length) { $('rv-status').textContent = 'Select at least one topic.'; return; }
  $('rv-status').textContent = ''; show(drawProblem(rng, ids, focus && ids.includes(focus.topic) ? focus.subtopic : null));
}
function check(e) {
  e.preventDefault(); if (!problem) return;
  const raw = problem.fields.map((_, i) => $(`rv-ans-${i}`).value), ok = problem.grade(raw);
  ok.forEach((good, i) => $(`rv-ans-${i}`).setAttribute('aria-invalid', String(!good)));
  const right = ok.filter(Boolean).length, all = right === ok.length, t = tally[problem.lesson.topic];
  if (!attempted) { attempted = true; t.attempted++; }
  if (all && !solved) { solved = true; t.correct++; }
  $('rv-feedback').textContent = all ? `All ${ok.length} correct.` : `${right} of ${ok.length} correct.`;
  renderTally();
}
function solution() {
  if (!problem) return;
  const sol = $('rv-solution'); sol.replaceChildren(...problem.steps.map(s => { const p = document.createElement('p'); p.textContent = s; return p; })); sol.hidden = false;
}

export function startState(search) {
  const params = new URLSearchParams(search), seedParam = params.get('seed');
  const chosen = resolveChapter(params.get('chapter')) ?? resolveChapter(params.get('topic'));
  const decoded = seedParam == null ? null : decodeCode(seedParam);
  return { decoded, sessionSeed: decoded ? Number(seedParam) : null, topics: chosen ? [chosen.topic] : TOPICS.map(c => c.id), focus: chosen?.subtopic ? chosen : null, badSeed: seedParam != null && !decoded };
}
function init() {
  const S = startState(location.search);
  for (const c of TOPICS) $(`tp-${c.id}`).checked = S.topics.includes(c.id);
  focus = S.focus;
  if (focus) { $('rv-focus-label').textContent = focus.label; $('rv-focus').hidden = false; }
  $('rv-unfocus').addEventListener('click', () => { focus = null; $('rv-focus').hidden = true; next(); });
  rng = mulberry(S.sessionSeed ?? ((Math.random() * 2 ** 32) >>> 0));
  renderTally();
  if (S.decoded) show(buildProblem(S.decoded.lesson, S.decoded.seed)); else next();
  if (S.badSeed) $('rv-status').textContent = 'That problem code is not recognized; here is a new problem.';
  $('rv-new').addEventListener('click', next);
  $('rv-form').addEventListener('submit', check);
  $('rv-show').addEventListener('click', solution);
  $('rv-all').addEventListener('click', () => { for (const c of TOPICS) $(`tp-${c.id}`).checked = true; });
  $('rv-none').addEventListener('click', () => { for (const c of TOPICS) $(`tp-${c.id}`).checked = false; });
}
if (typeof document !== 'undefined') init();
export { LESSONS };
