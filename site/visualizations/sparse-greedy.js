// Controller for the greedy sparse-recovery lesson. All mathematics lives in greedy-engine.js and coherence-engine.js.
import {
  greedy, correlations, argmaxAbs, selectedCorrelation, thresholdStep, PRESETS, presetY, supportOf, coherence,
  trialMatrix, supportTrials, residualDecay, practiceProblem, problemText, solutionText, grade, PRACTICE_FIELDS,
} from './greedy-engine.js';
import { coherenceCurve, sparsityLimit, toneRecovery, DESIGN, TONES } from './coherence-engine.js';

export { solutionText, problemText };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { 'st-k': 1, 'st-eps': -2, 'ds-n': 16, 'cs-n': 16, 'tr-n': 20, 'tr-seed': 3, 'dc-s': 4, 'dc-seed': 2 };
/** Iteration caps: MP in the step-through, both methods in the decay plot. */
export const MP_STEPS = 12, DECAY_ITERS = 30, TRIALS = 20, TRIAL_SMAX = 10;
/** Notation used in generated labels, kept in one place. */
export const SYM = { theta: 'θ', est: 'θ̂', resid: 'r', col: j => `x${String(j).split('').map(d => '₀₁₂₃₄₅₆₇₈₉'[d]).join('')}` };

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const vec = (v, d = 2) => `(${v.map(x => fmt(x, d)).join(', ')})`;
export const setText = S => (S.length ? `{${S.map(j => j + 1).sort((a, b) => a - b).join(', ')}}` : '∅');
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** Label scale. On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const fs = () => 1;
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', text: css('--ink') || '#eef', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c' });
/** Drawing width of a figure: 1040 units on wide screens; on narrow screens its rendered width in CSS pixels. */
const width = id => (narrow() ? Math.max(260, Math.round($(id).getBoundingClientRect().width) || 320) : 1040);
/** Column ticks: every column up to 8, otherwise every second (every third on narrow screens). */
const colTicks = l => Array.from({ length: l }, (_, j) => j + 1).filter(j => l <= 8 || (j - 1) % (narrow() ? 3 : 2) === 0);
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, ytext = v => fmt(v, Number.isInteger(v) ? 0 : 1), l = 54, b = narrow() ? 36 : 38 }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const r = 14, t = 14, px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), c = C(), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: py(Math.max(y0, Math.min(0, y1))), y2: py(Math.max(y0, Math.min(0, y1))), stroke: c.line, 'stroke-width': 1.2 }));
  for (const v of xticks ?? [x0, (x0 + x1) / 2, x1]) g.append(el('text', { x: px(v), y: H - b + 16 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, fmt(v, Number.isInteger(v) ? 0 : 1)));
  for (const v of yticks ?? [y0, (y0 + y1) / 2, y1]) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, ytext(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g);
  return { g, px, py, c };
}
const seedOf = id => {
  const v = Number($(id).value);
  if ($(id).value.trim() === '' || !Number.isInteger(v) || v < 0 || v > 4294967295) throw new RangeError('The seed must be a whole number from 0 to 4294967295.');
  return v;
};

// ---------------------------------------------------------------- 2. step through

/** Everything the step-through shows for a preset, method, iteration k and threshold exponent t. */
export function stepModel(presetKey, method, k, t) {
  const P = PRESETS[presetKey], y = presetY(P), run = greedy(P.X, y, { method, maxIter: method === 'mp' ? MP_STEPS : undefined });
  const K = run.steps.length - 1, kk = Math.max(0, Math.min(K, k)), st = run.steps[kk], want = supportOf(P.theta0), s = want.length;
  const ny = Math.hypot(...y), eps = 10 ** t * ny, corr = correlations(P.X, st.r);
  const next = argmaxAbs(corr, method === 'omp' ? new Set(st.support) : new Set());
  return { P, y, run, K, k: kk, st, want, s, eps, corr, next: Math.abs(corr[next] ?? 0) > 1e-12 * ny ? next : -1,
    orth: selectedCorrelation(P.X, st), mu: coherence(P.X).mu, stopS: Math.min(s, K), stopEps: thresholdStep(run.steps, eps),
    cap: method === 'mp' ? MP_STEPS : K };
}
export const pickText = M => (M.k === 0 ? '— (no iteration yet)'
  : `column ${M.st.pick + 1}${M.st.reselect ? ', selected again' : ''}${M.want.includes(M.st.pick) ? '' : ', not in the support of θ₀'}`);
