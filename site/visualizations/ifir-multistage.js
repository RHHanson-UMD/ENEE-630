// Controller for the IFIR and multistage-decimation lesson. All mathematics lives in ifir-engine.js.
import { kaiserLength, bellangerLength, designLowpass, IFIR_SPECS, maxStretch, ifir, M_CHOICES, optimize, K_FFT, practiceProblem, problemText, solutionText, grade } from './ifir-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { ldw: 0.05, lA: 65, iM: 4, mrho: 0.8, mA: 65 };
export const SELECTS = { ldp: '0.008', ispec: 'narrow', mM: '20', mdp: '0.008' };
export const WC = 0.3 * Math.PI, CURVE_DW = [0.01, 0.02, 0.04, 0.08, 0.15, 0.3];

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sci = v => (v === 0 ? '0' : Math.abs(v) < 1e-3 ? minus(v.toExponential(2)) : fmt(v, 4));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const K = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', fg: css('--ifr0') || '#eef3fb' });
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
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, xfmt, yfmt, l = 50, logx = false, logy = false }) {
  const nw = narrow();
  const lab = v => fmt(v, Number.isInteger(v) ? 0 : Math.abs(v) < 0.1 ? 2 : 1);
  if (nw) { W = narrowW(svg); H = narrowH(H); l = Math.max(l, 10 + Math.max(0, ...(yticks ?? [y0, y1]).map(v => textW((yfmt ?? lab)(v))))); }
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const r = 12, t = 12, b = nw ? 50 : 44, c = K(), tx = v => (logx ? Math.log10(v) : v), ty = v => (logy ? Math.log10(v) : v);
  const px = x => l + (tx(x) - tx(x0)) / (tx(x1) - tx(x0)) * (W - l - r), py = y => t + (ty(y1) - ty(y)) / (ty(y1) - ty(y0)) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: H - b, y2: H - b, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const xt = [], yt = [];
  for (const v of xticks ?? [x0, x1]) { const e = el('text', { x: px(v), y: H - b + (nw ? 20 : 18) * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, (xfmt ?? lab)(v)); g.append(e); xt.push([v, e]); }
  for (const v of yticks ?? [y0, y1]) { const e = el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, (yfmt ?? lab)(v)); g.append(e); yt.push([v, e]); }
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  // Colliding ticks are dropped at every width (on desktop the stage plot's f_p and stopband edge can meet).
  svg.append(g); fitTicks(xt, 'x', W); fitTicks(yt, 'y', W);
  return { g, px, py, c, W, H };
}
const db = v => 20 * Math.log10(Math.max(Math.abs(v), 1e-7));
const piFmt = v => (v === 0 ? '0' : `${fmt(v / Math.PI, 2)}π`);
/** Peak |A| in each of B bins over [0, π] (the envelope keeps narrow lobes visible), as [ω, dB] pairs. */
export function envelope(at, B = 440) {
  const half = K_FFT / 2, out = [];
  for (let i = 0; i < B; i++) { const k0 = Math.floor((i * half) / B), k1 = Math.floor(((i + 1) * half) / B); let m = 0; for (let k = k0; k <= k1; k++) m = Math.max(m, Math.abs(at(k))); out.push([(Math.PI * (k0 + k1)) / (2 * half), db(m)]); }
  return out;
}
function specMask(F, wp, ws, dp, ds, bot) {
  F.g.append(el('rect', { x: F.px(0), y: F.py(db(1 + dp)), width: F.px(wp) - F.px(0), height: Math.max(1, F.py(db(1 - dp)) - F.py(db(1 + dp))), fill: F.c.a, opacity: 0.18 }));
  F.g.append(el('rect', { x: F.px(ws), y: F.py(db(ds)), width: F.px(Math.PI) - F.px(ws), height: F.py(bot) - F.py(db(ds)), fill: F.c.b, opacity: 0.12 }));
}
const dbFrame = (svg, bot) => frame(svg, 520, 340, { x0: 0, x1: Math.PI, y0: bot, y1: 5, xlabel: 'ω', ylabel: 'dB', xticks: [0, Math.PI / 2, Math.PI], xfmt: v => (v === 0 ? '0' : v < 2 ? 'π/2' : 'π'), yticks: [bot, -40, 0].filter((v, i, a) => a.indexOf(v) === i && v >= bot) });

// ---------------------------------------------------------------- 1. length

