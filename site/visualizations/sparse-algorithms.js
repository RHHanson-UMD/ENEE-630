// Controller for the sparse algorithms and guarantees lesson. All mathematics lives in ista-engine.js.
import {
  gd1Run, GD1, f1, f1Min, rateRun, istaBound, fistaBound, RATE, pathRun, PATH, levelCurve, cost, ripCurve, RIP, sLog,
  phaseGrid, PHASE, practiceProblem, problemText, solutionText, grade, PRACTICE_FIELDS,
} from './ista-engine.js';

export { solutionText, problemText };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { 'gd-mu': 1.5, 'rt-lam': 0.1, 'rt-step': 1, 'rt-seed': 1, 'pa-lam': 0.5, 'pa-step': 1, 'pa-k': 4, 'rp-s': 2, 'rp-t': 100, 'rp-n': 40, 'rp-seed': 1, 'gr-trials': 5, 'gr-s': 4, 'gr-seed': 1 };
/** Notation used in generated labels, kept in one place. */
const SUP = { '−': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = n => String(n).replace(/-/g, '−').split('').map(ch => SUP[ch] ?? ch).join('');
export const SYM = { iter: k => `θ⁽${sup(k)}⁾`, hat: 'θ̂', star: 'J⋆', thr: 'τ', delta: k => `δ_${k}` };

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const vec = (v, d = 3) => `(${v.map(x => fmt(x, d)).join(', ')})`;
/** v as m × 10ⁿ with two decimals in m; 0 prints as 0. */
export const sci = v => { if (!Number.isFinite(v)) return '—'; if (v === 0) return '0'; const [m, e] = v.toExponential(2).split('e'); return `${minus(m)} × 10${sup(Number(e))}`; };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen pixel width (viewBox scale 1), so font sizes are pixels. */
const fs = () => (narrow() ? 1.1 : 1);
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', text: css('--ink') || '#eef', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c' });
const width = svg => (narrow() ? Math.max(280, Math.round(svg.getBoundingClientRect().width) || 320) : 1040);
/** Bottom margin: on desktop 38, so the last x tick label stays clear of the right-aligned x title below it. */
const bottom = () => (narrow() ? 48 : 38);
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, xtext = v => fmt(v, Number.isInteger(v) ? 0 : 1), ytext = v => fmt(v, Number.isInteger(v) ? 0 : 1), l = 54, b = bottom(), axisAt = null }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const r = 14, t = 14, px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), c = C(), g = el('g', { 'aria-hidden': 'true' });
  const ya = axisAt ?? Math.max(y0, Math.min(0, y1));
  g.append(el('line', { x1: l, x2: W - r, y1: py(ya), y2: py(ya), stroke: c.line, 'stroke-width': 1.2 }));
  for (const v of xticks ?? [x0, (x0 + x1) / 2, x1]) g.append(el('text', { x: px(v), y: H - b + 16 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, xtext(v)));
  for (const v of yticks ?? [y0, (y0 + y1) / 2, y1]) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, ytext(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g);
  return { g, px, py, c, W, H, l, r, t, b };
}
const seedOf = id => {
  const v = Number($(id).value);
  if ($(id).value.trim() === '' || !Number.isInteger(v) || v < 0 || v > 4294967295) throw new RangeError('The seed must be a whole number from 0 to 4294967295.');
  return v;
};
const polyline = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');

// ---------------------------------------------------------------- 1. gradient descent as repeated quadratic models