export const stopText = M => `known s = ${M.s}: ${M.stopS}; ε: ${M.stopEps == null ? `not within ${M.cap}` : M.stopEps}`;

let lastSteps = null;
function syncStepSlider() {
  const P = $('st-preset').value, m = $('st-method').value, key = `${P}|${m}`;
  if (key === lastSteps) return;
  lastSteps = key;
  const M = stepModel(P, m, 0, Number($('st-eps').value));
  $('st-k').max = String(M.K);
  if (Number($('st-k').value) > M.K) $('st-k').value = String(M.K);
}
function updateSteps() {
  syncStepSlider();
  const t = Number($('st-eps').value);
  $('st-k-value').textContent = $('st-k').value; $('st-eps-value').textContent = minus($('st-eps').value);
  let M; try { M = stepModel($('st-preset').value, $('st-method').value, Number($('st-k').value), t); $('st-error').textContent = ''; }
  catch (e) { $('st-error').textContent = e.message; return; }
  $('st-pick').textContent = pickText(M);
  $('st-support').textContent = setText(M.st.support);
  $('st-rnorm').textContent = fmt(M.st.rnorm, 4);
  $('st-orth').textContent = fmt(M.orth, 4);
  $('st-mu').textContent = fmt(M.mu, 3);
  $('st-stop').textContent = stopText(M);
  $('st-theta').textContent = vec(M.st.theta, 2);
  const l = M.P.X[0].length, N = M.P.X.length, W = width('plot-corr');
  // correlation bars
  const top = Math.max(0.5, ...correlations(M.P.X, M.y).map(Math.abs)) * 1.1;
  const F = frame($('plot-corr'), W, 300, { x0: 0.4, x1: l + 0.6, y0: 0, y1: top, xlabel: 'column j', ylabel: `|xⱼᵀ${SYM.resid}⁽ᵏ⁾|`, xticks: colTicks(l), yticks: [0, +(top / 2).toFixed(1), +top.toFixed(1)], b: 46 });
  const bw = Math.min(46, (F.px(1.8) - F.px(1)));
  M.corr.forEach((v, j) => {
    const sel = M.st.support.includes(j), h = Math.max(0, F.py(0) - F.py(Math.abs(v)));
    F.g.append(el('rect', { x: F.px(j + 1) - bw / 2, y: F.py(Math.abs(v)), width: bw, height: h, fill: sel ? F.c.b : F.c.a, opacity: 0.88 }));
    if (j === M.next) F.g.append(el('rect', { x: F.px(j + 1) - bw / 2 - 3, y: F.py(Math.abs(v)) - 3, width: bw + 6, height: h + 3, fill: 'none', stroke: F.c.text, 'stroke-width': 2.2 }));
  });
  for (const j of M.want) { const x = F.px(j + 1), y0 = F.py(0) + 30 * fs(); F.g.append(el('path', { d: `M${x},${y0 - 7}L${x + 6},${y0 + 4}L${x - 6},${y0 + 4}Z`, fill: F.c.text })); }
  // coefficients
  const ct = Math.max(1, ...M.P.theta0.map(Math.abs), ...M.st.theta.map(Math.abs)) * 1.15;
  const G = frame($('plot-coef'), W, 280, { x0: 0.4, x1: l + 0.6, y0: -ct, y1: ct, xlabel: 'j', xticks: colTicks(l), yticks: [-Math.round(ct), 0, Math.round(ct)] });
  M.P.theta0.forEach((v, j) => { if (v === 0) return; G.g.append(el('line', { x1: G.px(j + 1), x2: G.px(j + 1), y1: G.py(0), y2: G.py(v), stroke: G.c.text, 'stroke-width': 2 })); G.g.append(el('circle', { cx: G.px(j + 1), cy: G.py(v), r: 4.5 * Math.min(fs(), 1.2), fill: G.c.text })); });
  M.st.theta.forEach((v, j) => { const x = G.px(j + 1.18), y = G.py(v), s = 6 * Math.min(fs(), 1.2); G.g.append(el('path', { d: `M${x},${y - s}L${x + s},${y}L${x},${y + s}L${x - s},${y}Z`, fill: G.c.a })); });
  // matrix table
  const rows = M.P.X.map((row, i) => [...row.map(v => fmt(v, 3)), fmt(M.y[i], 3)]);
  const head = [...Array.from({ length: l }, (_, j) => SYM.col(j + 1)), 'y'];
  const tr = (cells, tag) => { const r = document.createElement('tr'); cells.forEach(c => { const d = document.createElement(tag); if (tag === 'th') d.scope = 'col'; d.textContent = c; r.append(d); }); return r; };
  const th0 = document.createElement('tr'); [...M.P.theta0.map(v => fmt(v, 2)), ''].forEach((c, j) => { const d = document.createElement('td'); d.textContent = c; if (j < l && M.P.theta0[j] !== 0) d.className = 'ok'; th0.append(d); });
  $('st-table').replaceChildren(tr(head, 'th'), ...rows.map(r => tr(r, 'td')), th0);
  $('st-caption').textContent = `X (${N} × ${l}, unit-norm columns) and y; last row: θ₀ (s = ${M.s})`;
}

