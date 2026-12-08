// Controller for the arma-shaping lesson. All mathematics lives in arma-engine.js.
import {
  polyFromRoots, rootsFromPairs, mirror, psd, impulse, acfFromImpulse, acfFromPsd, simulate, sampleAcf,
  notch, boost, arPreset, yuleWalker, arma11, maInfClosed, arTruncationError, arInf, mag2, practiceProblem, problemText, solutionText, grade,
} from './arma-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { p1r: 0.9, p1t: 54, p2r: 0.6, p2t: 120, z1r: 1, z1t: 135, z2r: 0.8, z2t: 30, s2: 1, xseed: 12, nt: 0.18, nr: 1, bf: 0.31, br: 0.9, ip: 0.7, iq: 0.4, iN: 3 };
export const SAMPLE_N = 40000, TOL = 0.06, LAGS = 20, FLOOR_DB = -60;
const SLIDERS = Object.keys(DEFAULTS).filter(k => k !== 'xseed');

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const taps = c => c.map(v => fmt(v, 3)).join(', ');
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', text: css('--ink') || '#eef', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', c: css('--am3') || '#b6a5fa' });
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
function frame(svg, W0, H0, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, logy, l: l0 = 52 }) {
  const n = narrow(), W = n ? screenW(svg) : W0, H = n ? screenH(W0, H0, W) : H0;
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const lab = v => (typeof v === 'string' ? v : logy && (v >= 1000 || v < 0.01) ? v.toExponential(0).replace('-', '−') : fmt(v, Number.isInteger(v) ? 0 : 2));
  const yt = yticks ?? [y0, y1], l = n ? Math.max(l0, Math.ceil(10 + Math.max(...yt.map(v => tw(lab(v)))))) : l0;
  const ty = v => (logy ? Math.log10(v) : v), r = n ? 18 : 12, t = 12, b = 44, c = C();
  const px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (ty(y1) - ty(y)) / (ty(y1) - ty(y0)) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  const yz = logy ? H - b : py(Math.min(y1, Math.max(y0, 0)));
  g.append(el('line', { x1: l, x2: W - r, y1: yz, y2: yz, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const xt = (xticks ?? [x0, x1]).map(v => (Array.isArray(v) ? v : [v, v]));
  for (const [pos, text] of n ? thin(xt, ([q]) => px(q), ([, s]) => tw(lab(s)), ([, s]) => lab(s)) : xt) g.append(el('text', { x: px(pos), y: H - b + 18, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, lab(text)));
  for (const v of n ? thin(yt, py, () => 14, lab) : yt) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, lab(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 5, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); return { g, px, py, c, yb: H - b };
}
const PI_TICKS = [[0, '0'], [Math.PI / 4, 'π/4'], [Math.PI / 2, 'π/2'], [3 * Math.PI / 4, '3π/4'], [Math.PI, 'π']];
const GRID = Array.from({ length: 1025 }, (_, i) => (Math.PI * i) / 1024);
const dB = v => Math.max(FLOOR_DB, 10 * Math.log10(Math.max(v, 1e-30)));
function dbPlot(svg, W, H, curves) {
  const all = curves.flatMap(cv => cv.vals.map(dB)), top = Math.max(10, Math.ceil(Math.max(...all) / 10) * 10), bot = Math.max(FLOOR_DB, Math.min(-10, Math.floor(Math.min(...all) / 10) * 10));
  const F = frame(svg, W, H, { x0: 0, x1: Math.PI, y0: bot, y1: top, xlabel: 'ω', ylabel: 'dB', xticks: PI_TICKS, yticks: [bot, 0, top] });
  for (const cv of curves) F.g.append(el('path', { d: pathOf(GRID.map((w, i) => [F.px(w), F.py(dB(cv.vals[i]))])), fill: 'none', stroke: cv.color(F.c), 'stroke-width': cv.width ?? 2, 'stroke-dasharray': cv.dash ?? '' }));
  return F;
}

// ---------------------------------------------------------------- 1. editor

/** The model from the editor values: pole and zero pairs, coefficients and σ². */
export function editorModel(v) {
  const poles = rootsFromPairs([{ r: v.p1r, theta: v.p1t * Math.PI / 180 }, ...(v.p2on ? [{ r: v.p2r, theta: v.p2t * Math.PI / 180 }] : [])].filter(p => p.r > 0));
  const zeros = rootsFromPairs([...(v.z1on ? [{ r: v.z1r, theta: v.z1t * Math.PI / 180 }] : []), ...(v.z2on ? [{ r: v.z2r, theta: v.z2t * Math.PI / 180 }] : [])].filter(p => p.r > 0));
  return { poles, zeros, a: polyFromRoots(poles), b: polyFromRoots(zeros), s2: v.s2 };
}
export function extremes(m) {
  const P = GRID.map(w => psd(m.b, m.a, m.s2, w)); let hi = 0, lo = 0;
  P.forEach((p, i) => { if (p > P[hi]) hi = i; if (p < P[lo]) lo = i; });
  return { P, peak: P[hi], peakAt: GRID[hi], dip: P[lo], dipAt: GRID[lo] };
}
const readEditor = () => ({ ...Object.fromEntries(['p1r', 'p1t', 'p2r', 'p2t', 'z1r', 'z1t', 'z2r', 'z2t', 's2'].map(k => [k, +$(k).value])), p2on: $('p2on').checked, z1on: $('z1on').checked, z2on: $('z2on').checked });
let current = null, zFrame = null;
function seed() { const s = $('xseed').value.trim(), n = Number(s); const ok = s !== '' && Number.isInteger(n) && n >= 0 && n <= 4294967295; $('xseed').setAttribute('aria-invalid', String(!ok)); return ok ? n : null; }
function updateEditor() {
  for (const k of ['p2r', 'p2t']) $(k).disabled = !$('p2on').checked;
  for (const k of ['z1r', 'z1t']) $(k).disabled = !$('z1on').checked;
  for (const k of ['z2r', 'z2t']) $(k).disabled = !$('z2on').checked;
  const m = editorModel(readEditor()), E = extremes(m); current = m;
  $('e-a').textContent = taps(m.a); $('e-b').textContent = taps(m.b);
  $('e-peak').textContent = `${fmt(E.peak)} at ${fmt(E.peakAt / Math.PI, 3)}`; $('e-dip').textContent = `${fmt(E.dip, 4)} at ${fmt(E.dipAt / Math.PI, 3)}`;
  drawZ(m); dbPlot($('plot-psd'), 520, 400, [{ vals: E.P, color: c => c.a, width: 2.4 }]);
  const s = seed(); $('eerror').textContent = s == null ? 'The seed must be a whole number from 0 to 4294967295.' : '';
  if (s != null) {
    const x = simulate(m.b, m.a, m.s2, 200, s), lim = Math.max(1, ...x.map(Math.abs)) * 1.1;
    const F = frame($('plot-x'), 1040, 220, { x0: 0, x1: 199, y0: -lim, y1: lim, xlabel: 'n', xticks: [0, 50, 100, 150, 199], yticks: [-lim, 0, lim].map(v => +v.toFixed(1)) });
    F.g.append(el('path', { d: pathOf(x.map((v, n) => [F.px(n), F.py(v)])), fill: 'none', stroke: F.c.a, 'stroke-width': 1.4 }));
  }
  updateLti(s);
}
function drawZ(m) {
  const svg = $('plot-z'); clear(svg); svg.setAttribute('viewBox', '0 0 400 400');
  const c = C(), R = 120, cx = 200, cy = 200, P = ([re, im]) => [cx + R * re, cy - R * im], g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: 10, x2: 390, y1: cy, y2: cy, stroke: c.line })); g.append(el('line', { x1: cx, x2: cx, y1: 10, y2: 390, stroke: c.line }));
  g.append(el('circle', { cx, cy, r: R, fill: 'none', stroke: c.ink, 'stroke-dasharray': '5 4' }));
  const inView = ([x, y]) => x > 4 && x < 396 && y > 4 && y < 396;
  const cross = (z, ghost) => { const [x, y] = P(z); if (!inView([x, y])) return; const s = 7; g.append(el('path', { d: `M${x - s},${y - s}L${x + s},${y + s}M${x - s},${y + s}L${x + s},${y - s}`, stroke: c.b, 'stroke-width': ghost ? 1.2 : 3, opacity: ghost ? 0.4 : 1 })); };
  const ring = (z, ghost) => { const [x, y] = P(z); if (!inView([x, y])) return; g.append(el('circle', { cx: x, cy: y, r: 7, fill: 'none', stroke: c.a, 'stroke-width': ghost ? 1.2 : 3, opacity: ghost ? 0.4 : 1 })); };
  m.poles.forEach(z => { cross(z, false); cross(mirror(z), true); });
  m.zeros.forEach(z => { ring(z, false); if (Math.hypot(...z) > 1e-9) ring(mirror(z), true); });
  svg.append(g); zFrame = { R, cx, cy };
}

// dragging a marker on the z-plane moves the nearest pair (upper half-plane image)
let dragging = null;
function zPoint(e) { const svg = $('plot-z'), box = svg.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * 400, y = (e.clientY - box.top) / box.height * 400; return [(x - zFrame.cx) / zFrame.R, (zFrame.cy - y) / zFrame.R]; }
function nearestPair([re, im]) {
  const pairs = [['p1', true], ['p2', $('p2on').checked], ['z1', $('z1on').checked], ['z2', $('z2on').checked]].filter(([, on]) => on).map(([k]) => k);
  let best = null, bd = 0.25;
  for (const k of pairs) { const r = +$(`${k}r`).value, t = +$(`${k}t`).value * Math.PI / 180, d = Math.hypot(re - r * Math.cos(t), Math.abs(im) - r * Math.sin(t)); if (d < bd) { bd = d; best = k; } }
  return best;
}
function dragTo(k, [re, im]) {
  const rmax = k[0] === 'p' ? 0.98 : 1.2, r = Math.min(rmax, Math.hypot(re, im)), t = Math.round(Math.atan2(Math.abs(im), re) * 180 / Math.PI);
  $(`${k}r`).value = String(Math.round(r * 100) / 100); $(`${k}t`).value = String(t); syncOutputs(); updateEditor();
}

// ---------------------------------------------------------------- 2. three routes

export function threeRoutes(m, s, K = LAGS, N = SAMPLE_N) {
  const t = acfFromImpulse(m.b, m.a, m.s2, K), f = acfFromPsd(m.b, m.a, m.s2, K), e = s == null ? null : sampleAcf(simulate(m.b, m.a, m.s2, N, s), K);
  return { t, f, e, tf: Math.max(...t.map((v, k) => Math.abs(v - f[k]))), se: e ? Math.max(...t.map((v, k) => Math.abs(v - e[k]))) / t[0] : NaN };
}
function updateLti(s) {
  const R = threeRoutes(current, s);
  $('l-tf').textContent = R.tf.toExponential(1).replace('-', '−'); $('l-se').textContent = s == null ? '—' : `${fmt(R.se, 3)} (tolerance ${TOL})`; $('l-n').textContent = SAMPLE_N.toLocaleString('en-US');
  const vals = [...R.t, ...(R.e ?? [])], hi = Math.max(...vals) * 1.1, lo = Math.min(0, ...vals) * 1.1;
  const F = frame($('plot-acf'), 1040, 300, { x0: -0.5, x1: LAGS + 0.5, y0: lo, y1: hi, xlabel: 'k', xticks: [0, 5, 10, 15, 20], yticks: [+lo.toFixed(2), 0, +hi.toFixed(2)].filter((v, i, a) => a.indexOf(v) === i) });
  R.t.forEach((v, k) => { F.g.append(el('line', { x1: F.px(k), x2: F.px(k), y1: F.py(0), y2: F.py(v), stroke: F.c.a, 'stroke-width': 2.5 })); F.g.append(el('rect', { x: F.px(k) - 6, y: F.py(R.f[k]) - 6, width: 12, height: 12, fill: 'none', stroke: F.c.b, 'stroke-width': 1.6 })); if (R.e) F.g.append(el('circle', { cx: F.px(k), cy: F.py(R.e[k]), r: 3.5, fill: F.c.c })); });
}

// ---------------------------------------------------------------- 3. design cards

function updateDesign() {
  const wt = 2 * Math.PI * +$('nt').value, nr = +$('nr').value, B = notch(wt, nr);
  $('n-b').textContent = taps(B); $('n-at').textContent = fmt(psd(B, [1], 1, wt), 4);
  const Fn = dbPlot($('plot-notch'), 520, 280, [{ vals: GRID.map(w => psd(B, [1], 1, w)), color: c => c.a }]);
  Fn.g.append(el('line', { x1: Fn.px(wt), x2: Fn.px(wt), y1: 12, y2: Fn.yb, stroke: Fn.c.b, 'stroke-dasharray': '4 4' }));
  const wb = 2 * Math.PI * +$('bf').value, A = boost(wb, +$('br').value), P = GRID.map(w => psd([1], A, 1, w));
  let hi = 0; P.forEach((p, i) => { if (p > P[hi]) hi = i; });
  $('b-a').textContent = taps(A); $('b-peak').textContent = `${fmt(P[hi], 2)} at ${fmt(GRID[hi] / (2 * Math.PI), 3)}`;
  const Fb = dbPlot($('plot-boost'), 520, 280, [{ vals: P, color: c => c.b }]);
  Fb.g.append(el('line', { x1: Fb.px(wb), x2: Fb.px(wb), y1: 12, y2: Fb.yb, stroke: Fb.c.a, 'stroke-dasharray': '4 4' }));
}

// ---------------------------------------------------------------- 4. Yule–Walker

export function ywState(key) {
  const P = arPreset(key), p = P.a.length - 1, r = acfFromImpulse([1], P.a, P.s2, p, 40000), Y = yuleWalker(r, p);
  return { P, p, r, Y, err: Math.max(...P.a.map((v, i) => Math.abs(v - Y.a[i])), Math.abs(P.s2 - Y.s2)) };
}
function updateYw() {
  const { P, r, Y, err } = ywState($('arp').value);
  $('yw-rows').replaceChildren(...r.map((v, k) => { const tr = document.createElement('tr'); for (const t of [String(k), fmt(v, 6), fmt(P.a[k], 6), fmt(Y.a[k], 6)]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); } return tr; }));
  $('yw-s2').textContent = `${fmt(P.s2, 6)}, ${fmt(Y.s2, 6)}`; $('yw-err').textContent = err.toExponential(1).replace('-', '−');
}