export const GDPLOT = { y0: -1, y1: 6 };
export const THETA_MIN = f1Min();
export function gdModel(mu, k) { return gd1Run(mu, k); }
let gdK = 0;
function updateGd() {
  const mu = Number($('gd-mu').value);
  $('gd-mu-value').textContent = mu.toFixed(2);
  let M; try { M = gdModel(mu, gdK); $('gd-error').textContent = ''; } catch (e) { $('gd-error').textContent = e.message; return; }
  $('gd-k').textContent = String(M.k);
  $('gd-theta').textContent = fmt(M.theta, 4);
  $('gd-slope').textContent = fmt(M.slope, 4);
  $('gd-next').textContent = fmt(M.next, 4);
  $('gd-f').textContent = `${fmt(M.f, 4)} → ${fmt(M.fNext, 4)}`;
  $('gd-above').textContent = M.above ? 'yes' : 'no';
  $('gd-step').disabled = M.k >= GD1.maxSteps;
  const W = width($('plot-gd')), H = 300, { theta0: x0, theta1: x1 } = GD1, { y0, y1 } = GDPLOT;
  const F = frame($('plot-gd'), W, H, { x0, x1, y0, y1, xlabel: 'θ', ylabel: 'f(θ)', xticks: [-4, -2, 0, 2, 4], yticks: [0, 2, 4, 6], axisAt: 0 });
  const clipId = 'gd-clip', defs = el('defs'), cp = el('clipPath', { id: clipId });
  cp.append(el('rect', { x: F.l, y: F.t, width: W - F.l - F.r, height: H - F.t - F.b })); defs.append(cp); F.g.append(defs);
  const inner = el('g', { 'clip-path': `url(#${clipId})` }), n = 240, xs = Array.from({ length: n + 1 }, (_, i) => x0 + (x1 - x0) * i / n);
  inner.append(el('path', { d: polyline(xs.map(x => [F.px(x), F.py(f1(x))])), fill: 'none', stroke: F.c.a, 'stroke-width': 2.4 }));
  inner.append(el('path', { d: polyline(xs.map(x => [F.px(x), F.py(Math.max(y0 - 1, Math.min(y1 + 1, M.model(x))))])), fill: 'none', stroke: F.c.b, 'stroke-width': 2, 'stroke-dasharray': '7 5' }));
  inner.append(el('line', { x1: F.px(THETA_MIN), x2: F.px(THETA_MIN), y1: F.py(y0), y2: F.py(y1), stroke: F.c.line, 'stroke-width': 1.4, 'stroke-dasharray': '3 4' }));
  M.iterates.slice(0, -1).forEach(t => inner.append(el('circle', { cx: F.px(t), cy: F.py(f1(t)), r: 3, fill: F.c.ink, opacity: 0.6 })));
  inner.append(el('line', { x1: F.px(M.next), x2: F.px(M.next), y1: F.py(M.modelMin), y2: F.py(M.fNext), stroke: F.c.b, 'stroke-width': 1.4 }));
  inner.append(el('circle', { cx: F.px(M.theta), cy: F.py(M.f), r: 6, fill: F.c.a }));
  inner.append(el('circle', { cx: F.px(M.next), cy: F.py(M.modelMin), r: 6, fill: 'none', stroke: F.c.b, 'stroke-width': 2.2 }));
  inner.append(el('circle', { cx: F.px(M.next), cy: F.py(M.fNext), r: 4, fill: F.c.b }));
  F.g.append(inner);
}

// ---------------------------------------------------------------- 4. ISTA against FISTA