// ---------------------------------------------------------------- 5. designing X with small coherence

/** The coherence curves for ℓ = 64, computed once (they do not depend on any control). */
let curveCache = null;
export const designCurve = () => (curveCache ??= coherenceCurve());
/** Readouts at N: each coherence with its sparsity limit ½(1 + 1/μ). */
export function designModel(N) {
  const p = designCurve().find(q => q.N === N);
  if (!p) throw new RangeError(`N must be a whole number from ${DESIGN.nMin} to ${DESIGN.nMax}.`);
  return { ...p, welchLimit: sparsityLimit(p.welch), gaussLimit: sparsityLimit(p.gauss), dftLimit: sparsityLimit(p.dft) };
}
export const pairText = (mu, lim) => `${fmt(mu, 3)}; ${fmt(lim, 2)}`;
/** Coherence of 0.2 = 1/(2·3 − 1): below it the condition covers s = 3. */
export const MU_S3 = 1 / (2 * 3 - 1);
function updateDesign() {
  $('ds-n-value').textContent = $('ds-n').value;
  let M; try { M = designModel(Number($('ds-n').value)); $('ds-error').textContent = ''; } catch (e) { $('ds-error').textContent = e.message; return; }
  $('ds-welch').textContent = pairText(M.welch, M.welchLimit);
  $('ds-gauss').textContent = pairText(M.gauss, M.gaussLimit);
  $('ds-dft').textContent = pairText(M.dft, M.dftLimit);
  const C0 = designCurve(), W = width('plot-design');
  const { g, px, py, c } = frame($('plot-design'), W, 300, { x0: DESIGN.nMin, x1: DESIGN.nMax, y0: 0, y1: 1, xlabel: 'rows N', ylabel: 'coherence', xticks: [8, 16, 24, 32, 40, 48], yticks: [0, 0.2, 0.5, 1], ytext: v => fmt(v, v === 0 || v === 1 ? 0 : 1) });
  g.append(el('line', { x1: px(DESIGN.nMin), x2: px(DESIGN.nMax), y1: py(MU_S3), y2: py(MU_S3), stroke: c.ink, 'stroke-width': 1.4, 'stroke-dasharray': '6 5' }));
  g.append(el('line', { x1: px(M.N), x2: px(M.N), y1: py(0), y2: py(1), stroke: c.text, 'stroke-width': 1.2, opacity: 0.55 }));
  const path = key => C0.map((q, i) => `${i ? 'L' : 'M'}${px(q.N).toFixed(1)},${py(q[key]).toFixed(1)}`).join('');
  g.append(el('path', { d: path('welch'), fill: 'none', stroke: c.text, 'stroke-width': 1.4 }));
  for (const [key, col] of [['gauss', c.a], ['dft', c.b]]) {
    g.append(el('path', { d: path(key), fill: 'none', stroke: col, 'stroke-width': 2.2 }));
    g.append(el('circle', { cx: px(M.N), cy: py(M[key]), r: 5, fill: col }));
  }
}