const dpOf = id => +$(id).value;
const curveCache = new Map();
/** Designed lengths at a few widths for one ripple pair (cached). */
export function lengthCurve(dp, ds) {
  const key = `${dp}|${ds}`;
  if (!curveCache.has(key)) curveCache.set(key, CURVE_DW.map(f => { const dw = f * Math.PI; return [f, designLowpass(WC - dw / 2, WC + dw / 2, dp, ds).N]; }));
  return curveCache.get(key);
}
export function lengthState(f, A, dp) {
  const ds = 10 ** (-A / 20), dw = f * Math.PI, D = designLowpass(WC - dw / 2, WC + dw / 2, dp, ds);
  return { ds, dw, kaiser: kaiserLength(dw, dp, ds), bell: bellangerLength(dw, dp, ds), D };
}
function updateLength() {
  const f = +$('ldw').value, A = +$('lA').value, dp = dpOf('ldp'); $('ldw-value').textContent = fmt(f, 3); $('lA-value').textContent = String(A);
  const S = lengthState(f, A, dp);
  $('l-kaiser').textContent = String(S.kaiser); $('l-bell').textContent = String(S.bell); $('l-design').textContent = `N = ${S.D.N} (β = ${fmt(S.D.beta, 2)})`; $('l-meas').textContent = `${sci(S.D.dp)}, ${sci(S.D.ds)}`;
  const curve = lengthCurve(dp, S.ds), fsx = Array.from({ length: 60 }, (_, i) => 0.01 * 30 ** (i / 59)), kz = fsx.map(x => kaiserLength(x * Math.PI, dp, S.ds)), bl = fsx.map(x => bellangerLength(x * Math.PI, dp, S.ds));
  const hi = 10 ** Math.ceil(Math.log10(Math.max(...kz, ...bl, ...curve.map(c => c[1])))), lo = 10 ** Math.floor(Math.log10(Math.min(...kz, ...bl, ...curve.map(c => c[1]))));
  const yt = []; for (let v = lo; v <= hi; v *= 10) yt.push(v);
  const F = frame($('plot-len'), 520, 340, { x0: 0.01, x1: 0.3, y0: lo, y1: hi, logx: true, logy: true, xlabel: 'Δω/π', ylabel: 'N', xticks: [0.01, 0.03, 0.1, 0.3], yticks: yt, yfmt: v => String(v) });
  F.g.append(el('path', { d: pathOf(fsx.map((x, i) => [F.px(x), F.py(kz[i])])), fill: 'none', stroke: F.c.a, 'stroke-width': 2.2 }));
  F.g.append(el('path', { d: pathOf(fsx.map((x, i) => [F.px(x), F.py(bl[i])])), fill: 'none', stroke: F.c.b, 'stroke-width': 1.8, 'stroke-dasharray': '7 5' }));
  curve.forEach(([x, n]) => F.g.append(el('circle', { cx: F.px(x), cy: F.py(n), r: 4, fill: F.c.fg })));
  F.g.append(el('circle', { cx: F.px(f), cy: F.py(S.D.N), r: 8, fill: 'none', stroke: F.c.fg, 'stroke-width': 2 }));
  const bot = -Math.max(80, Math.ceil(A / 20) * 20 + 20), G = dbFrame($('plot-resp'), bot);
  specMask(G, WC - S.dw / 2, WC + S.dw / 2, dp, S.ds, bot);
  G.g.append(el('path', { d: pathOf(envelope(k => S.D.samples[k]).map(([w, v]) => [G.px(w), G.py(Math.max(bot, v))])), fill: 'none', stroke: G.c.a, 'stroke-width': 1.8 }));
}

// ---------------------------------------------------------------- 2. IFIR

const sweepCache = new Map();
/** Every stretch for one spec, designed once and cached. */
export function ifirAll(key) {
  if (!sweepCache.has(key)) { const S = IFIR_SPECS[key], rows = []; for (let M = 1; M <= maxStretch(S); M++) rows.push(ifir(S, M)); sweepCache.set(key, rows); }
  return sweepCache.get(key);
}
function updateIfir() {
  const key = $('ispec').value, S = IFIR_SPECS[key], rows = ifirAll(key), Mmax = rows.length;
  $('iM').max = String(Mmax); if (+$('iM').value > Mmax) $('iM').value = String(Mmax);
  const M = +$('iM').value, r = rows[M - 1], best = rows.reduce((a, b) => (b.total < a.total ? b : a)); $('iM-value').textContent = String(M);
  $('i-direct').textContent = String(r.direct.N); $('i-parts').textContent = M === 1 ? `${r.G.N} (direct)` : `${r.G.N} + ${r.I.N}`;
  $('i-total').textContent = `${r.total} (${fmt((100 * r.total) / r.direct.N, 0)}% of direct)`; $('i-edge').textContent = M === 1 ? '—' : piFmt(r.iStop);
  $('i-meas').textContent = `${sci(r.cascade.dp)}, ${sci(r.cascade.ds)}`; $('i-best').textContent = `M = ${best.M}: ${best.total} multiplies`;
  const bot = -100, F = dbFrame($('plot-parts'), bot);
  F.g.append(el('path', { d: pathOf(envelope(k => r.G.samples[(M * k) % K_FFT]).map(([w, v]) => [F.px(w), F.py(Math.max(bot, v))])), fill: 'none', stroke: F.c.a, 'stroke-width': 1.6 }));
  if (r.I) { F.g.append(el('path', { d: pathOf(envelope(k => r.I.samples[k]).map(([w, v]) => [F.px(w), F.py(Math.max(bot, v))])), fill: 'none', stroke: F.c.b, 'stroke-width': 2 })); F.g.append(el('line', { x1: F.px(r.iStop), x2: F.px(r.iStop), y1: F.py(5), y2: F.py(bot), stroke: F.c.fg, 'stroke-dasharray': '5 5' })); }
  const G = dbFrame($('plot-casc'), bot); specMask(G, S.wp, S.ws, S.dp, S.ds, bot);
  G.g.append(el('path', { d: pathOf(envelope(k => r.G.samples[(M * k) % K_FFT] * (r.I ? r.I.samples[k] : 1)).map(([w, v]) => [G.px(w), G.py(Math.max(bot, v))])), fill: 'none', stroke: G.c.a, 'stroke-width': 1.8 }));
  const top = Math.ceil(rows[0].total / 100) * 100 + 50, H = frame($('plot-sweep'), 880, 280, { x0: 0.5, x1: Mmax + 0.5, y0: 0, y1: top, xlabel: 'M', ylabel: 'multiplies', xticks: rows.map(q => q.M), yticks: [0, top] });
  const bw = Math.min(36, (H.px(1.5) - H.px(0.5)) * 0.7);
  rows.forEach(q => { const x = H.px(q.M); H.g.append(el('rect', { x: x - bw / 2, y: H.py(q.total), width: bw, height: H.py(0) - H.py(q.total), fill: q.M === best.M ? H.c.b : H.c.a, opacity: q.M === M ? 1 : 0.55 })); });
  H.g.append(el('circle', { cx: H.px(M), cy: H.py(r.total) - 10, r: 6, fill: 'none', stroke: H.c.fg, 'stroke-width': 2 }));
}