export const FLOOR = -10;
export function rateModel(lamFrac, stepMul, seed) {
  const R = rateRun({ seed, lamFrac, stepMul });
  return { ...R, stepMul, lamFrac };
}
export const reachText = R => `ISTA ${R.istaReach ?? `more than ${RATE.iters}`}, FISTA ${R.fistaReach ?? `more than ${RATE.iters}`}`;
export const boundsText = R => `${R.stepMul <= 1 ? (R.boundsHold ? 'both bounds hold at every k' : 'a bound fails') : 'step above 1/L₀: no bound stated'}; ISTA ${R.istaMonotone ? 'monotone' : 'not monotone'}, FISTA ${R.fistaMonotone ? 'monotone' : 'not monotone'}`;
const rateCache = new Map();
function updateRates() {
  const lam = Number($('rt-lam').value), step = Number($('rt-step').value);
  $('rt-lam-value').textContent = lam.toFixed(2); $('rt-step-value').textContent = step.toFixed(2);
  let R; try {
    const seed = seedOf('rt-seed'), key = `${lam}|${step}|${seed}`;
    R = rateCache.get(key) ?? rateModel(lam, step, seed); rateCache.set(key, R); $('rt-error').textContent = '';
  } catch (e) { $('rt-error').textContent = e.message; return; }
  $('rt-mu').textContent = fmt(R.mu0, 4);
  $('rt-tau').textContent = `λ = ${fmt(R.lambda, 3)}, μλ = ${fmt(R.tau, 4)}`;
  $('rt-nnz').textContent = String(R.nnz);
  $('rt-jstar').textContent = fmt(R.Jstar, 4);
  $('rt-reach').textContent = reachText(R);
  $('rt-gap').textContent = `ISTA ${sci(R.ista[RATE.iters])}, FISTA ${sci(R.fista[RATE.iters])}`;
  $('rt-bounds').textContent = boundsText(R);
  $('rt-status').textContent = R.nnz === 0 ? `${SYM.hat} = 0 because λ ≥ λ_max = ‖Xᵀy‖∞; ISTA reaches it in one step from 0.` : '';
  const top = Math.ceil(Math.log10(Math.max(R.ista[0], R.fista[0], 1e-10))) + 1, W = width($('plot-rates'));
  const ly = v => Math.max(FLOOR, Math.min(top, Math.log10(Math.max(v, 1e-300))));
  const yt = []; for (let e = FLOOR; e <= top; e += 2) yt.push(e);
  const F = frame($('plot-rates'), W, 320, { x0: 0, x1: RATE.iters, y0: FLOOR, y1: top, xlabel: 'k', xticks: [0, 50, 100, 150, 200], yticks: yt, ytext: v => `10${sup(v)}`, l: 62, axisAt: FLOOR });
  if (R.stepMul <= 1) {
    for (const [fn, col] of [[istaBound, F.c.a], [fistaBound, F.c.b]]) {
      const pts = []; for (let k = 1; k <= RATE.iters; k++) pts.push([F.px(k), F.py(ly(fn(R.mu, R.dist2, k)))]);
      F.g.append(el('path', { d: polyline(pts), fill: 'none', stroke: col, 'stroke-width': 1.6, 'stroke-dasharray': '6 5', opacity: 0.8 }));
    }
  }
  for (const [vals, col] of [[R.ista, F.c.a], [R.fista, F.c.b]]) F.g.append(el('path', { d: polyline(vals.map((v, k) => [F.px(k), F.py(ly(v))])), fill: 'none', stroke: col, 'stroke-width': 2.4 }));
}

// ---------------------------------------------------------------- 5. iterate path

