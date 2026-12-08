// Controller for the spectrogram lesson. All mathematics lives in spectrogram-engine.js.
import { N, SIGNAL, instFreq, sweepRate, burstCenter, signal, windowOf, overlapSum, spectrogram, resolution, ridge, burstTrack, practiceProblem, problemText, solutionText, grade } from './spectrogram-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { sL: 6, sseed: 11, st: 1416 };
export const SELECTS = { shop: '2', swin: 'hann' };
export const COLS = 96, ROWS = 80, RANGE_DB = 50;

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', fg: css('--sg0') || '#eef3fb', bg: css('--sg-bg') || '#0b1118' });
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
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, xfmt, yfmt, l = 50 }) {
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
/** Heat colour for u in [0, 1]: dark blue → teal → mint → warm → near white. */
const STOPS = [[11, 17, 40], [24, 78, 110], [58, 170, 150], [242, 193, 140], [252, 244, 228]];
export function heat(u) {
  const x = Math.max(0, Math.min(1, u)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  return `rgb(${STOPS[i].map((v, j) => Math.round(v + (STOPS[i + 1][j] - v) * f)).join(',')})`;
}

// ---------------------------------------------------------------- state

function seed() { const s = $('sseed').value.trim(), n = Number(s), ok = s !== '' && Number.isInteger(n) && n >= 0 && n <= 4294967295; $('sseed').setAttribute('aria-invalid', String(!ok)); $('s-error').textContent = ok ? '' : 'The seed must be a whole number from 0 to 4294967295.'; return ok ? n : null; }
let sig = null, sigSeed = null, cached = null, cachedKey = '';
export function state(m, hopDiv, kind, sd) {
  const key = `${m}:${hopDiv}:${kind}:${sd}`; if (key === cachedKey) return cached;
  if (sigSeed !== sd) { sig = signal(sd); sigSeed = sd; }
  const L = 2 ** m, H = L / hopDiv, S = spectrogram(sig, kind, L, H), c = overlapSum(kind, L, H);
  const total = S.energy.reduce((a, v) => a + v, 0), weighted = sig.reduce((a, v, n) => a + c[n] * v * v, 0), plain = sig.reduce((a, v) => a + v * v, 0);
  let ripple = 0; for (let n = L; n < N - L; n++) ripple = Math.max(ripple, Math.abs(c[n] - 1));
  cached = { x: sig, L, H, kind, S, total, weighted, plain, ripple, R: ridge(S, L), B: burstTrack(S), res: resolution(kind, L) }; cachedKey = key;
  return cached;
}

// ---------------------------------------------------------------- drawing

let sliceLine = null, specFrame = null;
function drawSpec(st, tSel) {
  const { S } = st, F = frame($('plot-spec'), 520, 340, { x0: 0, x1: N, y0: 0, y1: 0.5, xlabel: 'n', ylabel: 'f', xticks: [0, 512, 1024, 1536, 2048], yticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5] });
  const top = Math.max(...S.P.map(r => Math.max(...r))), bins = S.freqs.length;
  const cw = (F.px(N) - F.px(0)) / COLS, ch = (F.py(0) - F.py(0.5)) / ROWS;
  for (let j = 0; j < COLS; j++) {
    const t = (j + 0.5) * N / COLS; let m = 0, best = Infinity; S.centers.forEach((c, i) => { const d = Math.abs(c - t); if (d < best) { best = d; m = i; } });
    for (let i = 0; i < ROWS; i++) {
      const k0 = Math.floor(i * (bins - 1) / ROWS), k1 = Math.max(k0 + 1, Math.floor((i + 1) * (bins - 1) / ROWS)); let v = 0; for (let k = k0; k < k1; k++) v = Math.max(v, S.P[m][k]);
      F.g.append(el('rect', { x: (F.px(0) + j * cw).toFixed(1), y: (F.py(0) - (i + 1) * ch).toFixed(1), width: (cw + 0.4).toFixed(1), height: (ch + 0.4).toFixed(1), fill: heat(1 + (db(v) - db(top)) / RANGE_DB) }));
    }
  }
  F.g.append(el('path', { d: pathOf([0, N].map(n => [F.px(n), F.py(instFreq(n))])), stroke: F.c.fg, 'stroke-width': 1.2, 'stroke-dasharray': '5 5', fill: 'none', opacity: 0.8 }));
  const B = SIGNAL.burst; F.g.append(el('rect', { x: F.px(B.start) - 4, y: F.py(B.f + 0.02), width: F.px(B.start + B.length) - F.px(B.start) + 8, height: F.py(B.f - 0.02) - F.py(B.f + 0.02), fill: 'none', stroke: F.c.fg, 'stroke-width': 1.2 }));
  sliceLine = el('line', { x1: F.px(tSel), x2: F.px(tSel), y1: F.py(0), y2: F.py(0.5), stroke: F.c.b, 'stroke-width': 1.6 }); F.g.append(sliceLine); specFrame = F;
}
function moveSlice(tSel) { if (sliceLine) { sliceLine.setAttribute('x1', specFrame.px(tSel)); sliceLine.setAttribute('x2', specFrame.px(tSel)); } }
const nearestFrame = (S, t) => { let m = 0; S.centers.forEach((c, i) => { if (Math.abs(c - t) < Math.abs(S.centers[m] - t)) m = i; }); return m; };
function drawSlice(st, tSel) {
  const { S } = st, m = nearestFrame(S, tSel), row = S.P[m].map(db), top = Math.ceil(Math.max(...row) / 10) * 10 + 5, bottom = top - 70;
  const F = frame($('plot-slice'), 520, 340, { x0: 0, x1: 0.5, y0: bottom, y1: top, xlabel: 'f', ylabel: 'dB', xticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5], yticks: [bottom, bottom + 35, top].map(Math.round) });
  F.g.append(el('line', { x1: F.px(instFreq(S.centers[m])), x2: F.px(instFreq(S.centers[m])), y1: F.py(bottom), y2: F.py(top), stroke: F.c.fg, 'stroke-dasharray': '5 5' }));
  F.g.append(el('line', { x1: F.px(SIGNAL.burst.f), x2: F.px(SIGNAL.burst.f), y1: F.py(bottom), y2: F.py(top), stroke: F.c.b, 'stroke-dasharray': '2 4' }));
  F.g.append(el('path', { d: pathOf(S.freqs.map((f, k) => [F.px(f), F.py(Math.max(bottom, row[k]))])), fill: 'none', stroke: F.c.a, 'stroke-width': 1.8 }));
  F.g.append(el('text', { x: F.px(0.5) - 4, y: F.py(top) + 14 * fs(), 'text-anchor': 'end', 'font-size': 11 * fs(), fill: F.c.ink }, `frame centre n = ${fmt(S.centers[m], 1)}`));
  return m;
}
function drawWave(st, m) {
  const { x, S, L } = st, lim = 3.2, F = frame($('plot-wave'), 520, 300, { x0: 0, x1: N, y0: -lim, y1: lim, xlabel: 'n', xticks: [0, 512, 1024, 1536, 2048], yticks: [-3, 0, 3] });
  F.g.append(el('path', { d: pathOf(Array.from(x, (v, n) => [F.px(n), F.py(Math.max(-lim, Math.min(lim, v)))]).filter((_, n) => n % 2 === 0)), fill: 'none', stroke: F.c.ink, 'stroke-width': 0.6, opacity: 0.7 }));
  const w = windowOf(st.kind, L, st.H), peak = Math.max(...w), s = S.starts[m];
  F.g.append(el('path', { d: pathOf(w.map((v, i) => [F.px(Math.max(0, Math.min(N, s + i))), F.py((v / peak) * (lim - 0.3))])), fill: 'none', stroke: F.c.a, 'stroke-width': 2.2 }));
}
function drawBurst(st) {
  const { S, B } = st, top = Math.max(...B.track) * 1.1 || 1, F = frame($('plot-burst'), 520, 300, { x0: 0, x1: N, y0: 0, y1: top, xlabel: 'n', xticks: [0, 512, 1024, 1536, 2048], yticks: [0, +top.toPrecision(2)] });
  for (const n of [SIGNAL.burst.start, SIGNAL.burst.start + SIGNAL.burst.length]) F.g.append(el('line', { x1: F.px(n), x2: F.px(n), y1: F.py(0), y2: F.py(top), stroke: F.c.b, 'stroke-dasharray': '4 4' }));
  F.g.append(el('path', { d: pathOf(S.centers.map((t, m) => [F.px(t), F.py(B.track[m])])), fill: 'none', stroke: F.c.a, 'stroke-width': 1.8 }));
}
function drawTiles(st) {
  const { S, res } = st, F = frame($('plot-tiles'), 520, 340, { x0: 0, x1: N, y0: 0, y1: 0.5, xlabel: 'n', ylabel: 'f', xticks: [0, 512, 1024, 1536, 2048], yticks: [0, 0.25, 0.5] });
  const step = Math.max(1, Math.ceil(S.centers.length / 48)), rows = Math.min(60, Math.floor(0.5 / res.df));
  for (let m = 0; m < S.centers.length; m += step) for (let j = 0; j < rows; j++) {
    const fc = (j + 0.5) * 0.5 / rows, t = S.centers[m];
    F.g.append(el('rect', { x: F.px(t - res.dt / 2), y: F.py(fc + res.df / 2), width: Math.max(0.6, F.px(res.dt) - F.px(0)), height: Math.max(0.6, F.py(0) - F.py(res.df)), fill: 'none', stroke: F.c.a, 'stroke-width': 0.6, opacity: 0.55 }));
  }
  F.g.append(el('path', { d: pathOf([0, N].map(n => [F.px(n), F.py(instFreq(n))])), stroke: F.c.b, 'stroke-width': 1.4, 'stroke-dasharray': '5 5', fill: 'none' }));
}
function drawCross(st) {
  const Ls = [16, 32, 64, 128, 256, 512], lx = Math.log2, df = Ls.map(L => resolution(st.kind, L).df), sw = Ls.map(L => sweepRate * L), lg = Math.log10;
  const F = frame($('plot-cross'), 520, 340, { x0: 4, x1: 9, y0: -3.2, y1: -0.8, xlabel: 'L', xticks: [4, 5, 6, 7, 8, 9], xfmt: v => String(2 ** v), yticks: [-3, -2, -1], yfmt: v => String(10 ** v) });
  F.g.append(el('path', { d: pathOf(Ls.map((L, i) => [F.px(lx(L)), F.py(lg(df[i]))])), fill: 'none', stroke: F.c.a, 'stroke-width': 2.2 }));
  F.g.append(el('path', { d: pathOf(Ls.map((L, i) => [F.px(lx(L)), F.py(lg(sw[i]))])), fill: 'none', stroke: F.c.b, 'stroke-width': 2.2 }));
  const i = Ls.indexOf(st.L); F.g.append(el('circle', { cx: F.px(lx(st.L)), cy: F.py(lg(Math.max(df[i], sw[i]))), r: 8, fill: 'none', stroke: F.c.fg, 'stroke-width': 2 }));
}

