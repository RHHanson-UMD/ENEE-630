// Controller for the innovations lesson. All mathematics lives in innovations-engine.js; the Levinson–Durbin
// comparison in section 2 calls the existing levinson-engine.js.
import { PRESETS, acf, toeplitz, gramSchmidt, ldlt, unitLowerInverse, innovations, predictorFromRow, realizations, sampleCorr, maxOffDiag, estimation, checkSeed, practiceProblem, problemText, solutionText, grade } from './innovations-engine.js';
export { problemText, solutionText, grade };
import { levinson } from './levinson-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { iN: 6 };
export const SELECTS = { ipreset: 'ar2c', is: '1' };
export const N_REAL = 2000;

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const sci = v => (v === 0 ? '0' : Math.abs(v) < 1e-3 ? minus(v.toExponential(1)) : fmt(v, 4));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const K = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', fg: css('--inn0') || '#eef3fb' });
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
const fs = () => 1;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so font sizes are pixels. */
const screenW = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
/** Narrow drawing height: the wide height scaled with the width, at least 200. */
const screenH = (W0, H0, W) => Math.max(200, Math.round(H0 * Math.min(1, W / Math.min(W0, 520))));
/** Rough label width in pixels: about 0.66 em per character plus a small gap. */
const tw = (s, size = 11) => String(s).length * size * 0.66 + 4;
/** Narrow screens: keep the ticks whose labels do not collide, the zero tick first, then the two ends, then the rest. */
function thin(ticks, at, ext, text) {
  const last = ticks.length - 1, kept = [];
  ticks.map((v, i) => ({ v, i, r: text(v) === '0' ? 0 : i === 0 || i === last ? 1 : 2, a: at(v), e: ext(v) })).sort((p, q) => p.r - q.r || p.i - q.i)
    .forEach(o => { if (Number.isFinite(o.a) && kept.every(k => Math.abs(k.a - o.a) >= (k.e + o.e) / 2)) kept.push(o); });
  return kept.sort((p, q) => p.i - q.i).map(o => o.v);
}
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const pathOf = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
/** The x tick row has its own band below the axis and the x title sits under it, at every width, so the last tick
 *  never meets the title and the first never meets the lowest y tick label. */
