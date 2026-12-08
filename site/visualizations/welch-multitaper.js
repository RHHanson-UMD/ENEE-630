// Controller for the Welch and multitaper lesson. All mathematics lives in welch-engine.js.
import { N, BAND, PROCESSES, process, record, taper, dpss, grid, welch, welchSegments, multitaper, expectedWelch, expectedMultitaper, monteCarlo, normalizedVariance, biasDb, halfPowerWidth, welchSweep, multitaperSweep, COMPARE, compareEstimators, practiceProblem, problemText, solutionText, grade } from './welch-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { wL: 6, wov: 0.5, wseed: 20, mK: 7 };
export const SELECTS = { proc: 'peaky', wtaper: 'hann', mNW: '4', cshow: 'mt' };

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', c: css('--wm3') || '#b6a5fa', fg: css('--text') || '#e8eef7' });
const PALETTE = ['#8be6d9', '#f2c18c', '#b6a5fa', '#f59ab4', '#9fd36b', '#7fb2f0', '#e8d36b', '#d79bf0'];
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const fs = () => 1;
const narrowW = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
const narrowH = H => Math.round(Math.max(220, H * 0.8));
/** Rough width of a label at an 11 px font, used only to size the left margin on narrow screens. */
const textW = (s, size = 11) => [...String(s)].reduce((a, ch) => a + (/[.,:;|' ]/.test(ch) ? 0.34 : /[−–—↓]/.test(ch) ? 0.84 : 0.66), 0) * size;
const bbox = e => { try { const b = e.getBBox(); return b.width || b.height ? b : null; } catch { return null; } };
/** Narrow screens: keep tick labels inside the figure, then drop any tick that would touch a kept one, working outwards from the zero (or centre) tick, which is always kept. */
function fitTicks(ticks, axis, W) {
  if (axis === 'x') for (const [, e] of ticks) { const b = bbox(e); if (!b) continue; const dx = b.x < 1 ? 1 - b.x : b.x + b.width > W - 1 ? W - 1 - b.x - b.width : 0; if (dx) e.setAttribute('x', +e.getAttribute('x') + dx); }
  const all = ticks.map(([v, e]) => ({ v, e, b: bbox(e) })).filter(o => o.b);
  const lo = o => (axis === 'x' ? o.b.x : o.b.y), hi = o => (axis === 'x' ? o.b.x + o.b.width : o.b.y + o.b.height);
  const touch = (p, q) => lo(p) < hi(q) + 2 && lo(q) < hi(p) + 2;
  const zi = all.findIndex(o => Math.abs(o.v) < 1e-12), z = zi >= 0 ? zi : Math.floor((all.length - 1) / 2), keep = [all[z]];
  for (const side of [all.slice(z + 1), all.slice(0, z).reverse()]) for (const o of side) { if (keep.some(k => touch(o, k))) o.e.remove(); else keep.push(o); }
}
/** Narrow screens: redraw when the width changes. */
function onNarrowResize(redraw) {
  let timer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(timer); timer = setTimeout(redraw, 150); });
}
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const pathOf = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
/** Desktop: a 44-unit bottom band keeps the x tick row clear of the x title and of the lowest y tick label. */
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, xfmt, yfmt, l = 52 }) {
  const nw = narrow();
  const lab = v => fmt(v, Number.isInteger(v) ? 0 : Math.abs(v) < 1 ? 2 : 1);
  if (nw) { W = narrowW(svg); H = narrowH(H); l = Math.max(l, 10 + Math.max(0, ...(yticks ?? [y0, y1]).map(v => textW((yfmt ?? lab)(v))))); }
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const r = 12, t = 12, b = nw ? 50 : 44, c = C(), px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: H - b, y2: H - b, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const xt = [], yt = [];
  for (const v of xticks ?? [x0, x1]) { const e = el('text', { x: px(v), y: H - b + (nw ? 20 : 18) * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, (xfmt ?? lab)(v)); g.append(e); xt.push([v, e]); }
  for (const v of yticks ?? [y0, y1]) { const e = el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, (yfmt ?? lab)(v)); g.append(e); yt.push([v, e]); }
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); if (nw) { fitTicks(xt, 'x', W); fitTicks(yt, 'y', W); }
  return { g, px, py, c, W, H };
}
const db = v => 10 * Math.log10(Math.max(v, 1e-30));
const G = grid();
/** dB spectrum plot over 0 ≤ f ≤ ½: [{ys (on the grid, or a function of f), color, width, dash, opacity}]. */
function spectrumPlot(svg, curves, P) {
  const truth = G.map(f => db(P.psd(f))), top = Math.ceil((Math.max(...truth) + 8) / 10) * 10, bottom = Math.floor((Math.min(...truth) - 12) / 10) * 10;
  const F = frame(svg, 520, 320, { x0: 0, x1: 0.5, y0: bottom, y1: top, xlabel: 'f', ylabel: 'dB', xticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5], yticks: [bottom, (bottom + top) / 2, top].map(Math.round) });
  const clip = v => Math.max(bottom, Math.min(top, v));
  for (const cv of curves) {
    const xs = cv.xs ?? G;
    F.g.append(el('path', { d: pathOf(xs.map((f, i) => [F.px(f), F.py(clip(db(cv.ys[i])))])), fill: 'none', stroke: cv.color, 'stroke-width': cv.width ?? 1.6, opacity: cv.opacity ?? 1, ...(cv.dash ? { 'stroke-dasharray': cv.dash } : {}) }));
  }
  F.g.append(el('path', { d: pathOf(G.map((f, i) => [F.px(f), F.py(clip(truth[i]))])), fill: 'none', stroke: F.c.fg, 'stroke-width': 1.6, 'stroke-dasharray': '6 4' }));
  return F;
}
/** Log–log plot of normalized variance against a count, with the 1/count reference. */
function variancePlot(svg, pts, current) {
  const xs = pts.map(p => p.x), lx = Math.log10, x0 = lx(Math.min(...xs)) - 0.1, x1 = lx(Math.max(...xs)) + 0.1;
  const ys = pts.map(p => p.y), y0 = Math.floor(lx(Math.min(...ys, 1 / Math.max(...xs))) * 2) / 2 - 0.1, y1 = 0.2;
  const ticks = [1, 2, 5, 10, 20, 50, 100, 200].filter(v => lx(v) >= x0 && lx(v) <= x1), yt = [1, 0.3, 0.1, 0.03, 0.01, 0.003].filter(v => lx(v) >= y0 && lx(v) <= y1);
  const F = frame(svg, 520, 320, { x0, x1, y0, y1, xticks: ticks.map(lx), yticks: yt.map(lx), xfmt: v => String(Math.round(10 ** v)), yfmt: v => String(+(10 ** v).toPrecision(1)), xlabel: pts.label ?? '' });
  F.g.append(el('path', { d: pathOf([x0, x1].map(x => [F.px(x), F.py(-x)])), stroke: F.c.b, 'stroke-width': 1.4, 'stroke-dasharray': '6 4', fill: 'none' }));
  F.g.append(el('path', { d: pathOf(pts.map(p => [F.px(lx(p.x)), F.py(lx(p.y))])), stroke: F.c.a, 'stroke-width': 1.2, fill: 'none', opacity: 0.6 }));
  pts.forEach(p => { F.g.append(el('circle', { cx: F.px(lx(p.x)), cy: F.py(lx(p.y)), r: 4.5, fill: F.c.a })); if (p.x === current) F.g.append(el('circle', { cx: F.px(lx(p.x)), cy: F.py(lx(p.y)), r: 9, fill: 'none', stroke: F.c.fg, 'stroke-width': 2 })); });
}