// ---------------------------------------------------------------- 5. ARMA(1,1)

export const NS_ERR = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
function updateInf() {
  const p = +$('ip').value, q = +$('iq').value, N = +$('iN').value, m = arma11({ p, q, s2: 1 });
  const h = impulse(m.b, m.a, 21);
  $('i-c').textContent = [1, 2, 3].map(k => fmt(h[k], 4)).join(', '); $('i-err').textContent = fmt(arTruncationError(m, N), 4);
  const lim = Math.max(1, ...h.map(Math.abs)) * 1.1;
  const F = frame($('plot-c'), 520, 300, { x0: -0.5, x1: 20.5, y0: -lim, y1: lim, xlabel: 'k', xticks: [0, 5, 10, 15, 20], yticks: [-1, 0, 1] });
  F.g.append(el('path', { d: pathOf(Array.from({ length: 20 }, (_, i) => [F.px(i + 1), F.py(maInfClosed(m, i + 1))])), fill: 'none', stroke: F.c.b, 'stroke-width': 1.4, 'stroke-dasharray': '6 4' }));
  h.forEach((v, k) => { F.g.append(el('line', { x1: F.px(k), x2: F.px(k), y1: F.py(0), y2: F.py(v), stroke: F.c.a, 'stroke-width': 2.4 })); F.g.append(el('circle', { cx: F.px(k), cy: F.py(v), r: 3, fill: F.c.a })); });
  const g = arInf(m, N);
  dbPlot($('plot-ar'), 520, 300, [{ vals: GRID.map(w => psd(m.b, m.a, 1, w)), color: c => c.a, width: 2.4 }, { vals: GRID.map(w => 1 / mag2(g, w)), color: c => c.b, dash: '7 5' }]);
  const errs = NS_ERR.map(n => Math.max(arTruncationError(m, n), 1e-6)), top = 10 ** Math.ceil(Math.log10(Math.max(...errs))), bot = 10 ** Math.floor(Math.log10(Math.min(...errs)));
  const G = frame($('plot-errN'), 1040, 260, { x0: 0, x1: 33, y0: bot, y1: top, xlabel: 'N', logy: true, xticks: [1, 8, 16, 24, 32], yticks: [bot, top] });
  G.g.append(el('path', { d: pathOf(NS_ERR.map((n, i) => [G.px(n), G.py(errs[i])])), fill: 'none', stroke: G.c.a, 'stroke-width': 1.6 }));
  NS_ERR.forEach((n, i) => G.g.append(el('circle', { cx: G.px(n), cy: G.py(errs[i]), r: 3.5, fill: G.c.a })));
  const cur = Math.max(arTruncationError(m, N), 1e-6); G.g.append(el('circle', { cx: G.px(N), cy: G.py(cur), r: 8, fill: 'none', stroke: G.c.b, 'stroke-width': 2 }));
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-a1', 'ans-a2', 'ans-b1']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function syncOutputs() { for (const k of SLIDERS) $(`${k}-value`).textContent = $(k).value; }
function redrawAll() { syncOutputs(); updateEditor(); updateDesign(); updateYw(); updateInf(); }
function init() {
  for (const k of ['p1r', 'p1t', 'p2r', 'p2t', 'z1r', 'z1t', 'z2r', 'z2t', 's2']) $(k).addEventListener('input', () => { syncOutputs(); updateEditor(); });
  for (const k of ['p2on', 'z1on', 'z2on', 'xseed']) $(k).addEventListener('change', updateEditor);
  for (const k of ['nt', 'nr', 'bf', 'br']) $(k).addEventListener('input', () => { syncOutputs(); updateDesign(); });
  for (const k of ['ip', 'iq', 'iN']) $(k).addEventListener('input', () => { syncOutputs(); updateInf(); });
  $('arp').addEventListener('change', updateYw);
  const z = $('plot-z');
  z.addEventListener('pointerdown', e => { if (!zFrame) return; dragging = nearestPair(zPoint(e)); if (dragging) { z.setPointerCapture?.(e.pointerId); e.preventDefault(); } });
  z.addEventListener('pointermove', e => { if (dragging) dragTo(dragging, zPoint(e)); });
  for (const t of ['pointerup', 'pointercancel']) z.addEventListener(t, () => { dragging = null; });
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-a1', 'ans-a2', 'ans-b1'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redrawAll, 150); });
  redrawAll();
}
if (typeof document !== 'undefined') init();
