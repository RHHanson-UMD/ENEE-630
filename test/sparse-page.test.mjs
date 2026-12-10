import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, X3, THETA3, solutionText, angleFromIndex } from '../site/visualizations/sparse-recovery.js';
import { matVec, basisPursuit, practiceProblem, MATRIX_PRESETS, parseMatrix } from '../site/visualizations/sparse-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/sparse-recovery.html');
const js = read('visualizations/sparse-recovery.js');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['sk-value', 'ssig-value', 'slam-value', 'nd-value', 'ga-value', 'gy-value', 'gr-value', 'rn-value', 'rl-value']) ids.add(id);
  assert.ok(ids.size > 50, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled and slider defaults match the controller', () => {
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  for (const [, k] of html.matchAll(/data-matrix="([^"]+)"/g)) assert.ok(MATRIX_PRESETS[k], k);
  assert.deepEqual(parseMatrix(html.match(/<textarea id="mx"[^>]*>([^<]*)<\/textarea>/)[1]), parseMatrix(MATRIX_PRESETS.mixed.text));
});

test('the 3-D example recovers its 1-sparse vector; the 2-D directions give a unique ℓ1 point on an axis', () => {
  const y = matVec(X3, THETA3), bp = basisPursuit(X3, y);
  bp.theta.forEach((v, i) => assert.ok(Math.abs(v - THETA3[i]) < 1e-9));
  const angles = Array.from({ length: 72 }, (_, i) => angleFromIndex(i));
  assert.equal(new Set(angles).size, 72); assert.equal(angles[0], 5); assert.equal(angles[71], 85); assert.equal(angleFromIndex(DEFAULTS.ga), 62);
  for (const a of angles) {
    assert.ok(a <= 40 || a >= 50, a);
    const x = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)], th = basisPursuit([x], [1]).theta;
    assert.equal(th.filter(v => Math.abs(v) > 1e-12).length, 1, a);
  }
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /<em>with no factor ½<\/em>, so its threshold is λ\/2/);
  assert.match(html, /This page uses ‖y − Xθ‖² \+ λ‖θ‖₁, so the threshold is λ\/2/);
  assert.match(html, /s = ‖θ₀‖₀ &lt; ½\(1 \+ 1\/μ\)/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open sources:<\/strong> <a href="https:\/\/ocw\.mit\.edu\/courses\/18-065-[^"]+" rel="noopener noreferrer">/);
  assert.match(html, /href="https:\/\/rhhanson-umd\.github\.io\/math\/least-squares\/"/);
  assert.match(html, /href="https:\/\/rhhanson-umd\.github\.io\/math\/convexity\/"/);
  assert.match(html, /sufficient, not necessary/);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice solutions render and agree with the answers', () => {
  for (let s = 1; s < 120; s++) {
    const p = practiceProblem(s), sol = solutionText(p);
    assert.equal(sol.length, 3);
    assert.ok(sol[2].includes(`${p.answers.support} of 5`), sol[2]);
    assert.ok(sol[0].endsWith(`${(Math.abs(p.answers.ridge) < 5e-5 ? 0 : p.answers.ridge).toFixed(4).replace('-', '−')}.`), sol[0]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/sparse-recovery\.html"/);
  assert.match(read('study-guide.html'), /href="\.\/visualizations\/sparse-recovery\.html"/);
});

test('the noisy formulations: BPDN, LASSO and ℓ1-LS, their equivalence and the general stability statement', () => {
  const body = html.match(/<h3 class="ld-h3" id="noisy">[\s\S]*?<\/section>/)[0];
  const t = body.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
  for (const f of ['Minimize ‖θ‖₁ subject to ‖y − Xθ‖ ≤ δ', 'Minimize ‖y − Xθ‖² subject to ‖θ‖₁ ≤ ρ', 'Minimize ‖y − Xθ‖² + λ‖θ‖₁']) assert.ok(t.includes(f), f);
  assert.match(t, /equivalent reformulations/);
  assert.match(t, /ℓ1-LS is the Lagrangian form/);
  assert.match(t, /‖e‖ ≤ ε gives a BPDN estimate[^.]*‖θ̂ − θ₀‖ = O\(ε\)/);
  assert.match(t, /Section 2 shows/);
  assert.match(body, /href="\.\/sparse-greedy\.html#design"/);
  assert.match(body, /href="\.\/sparse-algorithms\.html"/);
  assert.match(body, /href="https:\/\/hastie\.su\.domains\/StatLearnSparsity\/"/);
  assert.match(html, /<nav class="on-this-page"[^>]*>[\s\S]*?<a href="#noisy">With noise<\/a>/);
});