/** The three-tone example at N kept samples. */
export function toneModel(N) { return toneRecovery(N); }
export const condText = R => (R.covered ? `holds: 3 < ${fmt(R.limit, 2)}` : `fails: ${fmt(R.limit, 2)} ≤ 3`);
export const picksText = R => `${R.run.support.join(', ')}${R.exact ? ': the support of θ₀' : ': not the support of θ₀'}`;
function updateTones() {
  $('cs-n-value').textContent = $('cs-n').value;
  let R; try { R = toneModel(Number($('cs-n').value)); $('cs-error').textContent = ''; } catch (e) { $('cs-error').textContent = e.message; return; }
  $('cs-mu').textContent = pairText(R.mu, R.limit);
  $('cs-cond').textContent = condText(R);
  $('cs-picks').textContent = picksText(R);
  $('cs-err').textContent = R.err < 5e-10 ? '0 (to rounding)' : fmt(R.err, 3);
  const l = DESIGN.l, W = width('plot-tones');
  const { g, px, py, c } = frame($('plot-tones'), W, 280, { x0: -1, x1: l, y0: 0, y1: 1.2, xlabel: 'bin k', ylabel: 'magnitude', xticks: [0, 16, 32, 48, 63], yticks: [0, 0.5, 1] });
  const mag = (v, k) => Math.hypot(v.re[k], v.im[k]);
  for (const t of TONES) { const v = Math.abs(t.a); g.append(el('line', { x1: px(t.k), x2: px(t.k), y1: py(0), y2: py(v), stroke: c.text, 'stroke-width': 2 })); g.append(el('circle', { cx: px(t.k), cy: py(v), r: 4.5, fill: c.text })); }
  for (let k = 0; k < l; k++) {
    const v = Math.min(1.2, mag(R.run.theta, k)); if (v < 1e-9) continue;
    const x = px(k), y = py(v), s = 6; g.append(el('path', { d: `M${x},${y - s}L${x + s},${y}L${x},${y + s}L${x - s},${y}Z`, fill: c.a }));
  }
}

// ---------------------------------------------------------------- 6. trials

export function trialModel(N, seed) {
  const X = trialMatrix(N, seed), curve = supportTrials(X, TRIAL_SMAX, TRIALS, seed);
  const best = key => { let b = 0; for (const p of curve) { if (p[key] === 1) b = p.s; else break; } return b; };
  return { X, mu: coherence(X).mu, curve, omp: best('omp'), mp: best('mp') };
}
function updateTrials() {
  $('tr-n-value').textContent = $('tr-n').value;
  let M; try { M = trialModel(Number($('tr-n').value), seedOf('tr-seed')); $('tr-error').textContent = ''; } catch (e) { $('tr-error').textContent = e.message; return; }
  $('tr-mu').textContent = fmt(M.mu, 3); $('tr-lim').textContent = fmt(sparsityLimit(M.mu), 3); $('tr-omp').textContent = String(M.omp); $('tr-mp').textContent = String(M.mp);
  const W = width('plot-trials'), { g, px, py, c } = frame($('plot-trials'), W, 300, { x0: 0.4, x1: TRIAL_SMAX + 0.6, y0: 0, y1: 1, xlabel: 's', ylabel: 'exact', xticks: M.curve.map(p => p.s), yticks: [0, 0.5, 1] });
  const bw = (px(1.4) - px(1)) * 0.9;
  M.curve.forEach(p => {
    g.append(el('rect', { x: px(p.s) - bw, y: py(p.omp), width: bw, height: Math.max(0, py(0) - py(p.omp)), fill: c.a, opacity: 0.9 }));
    g.append(el('rect', { x: px(p.s), y: py(p.mp), width: bw, height: Math.max(0, py(0) - py(p.mp)), fill: c.b, opacity: 0.9 }));
  });
}