function frame(svg, W0, H0, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, l: l0 = 50 }) {
  const n = narrow(), W = n ? screenW(svg) : W0, H = n ? screenH(W0, H0, W) : H0;
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const lab = v => fmt(v, Number.isInteger(v) ? 0 : 1), yt = yticks ?? [y0, y1], l = n ? Math.max(l0, Math.ceil(10 + Math.max(...yt.map(v => tw(lab(v)))))) : l0;
  const r = n ? 18 : 12, t = 12, b = 44, c = K(), px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: H - b, y2: H - b, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const xt = xticks ?? [x0, x1];
  for (const v of n ? thin(xt, px, v => tw(lab(v)), lab) : xt) g.append(el('text', { x: px(v), y: H - b + 18, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, lab(v)));
  for (const v of n ? thin(yt, py, () => 14, lab) : yt) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, lab(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 5, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); return { g, px, py, c };
}
/** Diverging colour for v in [−1, 1]: mint for positive, warm for negative, transparent at 0. */
const cellFill = (v, c) => (v >= 0 ? c.a : c.b);
function heatmap(svg, A, { lower = false, labels = true } = {}) {
  clear(svg); const W = narrow() ? screenW(svg) : 440, H = narrow() ? Math.round(W * 420 / 440) : 420, N = A.length, pad = 30, size = Math.min(W - 2 * pad, H - 2 * pad), cs = size / N, x0 = (W - size) / 2 + 8, y0 = (H - size) / 2 + 6, c = K(), g = el('g', { 'aria-hidden': 'true' });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const top = Math.max(1e-12, ...A.flat().map(Math.abs)), show = labels && N <= 7;
  A.forEach((row, i) => row.forEach((v, j) => {
    const blank = lower && j > i;
    g.append(el('rect', { x: x0 + j * cs + 1, y: y0 + i * cs + 1, width: cs - 2, height: cs - 2, rx: 3, fill: blank ? 'none' : cellFill(v, c), 'fill-opacity': blank ? 0 : Math.min(1, 0.08 + 0.92 * Math.abs(v) / top), stroke: c.line, 'stroke-width': 0.6 }));
    if (show && !blank) g.append(el('text', { x: x0 + (j + 0.5) * cs, y: y0 + (i + 0.5) * cs + 4, 'text-anchor': 'middle', 'font-size': narrow() ? Math.max(11, Math.min(13, cs / 3.6)) : Math.min(13, cs / 3.6) * fs(), fill: c.fg }, fmt(v, 2)));
  }));
  for (let k = 0; k < N; k++) {
    g.append(el('text', { x: x0 + (k + 0.5) * cs, y: y0 - 6, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, String(k)));
    g.append(el('text', { x: x0 - 6, y: y0 + (k + 0.5) * cs + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, String(k)));
  }
  svg.append(g);
}

// ---------------------------------------------------------------- 1–2. the factorization and the prediction errors

const realCache = new Map();
export function basisState(key, N, seed) {
  checkSeed(seed);
  const r = acf(key, N + 3), R = toeplitz(r, N), { L, D } = gramSchmidt(r, N), B = ldlt(L, D);
  const ldlErr = Math.max(...R.flatMap((row, i) => row.map((v, j) => Math.abs(B[i][j] - v))));
  const id = `${key}|${N}|${seed}`;
  if (!realCache.has(id)) { if (realCache.size > 24) realCache.clear(); const X = realizations(key, N, N_REAL, seed); realCache.set(id, { X, Su: sampleCorr(X), Sa: sampleCorr(X.map(u => innovations(u, L))) }); }
  const { X, Su, Sa } = realCache.get(id);
  return { r, R, L, D, ldlErr, X, Su, Sa, offU: maxOffDiag(Su.rho), offA: maxOffDiag(Sa.rho) };
}
export function errorTable(r, L, D) {
  const N = L.length, Li = unitLowerInverse(L), lev = levinson(r.slice(0, N), N - 1);
  return Array.from({ length: N }, (_, m) => { const row = predictorFromRow(Li, m), a = lev.orders[m].a; return { m, row, D: D[m], P: lev.orders[m].P, diff: Math.max(Math.abs(D[m] - lev.orders[m].P), ...row.map((v, k) => Math.abs(v - a[k]))) }; });
}
const seedOf = () => { const s = $('iseed').value.trim(); return /^\d+$/.test(s) && +s <= 4294967295 ? +s : null; };
let state = null;
function updateBasis() {
  const key = $('ipreset').value, N = +$('iN').value, seed = seedOf(); $('iN-value').textContent = String(N);
  $('in').max = String(N - 1); if (+$('in').value > N - 1) $('in').value = String(N - 1);
  if (seed == null) { $('i-error').textContent = 'The seed must be a whole number from 0 to 4294967295.'; return; }
  $('i-error').textContent = '';
  state = basisState(key, N, seed); const S = state, c = K();
  $('i-model').textContent = PRESETS[key].label; $('i-r').textContent = S.r.slice(0, 3).map(v => fmt(v, 3)).join(', ');
  $('i-ldl').textContent = sci(S.ldlErr); $('i-D').textContent = S.D.map(v => fmt(v, 3)).join(', '); $('i-corr').textContent = `${fmt(S.offU, 3)} / ${fmt(S.offA, 3)}`;
  heatmap($('iLmap'), S.L, { lower: true }); heatmap($('icorru'), S.Su.rho); heatmap($('icorra'), S.Sa.rho);
  const top = S.r[0] * 1.1, F = frame($('iDbar'), 440, 420, { x0: -0.7, x1: N - 0.3, y0: 0, y1: top, xlabel: 'n', xticks: N > 6 ? [0, Math.floor((N - 1) / 2), N - 1] : Array.from({ length: N }, (_, k) => k), yticks: [0, S.r[0]] });
  const bw = Math.min(40, 260 / N);
  S.D.forEach((d, n) => { F.g.append(el('rect', { x: F.px(n) - bw / 2, y: F.py(d), width: bw, height: F.py(0) - F.py(d), fill: c.a, opacity: 0.75 })); F.g.append(el('circle', { cx: F.px(n), cy: F.py(S.Sa.C[n][n]), r: 4.5, fill: c.b })); });
  F.g.append(el('line', { x1: F.px(-0.7), x2: F.px(N - 0.3), y1: F.py(S.r[0]), y2: F.py(S.r[0]), stroke: c.ink, 'stroke-dasharray': '6 5' }));
  const rows = errorTable(S.r, S.L, S.D);
  $('e-rows').replaceChildren(...rows.map(q => { const tr = document.createElement('tr'); [String(q.m), `[${q.row.map(v => fmt(v, 4)).join(', ')}]`, fmt(q.D, 5), fmt(q.P, 5), sci(q.diff)].forEach((t, i) => { const cell = document.createElement(i ? 'td' : 'th'); if (!i) cell.scope = 'row'; cell.textContent = t; tr.append(cell); }); return tr; }));
  const worst = Math.max(...rows.map(q => q.diff));
  $('e-verdict').textContent = worst < 1e-9 ? `Every row agrees with the Levinson–Durbin solution (largest difference ${sci(worst)}).` : `Largest difference ${sci(worst)}.`;
  updateEstimate();
}

// ---------------------------------------------------------------- 3. estimation

export function estimateState(key, N, s, seed) { const r = acf(key, N + s + 1), [u] = realizations(key, N + s, 1, (seed ^ 0x9e3779b9) >>> 0); return { u, E: estimation(r, N, s, u.slice(0, N)), d: u[N - 1 + s] }; }
function updateEstimate() {
  if (!state) return;
  const key = $('ipreset').value, N = +$('iN').value, s = +$('is').value, n = +$('in').value, seed = seedOf(); $('in-value').textContent = String(n);
  if (seed == null) return;
  const { u, E, d } = estimateState(key, N, s, seed), st = E.steps[n], c = K();
  $('s-direct').textContent = fmt(st.direct, 6); $('s-sum').textContent = fmt(st.est, 6); $('s-diff').textContent = sci(Math.abs(st.est - st.direct));
  $('s-term').textContent = `${fmt(st.gain, 4)} × ${fmt(st.innovation, 4)} = ${fmt(st.gain * st.innovation, 4)}`;
  $('s-mse').textContent = `${fmt(st.mse, 4)} (from ${fmt(acf(key, 0)[0], 4)})`; $('s-target').textContent = `u(${E.T}) = ${fmt(d, 4)}`;
  const vals = [...u, ...E.steps.map(q => q.est)], lim = Math.max(1, ...vals.map(Math.abs)) * 1.15;
  const F = frame($('iest'), 440, 420, { x0: -0.6, x1: E.T + 0.6, y0: -lim, y1: lim, xlabel: 'time', xticks: [0, N - 1, E.T], yticks: [-Math.round(lim), 0, Math.round(lim)] });
  F.g.append(el('line', { x1: F.px(-0.6), x2: F.px(E.T + 0.6), y1: F.py(0), y2: F.py(0), stroke: c.line }));
  u.slice(0, N).forEach((v, k) => F.g.append(el('circle', { cx: F.px(k), cy: F.py(v), r: 4.5, fill: k <= n ? c.fg : c.line })));
  F.g.append(el('circle', { cx: F.px(E.T), cy: F.py(d), r: 9, fill: 'none', stroke: c.b, 'stroke-width': 2.4 }));
  const ests = E.steps.slice(0, n + 1).map(q => [F.px(q.n), F.py(q.est)]);
  F.g.append(el('path', { d: pathOf(ests), fill: 'none', stroke: c.a, 'stroke-width': 1.6, 'stroke-dasharray': '4 4' }));
  ests.forEach(([x, y]) => F.g.append(el('rect', { x: x - 5, y: y - 5, width: 10, height: 10, fill: c.a })));
  const r0 = acf(key, 0)[0], G = frame($('imse'), 440, 420, { x0: -0.7, x1: N - 0.3, y0: 0, y1: r0 * 1.05, xlabel: 'k', xticks: N > 6 ? [0, Math.floor((N - 1) / 2), N - 1] : Array.from({ length: N }, (_, k) => k), yticks: [0, r0] });
  const bw = Math.min(40, 260 / N);
  E.steps.forEach(q => G.g.append(el('rect', { x: G.px(q.n) - bw / 2, y: G.py(q.drop), width: bw, height: G.py(0) - G.py(q.drop), fill: q.n <= n ? c.b : c.line, opacity: 0.8 })));
  G.g.append(el('path', { d: pathOf(E.steps.map(q => [G.px(q.n), G.py(q.mse)])), fill: 'none', stroke: c.a, 'stroke-width': 2.4 }));
  G.g.append(el('circle', { cx: G.px(n), cy: G.py(st.mse), r: 6, fill: c.a }));
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-l', 'ans-d', 'ans-a']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

function init() {
  $('ipreset').addEventListener('change', updateBasis); $('iseed').addEventListener('change', updateBasis); $('iN').addEventListener('input', updateBasis);
  $('is').addEventListener('change', updateEstimate); $('in').addEventListener('input', updateEstimate);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-l', 'ans-d', 'ans-a'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(updateBasis));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', updateBasis);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(updateBasis, 150); });
  updateBasis();
}
if (typeof document !== 'undefined') init();
