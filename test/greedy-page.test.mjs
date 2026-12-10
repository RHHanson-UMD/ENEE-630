import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, stepModel, pickText, stopText, setText, decayModel, trialModel, solutionText, fmt, MP_STEPS, designModel, pairText, toneModel, condText, picksText, MU_S3 } from '../site/visualizations/sparse-greedy.js';
import { sparsityLimit, DESIGN, TONES } from '../site/visualizations/coherence-engine.js';
import { practiceProblem, PRESETS, presetY } from '../site/visualizations/greedy-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/sparse-greedy.html');
const js = read('visualizations/sparse-greedy.js');
const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const text = s => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['st-k-value', 'st-eps-value', 'ds-n-value', 'cs-n-value', 'tr-n-value', 'dc-s-value']) ids.add(id);
  assert.ok(ids.size > 25, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled, defaults match the controller, and each widget has a Reset', () => {
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  const M = stepModel('trap', 'omp', DEFAULTS['st-k'], DEFAULTS['st-eps']);
  assert.match(html, new RegExp(`id="st-k" type="range" min="0" max="${M.K}"`));
  for (const [, k] of html.matchAll(/<option value="([a-z]+)"[^>]*>[^<]*<\/option>/g)) if (!['omp', 'mp'].includes(k)) assert.ok(PRESETS[k], k);
  for (const sec of ['steps', 'design', 'trials', 'decay']) {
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
  assert.ok(page.includes(`‖r⁽²⁾‖ ≈ ${omp2.st.rnorm.toFixed(3)}`));
  assert.ok(page.includes(`coherence μ(X) ≈ ${omp1.mu.toFixed(3)}, so ½(1 + 1/μ(X)) ≈ ${sparsityLimit(omp1.mu).toFixed(3)} < s = 2`));
  assert.ok(page.includes(`its μ(X) ≈ ${omp1.mu.toFixed(3)} gives ½(1 + 1/μ(X)) ≈ ${sparsityLimit(omp1.mu).toFixed(3)}, below s = 2`));
  assert.ok(sparsityLimit(omp1.mu) < omp1.s);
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
  assert.match(html, /<p class="convention-note"><strong>Conventions\.<\/strong>(?:(?!<\/p>)[\s\S])*this page uses X\[k\] = Σₙ x\[n\]e\^\{−j2πkn\/ℓ\}/);
  for (const id of ['guarantee', 'design', 'noisy']) {
    const body = html.match(new RegExp(`<section class="lab-panel" id="${id}"[\\s\\S]*?</section>`))[0];
    if (id === 'noisy') assert.match(body, /href="\.\/sparse-algorithms\.html"/);
    else assert.match(body, /href="https:\/\/en\.wikipedia\.org\/wiki\/[A-Za-z_]+" rel="noopener noreferrer">Wikipedia/, id);
  }
  // the coherence is always written with its argument
  const main = text(html.match(/<main[\s\S]*<\/main>/)[0]);
  assert.doesNotMatch(main.replace(/μ\((?:X|W̃\*)\)/g, ''), /μ/);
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

test('the guarantee section states the condition, links the l1 result and compares costs', () => {
  const body = text(html.match(/<section class="lab-panel" id="guarantee"[\s\S]*?<\/section>/)[0]);
  assert.ok(body.includes('If ‖θ₀‖₀ < ½(1 + 1/μ(X)), then every iteration of OMP selects a column in the support of θ₀, and OMP returns θ₀ after exactly s iterations'));
  assert.match(html, /<section class="lab-panel" id="guarantee"[\s\S]*?href="\.\/sparse-recovery\.html#spark"/);
  for (const cost of ['O(ℓ²N)', 'polynomial time', 'sNℓ']) assert.ok(body.includes(cost), cost);
});

test('the coherence figure readouts: Welch, Gaussian and partial DFT with ½(1 + 1/μ)', () => {
  assert.equal(pairText(0.05, sparsityLimit(0.05)), '0.050; 10.50');
  close(MU_S3, 0.2);
  const M = designModel(DEFAULTS['ds-n']);
  close(M.welch, Math.sqrt((64 - 16) / (16 * 63)));
  for (const k of ['welch', 'gauss', 'dft']) close(M[`${k}Limit`], 0.5 * (1 + 1 / M[k]));
  assert.throws(() => designModel(7), RangeError); assert.throws(() => designModel(49), RangeError);
  assert.match(html, new RegExp(`id="ds-n" type="range" min="${DESIGN.nMin}" max="${DESIGN.nMax}"`));
  assert.ok(text(html).includes(`${(64 * 63) / 2} column pairs`));
});

test('the numbers quoted for the three-tone example agree with the engine', () => {
  const page = text(html), R16 = toneModel(16), R42 = toneModel(42), R8 = toneModel(8);
  const tones = TONES.map(t => `θ₀[${t.k}] = ${String(t.a).replace('-', '−')}`);
  assert.ok(page.includes(`three tones ${tones[0]}, ${tones[1]} and ${tones[2]} and every other bin 0`));
  assert.ok(page.includes(`At N = 16, μ(W̃*) ≈ ${R16.mu.toFixed(3)} and ½(1 + 1/μ(W̃*)) ≈ ${R16.limit.toFixed(2)}, below 3`));
  assert.ok(page.includes(`OMP still selects bins ${R16.got[0]}, ${R16.got[1]} and ${R16.got[2]} in three iterations`));
  assert.ok(R16.exact && !R16.covered);
  for (let N = 42; N <= 48; N++) assert.ok(toneModel(N).covered, `${N}`);
  assert.ok(!toneModel(41).covered);
  assert.ok(page.includes(`holds for every N from 42 to 48; at N = 42, μ(W̃*) ≈ ${R42.mu.toFixed(3)} and ½(1 + 1/μ(W̃*)) ≈ ${R42.limit.toFixed(2)}`));
  assert.ok(!R8.exact);
  assert.ok(page.includes(`its third pick is bin ${R8.run.support[2]}`));
  assert.ok(page.includes(`OMP finds all three tones from N = 16 samples although ½(1 + 1/μ(W̃*)) ≈ ${R16.limit.toFixed(2)}`));
  assert.equal(condText(R16), `fails: ${R16.limit.toFixed(2)} ≤ 3`);
  assert.equal(condText(R42), `holds: 3 < ${R42.limit.toFixed(2)}`);
  assert.equal(picksText(R16), `${R16.run.support.join(', ')}: the support of θ₀`);
  assert.match(picksText(R8), /not the support of θ₀$/);
});

test('OMP is presented first, in five steps, with MP as the variant without the refit', () => {
  const body = html.match(/<section class="lab-panel" id="algorithms"[\s\S]*?<\/section>/)[0];
  assert.ok(body.indexOf('Orthogonal matching pursuit (OMP)') < body.indexOf('Matching pursuit (MP): the cheaper variant without the refit'));
  const steps = body.match(/<h3 class="ld-h3">Orthogonal matching pursuit \(OMP\)<\/h3>[\s\S]*?<ol>([\s\S]*?)<\/ol>/)[1];
  assert.equal((steps.match(/<li>/g) ?? []).length, 5);
  assert.ok(text(body).includes('S⁽⁰⁾ = ∅, θ̂⁽⁰⁾ = 0 and r⁽⁰⁾ = y'));
  assert.ok(text(body).includes('cⱼ = |xⱼᵀr⁽ᵏ⁻¹⁾|'));
  assert.ok(text(body).includes('a_{jₖ} = x_{jₖ}ᵀr⁽ᵏ⁻¹⁾'));
});