export const PLANE = { x0: -1.8, x1: 2.4, y0: -1.2, y1: 2.2 };
export function pathModel(lambda, stepMul, method, k) {
  const P = pathRun({ lambda, stepMul, method, iters: 30 }), kk = Math.max(0, Math.min(30, k));
  return { ...P, k: kk, theta: P.iterates[kk], v: kk ? P.steps[kk] : null, gap: P.costs[kk] - P.Jstar, method };
}
function updatePath() {
  const lam = Number($('pa-lam').value), step = Number($('pa-step').value), k = Number($('pa-k').value), method = $('pa-method').value;
  $('pa-lam-value').textContent = lam.toFixed(2); $('pa-step-value').textContent = step.toFixed(2); $('pa-k-value').textContent = String(k);
  let M; try { M = pathModel(lam, step, method, k); $('pa-error').textContent = ''; } catch (e) { $('pa-error').textContent = e.message; return; }
  $('pa-tau').textContent = fmt(M.tau, 4);
  $('pa-v').textContent = M.v ? vec(M.v) : '— (no step yet)';
  $('pa-theta').textContent = vec(M.theta);
  $('pa-hat').textContent = vec(M.thetaHat);
  $('pa-gap').textContent = Math.abs(M.gap) < 5e-13 ? '0' : sci(Math.max(0, M.gap));
  const svg = $('plot-path'), W = narrow() ? width(svg) : 640, H = narrow() ? Math.round(W * 0.9) : 560, l = 46, r = 14, t = 14, b = narrow() ? 48 : 40, c = C();
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const px = x => l + (x - PLANE.x0) / (PLANE.x1 - PLANE.x0) * (W - l - r), py = y => t + (PLANE.y1 - y) / (PLANE.y1 - PLANE.y0) * (H - t - b);
  const g = el('g', { 'aria-hidden': 'true' }), clipId = 'path-clip';
  const defs = el('defs'); const cp = el('clipPath', { id: clipId }); cp.append(el('rect', { x: l, y: t, width: W - l - r, height: H - t - b })); defs.append(cp); g.append(defs);
  const inner = el('g', { 'clip-path': `url(#${clipId})` });
  const tau = M.tau;
  inner.append(el('rect', { x: px(-tau), y: t, width: Math.max(0, px(tau) - px(-tau)), height: H - t - b, fill: c.a, opacity: 0.14 }));
  inner.append(el('rect', { x: l, y: py(tau), width: W - l - r, height: Math.max(0, py(-tau) - py(tau)), fill: c.a, opacity: 0.14 }));
  inner.append(el('line', { x1: px(0), x2: px(0), y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  inner.append(el('line', { x1: l, x2: W - r, y1: py(0), y2: py(0), stroke: c.line, 'stroke-width': 1.2 }));
  const J0 = cost(PATH.X, PATH.y, M.lambda, PATH.start), span = Math.max(J0 - M.Jstar, 1e-6);
  for (const f of [0.02, 0.08, 0.25, 0.6, 1]) {
    const pts = levelCurve(PATH.X, PATH.y, M.lambda, M.thetaHat, M.Jstar + f * span);
    inner.append(el('path', { d: polyline(pts.map(([x, y]) => [px(x), py(y)])) + 'Z', fill: 'none', stroke: c.ink, 'stroke-width': 1, opacity: 0.55 }));
  }
  const its = M.iterates.slice(0, M.k + 1);
  for (let i = 1; i <= M.k; i++) {
    const from = method === 'fista' ? M.points[i - 1] : M.iterates[i - 1], v = M.steps[i], to = M.iterates[i];
    inner.append(el('line', { x1: px(from[0]), y1: py(from[1]), x2: px(v[0]), y2: py(v[1]), stroke: c.b, 'stroke-width': 1.4, opacity: 0.8 }));
    inner.append(el('line', { x1: px(v[0]), y1: py(v[1]), x2: px(to[0]), y2: py(to[1]), stroke: c.b, 'stroke-width': 1.4, 'stroke-dasharray': '4 3', opacity: 0.8 }));
    inner.append(el('circle', { cx: px(v[0]), cy: py(v[1]), r: 4.5, fill: 'none', stroke: c.b, 'stroke-width': 1.6 }));
  }
  inner.append(el('path', { d: polyline(its.map(([x, y]) => [px(x), py(y)])), fill: 'none', stroke: c.a, 'stroke-width': 2 }));
  its.forEach(([x, y], i) => inner.append(el('circle', { cx: px(x), cy: py(y), r: i === M.k ? 6 : 4, fill: c.a })));
  const [hx, hy] = [px(M.thetaHat[0]), py(M.thetaHat[1])];
  inner.append(el('path', { d: `M${hx - 8},${hy - 8}L${hx + 8},${hy + 8}M${hx - 8},${hy + 8}L${hx + 8},${hy - 8}`, stroke: c.text, 'stroke-width': 2.6 }));
  g.append(inner);
  for (const v of [-1, 0, 1, 2]) {
    g.append(el('text', { x: px(v), y: H - b + 18, 'text-anchor': 'middle', 'font-size': 12, fill: c.ink }, fmt(v, 0)));
    if (v <= 2) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 12, fill: c.ink }, fmt(v, 0)));
  }
  g.append(el('text', { x: W - r, y: H - 6, 'text-anchor': 'end', 'font-size': 13, fill: c.ink }, 'θ₁'));
  g.append(el('text', { x: l + 6, y: t + 14, 'font-size': 13, fill: c.ink }, 'θ₂'));
  g.append(el('rect', { x: l, y: t, width: W - l - r, height: H - t - b, fill: 'none', stroke: c.line }));
  svg.append(g);
}