// ---------------------------------------------------------------- 7. residual decay

export const FLOOR = -12;
export function decayModel(s, seed) {
  const R = residualDecay({ N: 20, s, seed, iters: DECAY_ITERS });
  return { ...R, ompStop: R.omp.length - 1, mpEnd: R.mp[R.mp.length - 1], mpCols: R.mpSupport.length,
    ompExact: R.ompSupport.slice().sort((a, b) => a - b).join() === R.want.join() };
}
const sup = n => minus(String(n)).split('').map(ch => ({ '−': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }[ch] ?? ch)).join('');
/** v as m × 10ⁿ with two decimals in m. */
export const sci = v => { const [m, e] = v.toExponential(2).split('e'); return `${minus(m)} × 10${sup(Number(e))}`; };
function updateDecay() {
  $('dc-s-value').textContent = $('dc-s').value;
  let M; try { M = decayModel(Number($('dc-s').value), seedOf('dc-seed')); $('dc-error').textContent = ''; } catch (e) { $('dc-error').textContent = e.message; return; }
  $('dc-omp').textContent = `${M.ompStop}${M.ompExact ? ', support exact' : ', support not exact'}`;
  $('dc-mp').textContent = sci(M.mpEnd);
  $('dc-cols').textContent = String(M.mpCols);
  const W = width('plot-decay'), { g, px, py, c } = frame($('plot-decay'), W, 300, { x0: 0, x1: DECAY_ITERS, y0: FLOOR, y1: 0.5, xlabel: 'k', xticks: [0, 5, 10, 15, 20, 25, 30], yticks: [-12, -8, -4, 0], ytext: v => `10${sup(v)}`, l: 60 });
  const ly = v => Math.max(FLOOR, Math.log10(Math.max(v, 1e-300)));
  for (const [vals, col] of [[M.mp, c.b], [M.omp, c.a]]) {
    g.append(el('path', { d: vals.map((v, k) => `${k ? 'L' : 'M'}${px(k).toFixed(1)},${py(ly(v)).toFixed(1)}`).join(''), fill: 'none', stroke: col, 'stroke-width': 2.2 }));
    vals.forEach((v, k) => g.append(el('circle', { cx: px(k), cy: py(ly(v)), r: 3.2, fill: col })));
  }
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const f of PRACTICE_FIELDS) { $(f.id).value = ''; $(f.id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function redrawAll() { updateSteps(); updateDesign(); updateTones(); updateTrials(); updateDecay(); }
function init() {
  for (const id of ['st-preset', 'st-method']) $(id).addEventListener('change', updateSteps);
  for (const id of ['st-k', 'st-eps']) $(id).addEventListener('input', updateSteps);
  $('ds-n').addEventListener('input', updateDesign);
  $('cs-n').addEventListener('input', updateTones);
  for (const id of ['tr-n', 'tr-seed']) $(id).addEventListener('input', updateTrials);
  $('tr-seed').addEventListener('change', updateTrials);
  for (const id of ['dc-s', 'dc-seed']) $(id).addEventListener('input', updateDecay);
  $('dc-seed').addEventListener('change', updateDecay);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ok = grade(practice.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
    PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length;
    $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redrawAll, 150); });
  redrawAll();
}
if (typeof document !== 'undefined') init();