// ---------------------------------------------------------------- 3. multistage

export function multistageState(M, rho, A, dp) { return optimize(M, rho / (2 * M), dp, 10 ** (-A / 20)); }
function updateMulti() {
  const M = +$('mM').value, rho = +$('mrho').value, A = +$('mA').value, dp = dpOf('mdp'); $('mrho-value').textContent = fmt(rho, 2); $('mA-value').textContent = String(A);
  const O = multistageState(M, rho, A, dp), name = p => p.factors.join(' × ');
  $('m-single').textContent = `N = ${O.single.length}, ${fmt(O.single.rate, 2)}`; $('m-best').textContent = `${name(O.best)}: ${fmt(O.best.rate, 2)}`; $('m-save').textContent = `${fmt(O.single.rate / O.best.rate, 1)}× fewer multiplies`;
  $('m-rows').replaceChildren(...O.plans.map(p => {
    const tr = document.createElement('tr'), cells = [name(p) + (p === O.best ? ' (best)' : p === O.single ? ' (single)' : ''), p.stages.map(s => fmt(s.dw / Math.PI, 3)).join(', '), p.stages.map(s => s.N).join(' + '), fmt(p.rate, 2)];
    cells.forEach((t, i) => { const c = document.createElement(i ? 'td' : 'th'); if (!i) c.scope = 'row'; c.textContent = t; tr.append(c); }); if (p === O.best) tr.className = 'ifir-best'; return tr;
  }));
  const fp = rho / (2 * M), fsE = 1 / (2 * M), St = O.best.stages, x0 = fp / 4, F = frame($('plot-stages'), 880, 260, { x0, x1: 0.5, y0: 0, y1: St.length + 0.2, logx: true, xlabel: 'cycles per input sample', xticks: [fp, fsE, 0.5].filter((v, i, a) => a.indexOf(v) === i), xfmt: v => fmt(v, 4), yticks: [], l: 96 });
  St.forEach((s, i) => {
    const y = F.py(St.length - i - 0.2), h = Math.max(10, (F.py(0) - F.py(1)) * 0.6), stop = s.Fout - fsE, top = Math.min(0.5, s.Fin / 2);
    F.g.append(el('rect', { x: F.px(x0), y, width: F.px(fp) - F.px(x0), height: h, fill: F.c.a, opacity: 0.85 }));
    F.g.append(el('rect', { x: F.px(fp), y, width: F.px(stop) - F.px(fp), height: h, fill: F.c.line, opacity: 0.9 }));
    if (top > stop) F.g.append(el('rect', { x: F.px(stop), y, width: F.px(top) - F.px(stop), height: h, fill: F.c.b, opacity: 0.7 }));
    F.g.append(el('text', { x: F.px(x0) - 6, y: y + h / 2 + 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: F.c.ink }, `stage ${i + 1}: ↓${s.m}`));
  });
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-direct', 'ans-G', 'ans-I']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

function redrawAll() { updateLength(); updateIfir(); updateMulti(); }
function init() {
  for (const id of ['ldw', 'lA']) $(id).addEventListener('input', updateLength); $('ldp').addEventListener('change', updateLength);
  $('ispec').addEventListener('change', updateIfir); $('iM').addEventListener('input', updateIfir);
  for (const id of ['mrho', 'mA']) $(id).addEventListener('input', updateMulti); for (const id of ['mM', 'mdp']) $(id).addEventListener('change', updateMulti);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-direct', 'ans-G', 'ans-I'], ok = grade(practice.answers, ids.map(id => $(id).value));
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
export { M_CHOICES };