// ---------------------------------------------------------------- 6. sampled RIP constants

const ripCache = new Map();
export function ripModel(s, trials, seed, N) {
  const key = `${s}|${trials}|${seed}`;
  const curve = ripCache.get(key) ?? ripCurve({ s, trials, seed }); ripCache.set(key, curve);
  const at = curve.find(p => p.N === N) ?? curve[0], fails = curve.filter(p => p.d2s >= RIP.threshold).map(p => p.N);
  return { curve, at, fails, slog: sLog(s, RIP.l), s, N: at.N };
}
export const failText = M => (!M.fails.length ? 'none on the grid'
  : M.fails.length === M.curve.length ? `all ${M.curve.length} grid values, N = ${M.curve[0].N} to ${M.curve.at(-1).N}`
    : `N = ${M.fails.join(', ')}`);
function updateRip() {
  const s = Number($('rp-s').value), T = Number($('rp-t').value), N = Number($('rp-n').value);
  $('rp-s-value').textContent = String(s); $('rp-t-value').textContent = String(T); $('rp-n-value').textContent = String(N);
  let M; try { M = ripModel(s, T, seedOf('rp-seed'), N); $('rp-error').textContent = ''; } catch (e) { $('rp-error').textContent = e.message; return; }
  $('rp-ds').textContent = fmt(M.at.ds, 3); $('rp-d2s').textContent = fmt(M.at.d2s, 3);
  $('rp-slog').textContent = fmt(M.slog, 2); $('rp-fail').textContent = failText(M);
  const W = width($('plot-rip')), F = frame($('plot-rip'), W, 320, { x0: 10, x1: 100, y0: 0, y1: 2, xlabel: 'N', ylabel: 'sampled δ', xticks: [10, 25, 40, 55, 70, 85, 100], yticks: [0, 0.5, 1, 1.5, 2] });
  F.g.append(el('line', { x1: F.px(10), x2: F.px(100), y1: F.py(RIP.threshold), y2: F.py(RIP.threshold), stroke: F.c.text, 'stroke-width': 1.4, 'stroke-dasharray': '6 5' }));
  F.g.append(el('line', { x1: F.px(M.N), x2: F.px(M.N), y1: F.py(0), y2: F.py(2), stroke: F.c.line, 'stroke-width': 2 }));
  for (const [key, col] of [['ds', F.c.a], ['d2s', F.c.b]]) {
    F.g.append(el('path', { d: polyline(M.curve.map(p => [F.px(p.N), F.py(Math.min(2, p[key]))])), fill: 'none', stroke: col, 'stroke-width': 2.2 }));
    M.curve.forEach(p => F.g.append(el('circle', { cx: F.px(p.N), cy: F.py(Math.min(2, p[key])), r: 3.4, fill: col })));
  }
}

// ---------------------------------------------------------------- 7. recovery grid

