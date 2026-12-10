import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, gdModel, rateModel, pathModel, ripModel, gridModel, boundsText, failText, solutionText, fmt, vec } from '../site/visualizations/sparse-algorithms.js';
import { practiceProblem, PATH, RATE, RIP, PHASE, GD1, f1Min } from '../site/visualizations/ista-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/sparse-algorithms.html');
const js = read('visualizations/sparse-algorithms.js');
const text = s => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const num = v => String(v).replace(/-/g, '−');

test('every element id used by the controller exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const k of Object.keys(DEFAULTS)) if (!k.endsWith('seed')) ids.add(`${k}-value`);
  assert.ok(ids.size > 40, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
});

test('controls are labelled, defaults match the controller, and each widget has a Reset', () => {
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="(?:range|number)"[^>]*value="${v}"`), k);
  const gd = html.match(/<section class="lab-panel" id="solvers"[\s\S]*?<\/section>/)[0];
  assert.match(gd, /<div class="lab-actions"><button type="button" id="gd-step">Step<\/button><button type="button" id="gd-reset" data-reset>Reset<\/button><\/div>/);
  assert.match(gd, /<svg id="plot-gd" [^>]*role="img" aria-labelledby="plot-gd-t"><title id="plot-gd-t">[^<]+<\/title><\/svg>/);
  for (const sec of ['rates', 'iterates', 'rip', 'grid']) {
    const body = html.match(new RegExp(`<section class="lab-panel" id="${sec}"[\\s\\S]*?</section>`))[0];
    assert.match(body, /<div class="lab-actions"><button type="button" data-reset>Reset<\/button><\/div>/, sec);
    assert.match(body, /<svg id="plot-[a-z]+" [^>]*role="img" aria-labelledby="plot-[a-z]+-t"><title id="plot-[a-z]+-t">[^<]+<\/title><\/svg>/, sec);
    assert.doesNotMatch(body.match(/<div class="lab-controls">[\s\S]*?<\/div>/)[0], /<button/, `${sec}: no button inside the controls grid`);
  }
  assert.match(html, /<script src="\.\.\/assets\/reset\.js" defer><\/script>/);
});

test('the cost, the step μ, the threshold and the conventions are stated', () => {
  const page = text(html);
  assert.match(html, /<main class="lab-shell container" id="main" data-basis="syllabus-open-sources">/);
  assert.ok(page.includes('The cost is J(θ) = ½‖y − Xθ‖² + λ‖θ‖₁ with λ > 0; its smooth part is J_LS(θ) = ½‖y − Xθ‖². The step size is μ > 0.'));
  assert.ok(page.includes('Here μ is the step size; the coherence is always written μ(X).'));
  assert.ok(page.includes('Some references write y = Ax; this page keeps X and θ.'));
  assert.ok(page.includes('Some references write the step as 1/L, with L ≥ ‖X‖₂²; this page uses μ = 1/L.'));
  assert.ok(page.includes('θ⁽ᵏ⁾ = S_{μλ}(θ⁽ᵏ⁻¹⁾ + μXᵀ(y − Xθ⁽ᵏ⁻¹⁾)), 0 < μ ≤ 1/λ_max(XᵀX) = 1/‖X‖₂².'));
  assert.ok(page.includes('One LS gradient step, then an element-wise soft threshold.'));
  assert.ok(page.includes('one step gives S_λ(Xᵀy) from any starting point'));
  assert.ok(page.includes('J′ = 2J with λ′ = 2λ, the step 1/L on J′ is the step μ = 2/L on J, and the threshold λ′/L equals μλ'));
  assert.ok(page.includes('J(θ⁽ᵏ⁾) − J⋆ ≤ ‖θ⁽⁰⁾ − θ̂‖² / (2μk),'));
  assert.ok(page.includes('J(θ⁽ᵏ⁾) − J⋆ ≤ 2‖θ⁽⁰⁾ − θ̂‖² / (μ(k + 1)²),'));
  assert.ok(page.includes('t₂ = (1 + √5)/2 ≈ 1.618 and t₃ ≈ 2.194'));
  assert.ok(page.includes('≈ 0.2818 after the second'));
  // coherence always carries its matrix argument, μ(X); the bare μ is the step
  const coh = [...page.matchAll(/μ\(([A-Z][^)]*)\)/g)].map(m => m[1]);
  assert.ok(coh.length >= 2); assert.ok(coh.every(a => a === 'X'), coh.join());
  assert.ok(page.includes('for example δ_2s < √2 − 1 in one classical form; later work sharpens the constant'));
  assert.ok(page.includes('others include the null-space property'));
  assert.ok(page.includes('N ≳ s log(ℓ/s)'));
  assert.match(page, /X ∈ ℝ\^\{N×ℓ\}[^.]*N ≪ ℓ/);
  assert.ok(page.includes('θ₀ is the true vector and s = ‖θ₀‖₀'));
});

test('the iterative-solver section: the solver, gradient descent as Q = μXᵀ, and the Kalman comparison', () => {
  const sec = html.match(/<section class="lab-panel" id="solvers"[\s\S]*?<\/section>/)[0], t = text(sec);
  assert.ok(t.includes('x⁽ᵏ⁾ = x⁽ᵏ⁻¹⁾ + Q(y − Ax⁽ᵏ⁻¹⁾)'));
  assert.ok(t.includes('When Q sends no nonzero vector to 0, a fixed point therefore has a zero residual: y = Ax̄.'));
  assert.ok(t.includes('the iterative solver with A = X and Q = μXᵀ'));
  assert.ok(t.includes('bottom of the cup, new cup, repeat'));
  assert.match(sec, /href="\.\/kalman-predictor\.html"/);
  assert.match(sec, /Open source for this section: <a href="https:\/\/web\.stanford\.edu\/~boyd\/cvxbook\/"/);
});

test('the gradient-descent figure: defaults and the numbers quoted', () => {
  const page = text(html);
  assert.equal(DEFAULTS['gd-mu'], GD1.mu);
  assert.ok(page.includes(`The run starts at θ⁽⁰⁾ = ${GD1.start}`));
  assert.ok(page.includes(`f has its minimum at θ⋆ ≈ ${f1Min().toFixed(4).replace('-', '−')}`));
  assert.ok(page.includes(`where it equals ${GD1.curvMax}`));
  assert.ok(page.includes(`For μ ≤ 1/${GD1.curvMax} ≈ ${(1 / GD1.curvMax).toFixed(2)} the parabola lies on or above f`));
  const M = gdModel(DEFAULTS['gd-mu'], 0); assert.equal(M.above, true); assert.equal(gdModel(3, 0).above, false); assert.equal(gdModel(4, 0).above, false);
  assert.match(html, /<input id="gd-mu" type="range" min="0.25" max="4" step="0.25" value="1.5">/);
});

test('beyond least squares: logistic loss, restricted strong convexity and an open source', () => {
  const sec = html.match(/<section class="lab-panel" id="beyond"[\s\S]*?<\/section>/)[0], t = text(sec);
  assert.ok(t.includes('ℓ1-regularized logistic regression'));
  assert.ok(t.includes('restricted strong convexity'));
  assert.ok(t.includes('Convexity alone is not enough.'));
  assert.match(sec, /Open source for this section: <a href="https:\/\/hastie\.su\.domains\/StatLearnSparsity\/"/);
  assert.match(sec, /href="https:\/\/doi\.org\/10\.1214\/12-STS400"/);
});

test('the numbers quoted on the page agree with the engine', () => {
  const page = text(html), m = PATH.X.map(r => r.map(num).join(' ')).join('; ');
  assert.ok(page.includes(`X = [${m}] (3 × 2`), m);
  assert.ok(page.includes(`y = (${PATH.y.join(', ')})`)); assert.ok(page.includes(`θ⁽⁰⁾ = (${PATH.start.map(num).join(', ')})`));
  assert.ok(page.includes(`X is ${RATE.N} × ${RATE.l} with N(0, 1/N) entries, θ₀ has ${RATE.s} nonzeros`));
  assert.ok(page.includes(`e ~ N(0, ${RATE.sigma}²I)`)); assert.ok(page.includes(`run ${RATE.iters} iterations`)); assert.ok(page.includes(`${RATE.refIters} FISTA iterations`));
  assert.ok(page.includes(`N × ${RIP.l}) for each N from ${RIP.Ns[0]} to ${RIP.Ns.at(-1)}`));
  assert.ok(page.includes(`X is N × ${PHASE.l}`)); assert.ok(page.includes(`s from 1 to ${PHASE.ss.at(-1)}`)); assert.ok(page.includes(`‖θ̂ − θ₀‖ ≤ ${PHASE.success}‖θ₀‖`));
  // claims made about the default settings
  const R = rateModel(DEFAULTS['rt-lam'], DEFAULTS['rt-step'], DEFAULTS['rt-seed']);
  assert.equal(boundsText(R), 'both bounds hold at every k; ISTA monotone, FISTA not monotone');
  const P = pathModel(DEFAULTS['pa-lam'], DEFAULTS['pa-step'], 'ista', DEFAULTS['pa-k']);
  assert.equal(vec(P.thetaHat), `(${fmt((2.16 - 0.5) / 1.4)}, 0.000)`); assert.equal(DEFAULTS['pa-lam'], 0.5);
  const Q = ripModel(DEFAULTS['rp-s'], DEFAULTS['rp-t'], DEFAULTS['rp-seed'], DEFAULTS['rp-n']);
  assert.ok(page.includes('at the default s = 2 the sampled δ_2s stays above √2 − 1 at every N on the grid'));
  assert.equal(DEFAULTS['rp-s'], 2); assert.equal(failText(Q), 'all 19 grid values, N = 10 to 100');
  const G = gridModel(DEFAULTS['gr-trials'], DEFAULTS['gr-seed'], DEFAULTS['gr-s']);
  assert.ok(G.full > 0 && G.full < G.cells); assert.ok(G.firstN != null);
});

test('sources, refreshers and scope are stated neutrally', () => {
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /Open sources:<\/strong> <a href="https:\/\/hastie\.su\.domains\/StatLearnSparsity\/" rel="noopener noreferrer">/);
  assert.match(html, /<a href="https:\/\/web\.stanford\.edu\/~boyd\/cvxbook\/" rel="noopener noreferrer">/);
  assert.match(html, /N\. Parikh and S\. Boyd, “Proximal algorithms,”/); assert.match(html, /A\. Beck and M\. Teboulle, “A fast iterative shrinkage-thresholding algorithm/);
  assert.match(html, /href="\.\/sparse-greedy\.html"/);
  for (const slug of ['subgradients-proximal', 'eigenvalues-eigenvectors', 'iterative-shrinkage-ista', 'restricted-isometry-compressed-sensing'])
    assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`), slug);
  assert.match(html, /href="\.\/sparse-recovery\.html"/);
  assert.match(html, /<nav class="on-this-page" aria-label="On this page">(?:<a href="#[a-z]+">[^<]+<\/a>){2,}<\/nav>/);
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice solutions render and agree with the answers', () => {
  for (let s = 1; s < 120; s++) {
    const p = practiceProblem(s), sol = solutionText(p);
    assert.equal(sol.length, 3);
    assert.ok(sol[2].includes(`θ⁺ = (${p.answers.next.map(v => num(+v.toFixed(5))).join(', ')})`), sol[2]);
  }
});

test('the lesson is linked from the course pages', () => {
  assert.match(read('index.html'), /href="\.\/visualizations\/sparse-algorithms\.html"/);
  assert.match(read('study-guide.html'), /href="\.\/visualizations\/sparse-algorithms\.html"/);
  assert.doesNotMatch(read('index.html'), /id="sparse-algorithms-title">Algorithms and guarantees <span class="subtopic-badge">Coming/);
});

test('the least-squares misconception states the support-size guarantee and the shrinkage', () => {
  const mis = text(html.match(/<section class="lab-panel" aria-labelledby="mis-title">[\s\S]*?<\/section>/)[0]);
  assert.ok(mis.includes('Among the many least-squares fits, the ℓ1 penalty favors sparse ones (when ℓ > N some minimizer has at most N nonzeros), and it shrinks the coefficients it keeps, even with noiseless data.'));
});
