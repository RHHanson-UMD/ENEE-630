import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as W from '../site/visualizations/wiener-engine.js';
import {DEFAULTS, PRESETS} from '../site/visualizations/wiener-error-surface.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/wiener-error-surface.html');
const js = read('visualizations/wiener-error-surface.js');
const text = html.replace(/<[^>]+>/g, '');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const id of ['alpha', 'beta', 'noise', 'tap0', 'tap1']) ids.add(`${id}-value`);
  assert.ok(ids.size > 25, `found ${ids.size} ids`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const k of ['alpha', 'beta', 'noise', 'tap0', 'tap1', 'seed']) assert.match(html, new RegExp(`id="${k}"[^>]*value="${DEFAULTS[k]}"`), k);
});

test('presets exist on both sides, are reachable by the sliders, and avoid the restricted values', () => {
  const keys = [...html.matchAll(/data-(?:preset|load)="([^"]+)"/g)].map(m => m[1]);
  for (const k of keys) assert.ok(k in PRESETS, k);
  for (const k of Object.keys(PRESETS)) assert.ok(keys.includes(k), k);
  const onGrid = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-9;
  for (const p of [DEFAULTS, ...Object.values(PRESETS)]) {
    const m = W.model(p);
    assert.ok(onGrid(p.alpha, 0.05) && onGrid(p.beta, 0.05) && onGrid(p.noise, 0.04), JSON.stringify(p));
    for (const v of [p.alpha, p.beta, p.noise]) assert.ok(![0.8458, 0.9458, 0.27, 0.1].includes(Math.abs(v)), String(v));
    assert.ok(!(Math.abs(m.R[0][0] - 1.1) < 1e-9 && Math.abs(m.R[0][1] - 0.5) < 1e-9));
  }
  // The noise slider grid (multiples of 0.04) cannot land on 0.1 or 0.27.
  for (const v of [0.1, 0.27]) assert.ok(!onGrid(v, 0.04));
  // The exact-inverse preset really is exact: a_o = (1, −β), J_min = 0.
  const c = W.model(PRESETS.clean);
  assert.ok(Math.abs(c.aOpt[0] - 1) < 1e-12 && Math.abs(c.aOpt[1] + PRESETS.clean.beta) < 1e-12 && Math.abs(c.Jmin) < 1e-12);
  // The narrow-valley preset has a much larger eigenvalue spread than the default.
  const spread = p => { const m = W.model(p); return m.eig.values[0] / m.eig.values[1]; };
  assert.ok(spread(PRESETS.valley) > 10 * spread(PRESETS.base));
});

test('sources, conventions and publication boundaries', () => {
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_|[A-Z]:\\\\/i);
  assert.match(html, /ORIGINAL SYNTHETIC EXAMPLE/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /original animation of the error-performance surface idea in \[HAY\]\./);
  assert.match(html, /R a\* = p, which is the same as Rᵀa = p\*/);
  assert.match(html, /d\[n\] = α d\[n−1\] \+ v\[n\], that is A\(z\) = 1 − αz⁻¹; see also the <a href="\.\/ar-spectral-estimation\.html">/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1); assert.match(notes[0], /[Tt]his page uses/i);
  for (const s of ['A(z) = 1 +', 'r[k] = E', 'R a* = p', 'Rᵀa = p*']) assert.ok(notes[0].includes(s), s);
  const routes = ['Route 1: complete the square', 'Route 2: differentiate with respect to the conjugate taps', 'Route 3: a table of complex gradients'].map(s => html.indexOf(s));
  assert.ok(routes[0] > 0 && routes[0] < routes[1] && routes[1] < routes[2]);
  assert.doesNotMatch(text, /the course|this course|the instructor|in class|lecture|slides|syllabus|course convention/i);
  assert.match(html, /href="https:\/\/rhhanson-umd\.github\.io\/ENEE-620\/visualizations\/mmse-orthogonality\.html"/);
  assert.match(html, /href="\.\/prediction\.html"/); assert.match(html, /href="\.\/levinson-durbin\.html"/);
  assert.match(html, /not an official UMD course website/);
  assert.match(html, /href="https:\/\/ocw\.mit\.edu\/courses\/6-011-introduction-to-communication-control-and-signal-processing-spring-2010\/resources\/mit6_011s10_chap11\/"/);
  // Avoid-list material stays off the page.
  assert.doesNotMatch(text, /MIMO|2\s*×\s*3|smoother|non-causal|P_xx|matrix inversion lemma|complex exponential/i);
  assert.doesNotMatch(text, /0\.8458|0\.9458|\b0\.27\b|1\.1, 0\.5/);
  assert.doesNotMatch(text, /homework|\bHW\s*\d|recitation|\bexams?\b|course staff|discrepanc/i);
  assert.match(read('index.html'), /href="\.\/visualizations\/wiener-error-surface\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/wiener-error-surface\.html"/);
});

test('numbers printed in the worked examples match the engine', () => {
  // Example 1 (hand-sized): R = [[2,1],[1,2]], p = [1,1], σ_d² = 1 → a_o = (1/3, 1/3), J_min = 1/3.
  const a = [(2 * 1 - 1 * 1) / 3, (2 * 1 - 1 * 1) / 3];
  assert.ok(Math.abs(a[0] - 1 / 3) < 1e-15 && Math.abs(1 - (a[0] + a[1]) - 1 / 3) < 1e-15);
  assert.match(html, /a<sub>o<\/sub> = \(1\/3, 1\/3\),  J<sub>min<\/sub> = 1 − \(1\/3 \+ 1\/3\) = 1\/3/);
  // Example 2: the default model.
  const m = W.model(PRESETS.base), f = v => v.toFixed(4);
  assert.equal(m.sd2, 1.5625);
  assert.deepEqual([m.R[0][0], m.R[0][1], m.p[0], m.p[1], m.aOpt[0], m.aOpt[1], m.Jmin, W.outputPower(m, m.aOpt)].map(f),
    ['1.3401', '0.3000', '1.2601', '0.7560', '0.8569', '0.3723', '0.2012', '1.3613']);
  assert.match(html, /R ≈ \[\[1\.3401, 0\.3000\], \[0\.3000, 1\.3401\]\],  p ≈ \[1\.2601, 0\.7560\],  a<sub>o<\/sub> ≈ \(0\.8569, 0\.3723\),  J<sub>min<\/sub> ≈ 0\.2012,  Var\(d̂<sub>opt<\/sub>\) ≈ 1\.3613/);
  assert.equal(Math.round(100 * m.Jmin / m.sd2), 13); assert.match(html, /about 13% of the desired power/);
  assert.deepEqual(m.eig.values.map(f), ['1.6401', '1.0401']); assert.match(html, /eigenvalues of R are 1\.6401 and 1\.0401/);
  // Example 3: exact inverse.
  const c = W.model(PRESETS.clean);
  assert.ok(Math.abs(c.Jmin) < 1e-12); assert.match(html, /a<sub>o<\/sub> = \(1, −β\) and J<sub>min<\/sub> = 0/);
  // Misconception: more noise shrinks the taps.
  const n = W.model(PRESETS.noisy);
  assert.ok(Math.hypot(...n.aOpt) < Math.hypot(...m.aOpt));
});