// ---------------------------------------------------------------- caches (each Monte Carlo runs once per setting)

const cache = new Map();
const memo = (key, f) => { if (!cache.has(key)) cache.set(key, f()); return cache.get(key); };
export const tapersFor = NW => memo(`dpss:${NW}`, () => dpss(N, NW, 2 * NW));
export const welchSweepFor = (key, ov, kind) => memo(`ws:${key}:${ov}:${kind}`, () => welchSweep(process(key), ov, kind));
export const mtSweepFor = (key, NW) => memo(`ms:${key}:${NW}`, () => multitaperSweep(process(key), tapersFor(NW).vectors));
export function compareFor(key) {
  return memo(`cmp:${key}`, () => {
    const P = process(key), E = compareEstimators(P, tapersFor(4).vectors.slice(0, 7));
    return Object.fromEntries(Object.entries(E).map(([k, e]) => { const exp = e.expected(); return [k, { ...e, exp, bias: biasDb(P, exp), nv: normalizedVariance(monteCarlo(P, e.estimate)), res: COMPARE[k].resolution() }]; }));
  });
}
const pending = new Set();
/** Run a slow computation after the current frame, showing a status line meanwhile; skip if the cache has it. */
function later(statusId, key, f) {
  if (cache.has(key)) { $(statusId).textContent = ''; f(); return; }
  $(statusId).textContent = 'Running 200 seeded records…';
  if (pending.has(key)) return; pending.add(key);
  setTimeout(() => { pending.delete(key); f(); $(statusId).textContent = ''; }, 0);
}