const gridCache = new Map();
export function gridModel(trials, seed, s) {
  const key = `${trials}|${seed}`;
  const G = gridCache.get(key) ?? phaseGrid({ trials, seed }); gridCache.set(key, G);
  const i = PHASE.ss.indexOf(s), n = G.rows[i].findIndex(v => v === 1);
  return { ...G, s, row: G.rows[i], firstN: n < 0 ? null : PHASE.Ns[n], full: G.rows.flat().filter(v => v === 1).length, cells: G.rows.length * PHASE.Ns.length, slog: sLog(s, PHASE.l) };
}
function updateGrid() {
  const trials = Number($('gr-trials').value), s = Number($('gr-s').value);
  $('gr-trials-value').textContent = String(trials); $('gr-s-value').textContent = String(s);
  let M; try { M = gridModel(trials, seedOf('gr-seed'), s); $('gr-error').textContent = ''; } catch (e) { $('gr-error').textContent = e.message; return; }
  $('gr-full').textContent = `${M.full} of ${M.cells}`;
  $('gr-row').textContent = M.firstN == null ? `none up to N = ${PHASE.Ns.at(-1)}` : `N = ${M.firstN}`;
  $('gr-slog').textContent = fmt(M.slog, 2);
  $('gr-iters').textContent = fmt(M.meanIters, 0);
  const svg = $('plot-grid'), W = width(svg), H = 420, l = 54, r = 14, t = 14, b = narrow() ? 48 : 40, c = C();
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const nc = PHASE.Ns.length, nr = PHASE.ss.length, cw = (W - l - r) / nc, ch = (H - t - b) / nr, g = el('g', { 'aria-hidden': 'true' });
  M.rows.forEach((row, i) => row.forEach((v, n) => {
    const x = l + n * cw, y = t + (nr - 1 - i) * ch;
    g.append(el('rect', { x: x + 1, y: y + 1, width: cw - 2, height: ch - 2, fill: c.a, opacity: (0.06 + 0.5 * v).toFixed(3) }));
    g.append(el('text', { x: x + cw / 2, y: y + ch / 2 + 4 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.text }, String(Math.round(100 * v))));
  }));
  const hi = PHASE.ss.indexOf(s);
  g.append(el('rect', { x: l, y: t + (nr - 1 - hi) * ch, width: nc * cw, height: ch, fill: 'none', stroke: c.b, 'stroke-width': 3 }));
  PHASE.Ns.forEach((N, n) => g.append(el('text', { x: l + (n + 0.5) * cw, y: H - b + 17 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, String(N))));
  PHASE.ss.forEach((sv, i) => g.append(el('text', { x: l - 8, y: t + (nr - 1 - i + 0.5) * ch + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, String(sv))));
  g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, 'N'));
  g.append(el('text', { x: 6, y: t + 12, 'font-size': 12 * fs(), fill: c.ink }, 's'));
  svg.append(g);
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

function redrawAll() { updateGd(); updateRates(); updatePath(); updateRip(); updateGrid(); }
function init() {
  $('gd-mu').addEventListener('input', updateGd);
  $('gd-step').addEventListener('click', () => { if (gdK < GD1.maxSteps) gdK++; updateGd(); });
  $('gd-reset').addEventListener('click', () => { gdK = 0; updateGd(); });
  for (const id of ['rt-lam', 'rt-step', 'rt-seed']) $(id).addEventListener('input', updateRates);
  $('rt-seed').addEventListener('change', updateRates);
  for (const id of ['pa-lam', 'pa-step', 'pa-k']) $(id).addEventListener('input', updatePath);
  $('pa-method').addEventListener('change', updatePath);
  for (const id of ['rp-s', 'rp-t', 'rp-n', 'rp-seed']) $(id).addEventListener('input', updateRip);
  $('rp-seed').addEventListener('change', updateRip);
  for (const id of ['gr-trials', 'gr-s', 'gr-seed']) $(id).addEventListener('input', updateGrid);
  $('gr-seed').addEventListener('change', updateGrid);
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
  redrawAll();
}
if (typeof document !== 'undefined') init();
