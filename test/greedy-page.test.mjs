import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, stepModel, pickText, stopText, setText, decayModel, trialModel, solutionText, fmt, MP_STEPS } from '../site/visualizations/sparse-greedy.js';
import { practiceProblem, PRESETS, presetY } from '../site/visualizations/greedy-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/sparse-greedy.html');
const js = read('visualizations/sparse-greedy.js');
const text = s => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['st-k-value', 'st-eps-value', 'tr-n-value', 'dc-s-value']) ids.add(id);
  assert.ok(ids.size > 25, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled, defaults match the controller, and each widget has a Reset', () => {
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  const M = stepModel('trap', 'omp', DEFAULTS['st-k'], DEFAULTS['st-eps']);
  assert.match(html, new RegExp(`id="st-k" type="range" min="0" max="${M.K}"`));
  for (const [, k] of html.matchAll(/<option value="([a-z]+)"[^>]*>[^<]*<\/option>/g)) if (!['omp', 'mp'].includes(k)) assert.ok(PRESETS[k], k);
  for (const sec of ['steps', 'trials', 'decay']) {
    const body = html.match(new RegExp(`<section class="lab-panel" id="${sec}"[\\s\\S]*?</section>`))[0];
    assert.match(body, /<div class="lab-actions"><button type="button" data-reset>Reset<\/button><\/div>/, sec);
  }
  assert.match(html, /<script src="\.\.\/assets\/reset\.js" defer><\/script>/);
});

test('the numbers quoted for the coherent example agree with the engine', () => {
  const page = text(html), y = presetY(PRESETS.trap);
  assert.ok(page.includes(`y = (${y.map(v => +v.toFixed(2)).join(', ')})`));
  const omp1 = stepModel('trap', 'omp', 1, -2), omp2 = stepModel('trap', 'omp', 2, -2), omp3 = stepModel('trap', 'omp', 3, -2);
  assert.ok(page.includes(`x₄ᵀy = 25/√369 ≈ ${omp1.st.corr[3].toFixed(3)}`));
  assert.ok(page.includes(`‖r₂‖ ≈ ${omp2.st.rnorm.toFixed(3)}`));
  assert.ok(page.includes(`μ ≈ ${omp1.mu.toFixed(3)}`));
  assert.equal(pickText(omp1), 'column 4, not in the support of θ₀');
  assert.equal(setText(omp3.st.support), '{1, 2, 4}');
  assert.equal(fmt(omp3.st.rnorm, 4), '0.0000');
  const mp = stepModel('trap', 'mp', MP_STEPS, -2);
  const seq = mp.run.steps.slice(2, 7).map(s => s.pick + 1).join(', ');
  assert.ok(page.includes(`selects columns ${seq}, …`), seq);
  assert.equal(pickText(stepModel('trap', 'mp', 4, -2)), 'column 1, selected again');
  assert.equal(stopText(stepModel('trap', 'omp', 0, -2)), 'known s = 2: 2; ε: 3');
});

test('trial and decay readouts are well formed at the defaults', () => {
  const T = trialModel(DEFAULTS['tr-n'], DEFAULTS['tr-seed']);
  assert.equal(T.curve.length, 10); assert.ok(T.omp >= 1 && T.mp >= 1);
  const D = decayModel(DEFAULTS['dc-s'], DEFAULTS['dc-seed']);
  assert.equal(D.mp.length, 31); assert.ok(D.ompExact); assert.equal(D.ompStop, DEFAULTS['dc-s']);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /<main class="lab-shell container" id="main" data-basis="syllabus-open-sources">/);
  assert.match(html, /Some references write y = Ax; this page keeps X and θ\./);
  assert.match(html, /X ∈ ℝ\^\{N×ℓ\}[^<]*N ≪ ℓ/);
  assert.match(html, /s = ‖θ₀‖₀[^.]*quasi-norm/);
  assert.match(html, /href="\.\/sparse-recovery\.html#spark"/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open sources:<\/strong> <a href="https:\/\/hastie\.su\.domains\/StatLearnSparsity\/" rel="noopener noreferrer">/);
  for (const slug of ['least-squares', 'orthogonal-projection', 'orthogonal-matching-pursuit', 'restricted-isometry-compressed-sensing'])
    assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`), slug);
  assert.match(html, /href="\.\.\/index\.html#sparse-algorithms"/);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice solutions render and agree with the answers', () => {
  for (let s = 1; s < 120; s++) {
    const p = practiceProblem(s), sol = solutionText(p);
    assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(`is column ${p.answers.column}.`), sol[0]);
    assert.ok(sol[2].endsWith(`${fmt(p.answers.rnorm, 4)}.`), sol[2]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/sparse-greedy\.html"/);
  assert.match(read('study-guide.html'), /href="\.\/visualizations\/sparse-greedy\.html"/);
  assert.doesNotMatch(read('index.html'), /id="greedy-sparse-title">Greedy methods <span class="subtopic-badge">Coming/);
});