// ---------------------------------------------------------------- update

export function verdict(res) { return res.sweep > res.df ? 'longer than ideal: the sweep widens the ridge beyond Δf' : res.sweep > res.df / 4 ? 'balanced: the sweep is a fair fraction of Δf' : 'short: Δf, not the sweep, sets the ridge width'; }
let drawnKey = '';
function updateSlice() {
  const tSel = +$('st').value; $('st-value').textContent = String(tSel);
  if (!cached || !drawnKey) return;
  moveSlice(tSel); const fm = drawSlice(cached, tSel); drawWave(cached, fm);
}
function update(force = false) {
  const m = +$('sL').value, hop = +$('shop').value, kind = $('swin').value, sd = seed(), tSel = +$('st').value;
  $('sL-value').textContent = String(2 ** m); $('st-value').textContent = String(tSel);
  if (sd == null) return;
  const st = state(m, hop, kind, sd);
  $('s-frames').textContent = `${st.S.starts.length} (H = ${st.H})`; $('s-ridge').textContent = `${fmt(st.R.mean, 4)} cycles/sample`;
  $('s-burst').textContent = `${fmt(st.B.spread, 1)} samples (true: ${SIGNAL.burst.length})`;
  $('s-energy').textContent = `${fmt(st.total, 1)} / ${fmt(st.weighted, 1)} / ${fmt(st.plain, 1)}`; $('s-ripple').textContent = fmt(st.ripple, 4);
  $('t-dt').textContent = fmt(st.res.dt, 1); $('t-df').textContent = fmt(st.res.df, 5); $('t-prod').textContent = fmt(st.res.product, 3); $('t-sweep').textContent = fmt(st.res.sweep, 5); $('t-verdict').textContent = verdict(st.res);
  const key = `${cachedKey}`; if (force || key !== drawnKey) { drawSpec(st, tSel); drawBurst(st); drawTiles(st); drawCross(st); drawnKey = key; }
  updateSlice();
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-frames', 'ans-ms', 'ans-sweep']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

function init() {
  $('sL').addEventListener('input', () => update()); $('st').addEventListener('input', updateSlice);
  for (const id of ['shop', 'swin', 'sseed']) $(id).addEventListener('change', () => update());
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-frames', 'ans-ms', 'ans-sweep'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(() => update(true)));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', () => update(true));
  onNarrowResize(() => update(true));
  update();
}
if (typeof document !== 'undefined') init();
export { burstCenter };
