import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, rateModel, pathModel, ripModel, gridModel, boundsText, failText, solutionText, fmt, vec } from '../site/visualizations/sparse-algorithms.js';
import { practiceProblem, PATH, RATE, RIP, PHASE } from '../site/visualizations/ista-engine.js';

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
  for (const sec of ['rates', 'iterates', 'rip', 'grid']) {
    const body = html.match(new RegExp(`<section class="lab-panel" id="${sec}"[\\s\\S]*?</section>`))[0];
    assert.match(body, /<div class="lab-actions"><button type="button" data-reset>Reset<\/button><\/div>/, sec);
    assert.match(body, /<svg id="plot-[a-z]+" [^>]*role="img" aria-labelledby="plot-[a-z]+-t"><title id="plot-[a-z]+-t">[^<]+<\/title><\/svg>/, sec);
    assert.doesNotMatch(body.match(/<div class="lab-controls">[\s\S]*?<\/div>/)[0], /<button/, `${sec}: no button inside the controls grid`);
  }
  assert.match(html, /<script src="\.\.\/assets\/reset\.js" defer><\/script>/);
});

test('the cost, the threshold and the conventions are stated with no ½', () => {
  const page = text(html);
  assert.match(html, /<main class="lab-shell container" id="main" data-basis="syllabus-open-sources">/);
  assert.ok(page.includes('J(θ) = ‖y − Xθ‖² + λ‖θ‖₁ with λ > 0 and no factor ½'));
  assert.ok(page.includes('Some references (LASSO) put ½ in front of the squared error and get threshold λ; this page uses no ½.'));
  assert.ok(page.includes('Some references write y = Ax; this page keeps X and θ.'));
  assert.ok(page.includes('θ⁽ᵏ⁺¹⁾ = S_{λ/L}(θ⁽ᵏ⁾ + (2/L)Xᵀ(y − Xθ⁽ᵏ⁾)), threshold λ/L; with the smallest choice L = 2‖X‖₂² the threshold is λ/(2‖X‖₂²).'));
  assert.ok(page.includes('one step gives S_{λ/2}(Xᵀy) from any starting point'));
  assert.ok(page.includes('J(θ⁽ᵏ⁾) − J⋆ ≤ L‖θ⁽⁰⁾ − θ̂‖² / (2k).'));
  assert.ok(page.includes('J(θ⁽ᵏ⁾) − J⋆ ≤ 2L‖θ⁽⁰⁾ − θ̂‖² / (k + 1)².'));
  assert.ok(page.includes('for example δ_2s < √2 − 1 in one classical form; later work sharpens the constant'));
  assert.ok(page.includes('N ≳ s log(ℓ/s)'));
  assert.match(page, /X ∈ ℝ\^\{N×ℓ\}[^.]*N ≪ ℓ/);
  assert.ok(page.includes('θ₀ is the true vector and s = ‖θ₀‖₀'));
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
  assert.equal(vec(P.thetaHat), `(${fmt((2.16 - 0.5) / 1.4)}, 0.000)`);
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