// ---------------------------------------------------------------- state

function seed() { const s = $('wseed').value.trim(), n = Number(s), ok = s !== '' && Number.isInteger(n) && n >= 0 && n <= 4294967295; $('wseed').setAttribute('aria-invalid', String(!ok)); $('w-error').textContent = ok ? '' : 'The seed must be a whole number from 0 to 4294967295.'; return ok ? n : null; }
let rec = null, recKey = '';
function currentRecord(key, sd) { if (recKey !== `${key}:${sd}`) { rec = record(process(key), N, sd); recKey = `${key}:${sd}`; } return rec; }
export function welchState(key, m, ov, kind) {
  const P = process(key), L = 2 ** m, exp = expectedWelch(P, L, kind), f0 = PROCESSES[key].pairs[0].f, peak = expectedWelch(P, L, kind, [f0])[0];
  return { P, L, exp, segments: welchSegments(N, L, ov).length, res: halfPowerWidth(taper(kind, L)), peakDb: db(peak) - db(P.psd(f0)), bias: biasDb(P, exp), f0 };
}
export function mtState(key, NW, K) {
  const P = process(key), D = tapersFor(NW), V = D.vectors.slice(0, K), exp = expectedMultitaper(P, V);
  return { P, D, V, exp, bias: biasDb(P, exp), bw: 2 * D.W, lambdas: D.lambdas.slice(0, K) };
}

// ---------------------------------------------------------------- 1 Welch

function updateWelch() {
  const key = $('proc').value, m = +$('wL').value, ov = +$('wov').value, kind = $('wtaper').value, sd = seed();
  $('wL-value').textContent = String(2 ** m); $('wov-value').textContent = `${Math.round(ov * 100)}%`;
  const S = welchState(key, m, ov, kind);
  $('w-seg').textContent = `${S.segments} of length ${S.L}`; $('w-res').textContent = `${fmt(S.res, 4)} cycles/sample`;
  $('w-peak').textContent = `${S.peakDb > 0 ? '+' : ''}${fmt(S.peakDb, 2)} dB at f = ${S.f0}`; $('w-bias').textContent = `${fmt(S.bias, 2)} dB`;
  const curves = [{ ys: S.exp, color: C().b, width: 2.2 }];
  if (sd != null) curves.unshift({ ys: welch(currentRecord(key, sd), S.L, ov, kind).estimate, color: C().a, width: 1.2, opacity: 0.85 });
  spectrumPlot($('plot-welch'), curves, S.P);
  later('w-status', `ws:${key}:${ov}:${kind}`, () => {
    const sw = welchSweepFor(key, ov, kind), here = sw.find(r => r.L === S.L);
    $('w-nv').textContent = `${fmt(here.nv, 3)} (1/${here.segments} = ${fmt(1 / here.segments, 3)})`;
    const pts = sw.map(r => ({ x: r.segments, y: r.nv })); pts.label = 'segments';
    variancePlot($('plot-wvar'), pts, here.segments);
  });
}

// ---------------------------------------------------------------- 2 multitaper

function updateMt() {
  const key = $('proc').value, NW = +$('mNW').value, sd = seed();
  $('mK').max = String(2 * NW); if (+$('mK').value > 2 * NW) $('mK').value = String(2 * NW);
  const K = +$('mK').value; $('mK-value').textContent = String(K);
  const S = mtState(key, NW, K);
  $('m-bw').textContent = `${fmt(S.bw, 4)} cycles/sample`; $('m-lambda').textContent = S.lambdas.map(l => (l > 0.99995 ? '1.0000' : l.toFixed(4))).join(', '); $('m-bias').textContent = `${fmt(S.bias, 2)} dB`;
  const T = frame($('plot-tapers'), 520, 320, { x0: 0, x1: N - 1, y0: -0.12, y1: 0.12, xlabel: 'n', xticks: [0, 128, 256, 384, 511], yticks: [-0.1, 0, 0.1] });
  T.g.append(el('line', { x1: T.px(0), x2: T.px(N - 1), y1: T.py(0), y2: T.py(0), stroke: T.c.line }));
  S.V.forEach((v, k) => T.g.append(el('path', { d: pathOf(Array.from(v, (y, n) => [T.px(n), T.py(y)]).filter((_, n) => n % 2 === 0 || n === N - 1)), fill: 'none', stroke: PALETTE[k % PALETTE.length], 'stroke-width': 1.6 })));
  const curves = [];
  if (sd != null) { const M = multitaper(currentRecord(key, sd), S.V); M.spectra.forEach((sp, k) => curves.push({ ys: sp, color: PALETTE[k % PALETTE.length], width: 0.8, opacity: 0.45 })); curves.push({ ys: M.estimate, color: C().a, width: 2.2 }); }
  spectrumPlot($('plot-eigen'), curves, S.P);
  later('m-status', `ms:${key}:${NW}`, () => {
    const sw = mtSweepFor(key, NW), here = sw[K - 1];
    $('m-nv').textContent = `${fmt(here.nv, 3)} (1/${K} = ${fmt(1 / K, 3)})`; $('m-ratio').textContent = fmt((K * here.nv) / sw[0].nv, 2);
    const pts = sw.map(r => ({ x: r.K, y: r.nv })); pts.label = 'K';
    variancePlot($('plot-mvar'), pts, K);
  });
}

// ---------------------------------------------------------------- 3 comparison

function updateCompare() {
  const key = $('proc').value, show = $('cshow').value, sd = seed();
  later('c-status', `cmp:${key}`, () => {
    const R = compareFor(key), P = process(key), c = C();
    $('c-rows').replaceChildren(...Object.keys(COMPARE).map(k => {
      const tr = document.createElement('tr'); if (k === show) tr.className = 'wm-current';
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = COMPARE[k].label; tr.append(th);
      for (const v of [`${fmt(R[k].res, 4)} cycles/sample`, fmt(R[k].bias, 2), fmt(R[k].nv, 3)]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
      return tr;
    }));
    const curves = [{ ys: R[show].exp, color: c.b, width: 2.2 }];
    if (sd != null) curves.unshift({ ys: R[show].estimate(currentRecord(key, sd)), color: c.a, width: 1.2, opacity: 0.85 });
    spectrumPlot($('plot-compare'), curves, P);
    const keys = Object.keys(COMPARE), nw = narrow(), F = frame($('plot-cbars'), 520, 320, { x0: 0, x1: 2, y0: 0, y1: 1.1, xticks: [], yticks: [], ...(nw ? { l: 8 } : {}) });
    const groups = [['Mean |bias|, dB', keys.map(k => R[k].bias)], ['Var / mean²', keys.map(k => R[k].nv)]];
    groups.forEach(([title, vals], gi) => {
      const top = Math.max(...vals) * 1.15 || 1, w = 0.18;
      F.g.append(el('text', { x: F.px(gi + 0.5), y: F.H - 6, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, title));
      const above = [];
      vals.forEach((v, i) => {
        const x = gi + 0.14 + i * w, on = keys[i] === show;
        F.g.append(el('rect', { x: F.px(x), y: F.py(v / top), width: F.px(x + w * 0.8) - F.px(x), height: F.py(0) - F.py(v / top), fill: on ? c.a : c.c, opacity: on ? 1 : 0.55 }));
        const value = el('text', { x: F.px(x + w * 0.4), y: F.py(v / top) - 5, 'text-anchor': 'middle', 'font-size': 10 * fs(), fill: c.ink }, fmt(v, v < 1 ? 2 : 1));
        F.g.append(value); above.push(value);
        F.g.append(el('text', { x: F.px(x + w * 0.4), y: F.py(0) + 14 + (nw ? (i % 2) * 13 : 0), 'text-anchor': 'middle', 'font-size': 10 * fs(), fill: c.fg }, ['raw', 'Hann', 'Welch', 'MT'][i]));
      });
      // Narrow screens: lift a value label that would touch its left neighbour.
      if (nw) above.forEach((e, i) => { if (!i) return; const a = bbox(above[i - 1]), b = bbox(e); if (a && b && b.x < a.x + a.width + 1 && b.y < a.y + a.height && a.y < b.y + b.height) e.setAttribute('y', a.y - 3 - (b.y + b.height - +e.getAttribute('y'))); });
    });
  });
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-seg', 'ans-k', 'ans-bw']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function redrawAll() { updateWelch(); updateMt(); updateCompare(); }
function init() {
  $('proc').addEventListener('change', redrawAll); $('wseed').addEventListener('change', redrawAll);
  for (const id of ['wL', 'wov']) $(id).addEventListener('input', updateWelch);
  $('wtaper').addEventListener('change', updateWelch);
  $('mNW').addEventListener('change', updateMt); $('mK').addEventListener('input', updateMt);
  $('cshow').addEventListener('change', updateCompare);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-seg', 'ans-k', 'ans-bw'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  onNarrowResize(redrawAll);
  redrawAll();
}
if (typeof document !== 'undefined') init();
export { BAND };
