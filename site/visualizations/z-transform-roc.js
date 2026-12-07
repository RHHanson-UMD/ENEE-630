// Controller for the poles, zeros and ROC lesson. All mathematics lives in ztransform-engine.js.
import { PRESETS, system, rings, describe, inverse, contour, SPAN, partialSums, dtft, parseval, convolutionCheck, INPUT, practiceProblem, problemText, solutionText, grade } from './ztransform-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { zr: 0.55, zt: 0, cn: 3 };
export const SELECTS = { zpreset: 'straddle' };
export const POLE_MIN = 0.05, HN = 30;

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sci = v => (v === 0 ? '0' : Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3 ? minus(v.toExponential(2)) : fmt(v, 4));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const K = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', fg: css('--zt0') || '#eef3fb' });
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** Label scale. On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const fs = () => 1;
/** Drawing size: W × H on wide screens; on narrow screens the figure's rendered width in CSS pixels, with H scaled to keep the shape (at least 200). */
const dims = (svg, W, H) => { if (!narrow()) return [W, H]; const w = Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320); return [w, Math.max(200, Math.round(H * w / W))]; };
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const pathOf = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, xfmt, yfmt, l = 50 }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  // Narrow screens: a taller bottom margin gives the x tick labels their own row, below the lowest y tick label and above the axis title.
  const nw = narrow(), r = 12, t = 12, b = nw ? 44 : 34, xt = nw ? 20 : 16, c = K(), px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  const yz = py(Math.min(y1, Math.max(y0, 0)));
  g.append(el('line', { x1: l, x2: W - r, y1: yz, y2: yz, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const lab = v => fmt(v, Number.isInteger(v) ? 0 : Math.abs(v) < 1 ? 2 : 1);
  for (const v of xticks ?? [x0, x1]) g.append(el('text', { x: px(v), y: H - b + xt * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, (xfmt ?? lab)(v)));
  for (const v of yticks ?? [y0, y1]) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, (yfmt ?? lab)(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); return { g, px, py, c };
}

// ---------------------------------------------------------------- editor state

let poles = [], zeros = [], sel = 0, ringIndex = null;
const items = () => [...poles.map((e, i) => ({ kind: 'pole', i, e })), ...zeros.map((e, i) => ({ kind: 'zero', i, e }))];
const elemText = (kind, e) => `${kind === 'pole' ? 'Pole' : 'Zero'} ${e.t > 0 && e.t < 180 ? `pair ${fmt(e.r, 2)}∠±${e.t}°` : `${e.t === 180 ? '−' : ''}${fmt(e.r, 2)} (real)`}`;
/** The factor 1 − ρz⁻¹ or, for a pair, 1 − 2r cos θ z⁻¹ + r² z⁻². */
export function factorText(e) {
  if (e.t > 0 && e.t < 180) { const c = 2 * e.r * Math.cos((e.t * Math.PI) / 180), r2 = e.r * e.r; const mid = fmt(Math.abs(c), 3) === '0.000' ? '' : ` ${c >= 0 ? '−' : '+'} ${fmt(Math.abs(c), 3)}z⁻¹`; return `(1${mid} + ${fmt(r2, 3)}z⁻²)`; }
  const v = e.t === 180 ? -e.r : e.r; return v === 0 ? '1' : `(1 ${v >= 0 ? '−' : '+'} ${fmt(Math.abs(v), 2)}z⁻¹)`;
}
export const formula = (P, Z) => { const num = Z.map(factorText).filter(f => f !== '1').join('') || '1', den = P.map(factorText).join(''); return den ? `${num} / ${den}` : num; };
function loadPreset(key) { const d = PRESETS[key]; poles = d.poles.map(e => ({ ...e })); zeros = d.zeros.map(e => ({ ...e })); sel = 0; ringIndex = null; }
function fillElementList() {
  const list = items();
  $('zel').replaceChildren(...list.map((it, j) => { const o = document.createElement('option'); o.value = String(j); o.textContent = elemText(it.kind, it.e); if (j === sel) o.selected = true; return o; }));
  $('zel').value = String(sel);
  const it = list[sel]; if (it) { $('zr').value = String(it.e.r); $('zt').value = String(it.e.t); }
  $('z-remove').disabled = list.length === 0;
}
function fillRings(S) {
  const R = rings(S); if (ringIndex == null || ringIndex >= R.length) { const st = R.find(r => describe(S, r).stable); ringIndex = (st ?? R.at(-1)).index; }
  const txt = r => (r.lo === 0 && r.hi === Infinity ? '0 < |z|' : r.lo === 0 ? `|z| < ${fmt(r.hi, 2)}` : r.hi === Infinity ? `|z| > ${fmt(r.lo, 2)}` : `${fmt(r.lo, 2)} < |z| < ${fmt(r.hi, 2)}`);
  $('zroc').replaceChildren(...R.map(r => { const o = document.createElement('option'); o.value = String(r.index); o.textContent = txt(r); if (r.index === ringIndex) o.selected = true; return o; }));
  $('zroc').value = String(ringIndex);
  return R[ringIndex];
}

/** Everything the page shows for one system and ring. */
export function view(P, Z, ri) {
  const S = system({ poles: P, zeros: Z }), R = rings(S), ring = R[ri ?? R.length - 1], d = describe(S, ring);
  const h = inverse(S, ring, -SPAN, SPAN), cont = contour(S, ring, -HN, HN), check = Math.max(...cont.map((v, i) => Math.abs(v - h[SPAN - HN + i]) / (1 + Math.abs(v))));
  return { S, R, ring, d, h, check };
}

// ---------------------------------------------------------------- drawing

function drawZ(V) {
  const svg = $('plot-zplane'), [W] = dims(svg, 400, 400), lim = Math.max(1.6, ...V.S.p.map(v => Math.hypot(v.re, v.im) * 1.12), ...V.S.z.map(v => Math.hypot(v.re, v.im) * 1.12));
  // The narrow frame has a 10 px taller bottom margin, so the drawing is 10 px taller to keep the plot area square.
  const F = frame(svg, W, narrow() ? W + 10 : W, { x0: -lim, x1: lim, y0: -lim, y1: lim, xticks: [-1, 0, 1], yticks: [-1, 0, 1], l: 34 });
  const cx = F.px(0), cy = F.py(0), rad = r => F.px(r) - F.px(0), R = V.ring;
  const outer = Math.min(R.hi, lim * 1.5);
  if (R.lo === 0 && !Number.isFinite(R.hi)) F.g.append(el('rect', { x: F.px(-lim), y: F.py(lim), width: F.px(lim) - F.px(-lim), height: F.py(-lim) - F.py(lim), fill: F.c.a, opacity: 0.12 }));
  else F.g.append(el('path', { d: `M${cx + rad(outer)},${cy}A${rad(outer)},${rad(outer)} 0 1,0 ${cx - rad(outer)},${cy}A${rad(outer)},${rad(outer)} 0 1,0 ${cx + rad(outer)},${cy}` + (R.lo > 0 ? `M${cx + rad(R.lo)},${cy}A${rad(R.lo)},${rad(R.lo)} 0 1,1 ${cx - rad(R.lo)},${cy}A${rad(R.lo)},${rad(R.lo)} 0 1,1 ${cx + rad(R.lo)},${cy}` : ''), fill: F.c.a, 'fill-rule': 'evenodd', opacity: 0.16 }));
  F.g.append(el('circle', { cx, cy, r: rad(1), fill: 'none', stroke: F.c.fg, 'stroke-dasharray': '5 5', opacity: 0.8 }));
  V.S.z.forEach(v => F.g.append(el('circle', { cx: F.px(v.re), cy: F.py(v.im), r: 6, fill: 'none', stroke: F.c.b, 'stroke-width': 2.2 })));
  V.S.p.forEach(v => { const x = F.px(v.re), y = F.py(v.im); F.g.append(el('path', { d: `M${x - 6},${y - 6}L${x + 6},${y + 6}M${x - 6},${y + 6}L${x + 6},${y - 6}`, stroke: F.c.a, 'stroke-width': 2.6 })); });
  if (V.S.originPoles) F.g.append(el('text', { x: cx + 8, y: cy - 8, 'font-size': 12 * fs(), fill: F.c.a }, `×${V.S.originPoles}`));
}
function stems(svg, W0, H0, n0, vals, { mark, color } = {}) {
  const [W, H] = dims(svg, W0, H0);
  const finite = vals.filter(Number.isFinite), m = Math.max(1e-9, ...finite.map(Math.abs)), lim = Math.min(m * 1.15, Math.max(1, 10 * median(finite.map(Math.abs).filter(v => v > 0))));
  const F = frame(svg, W, H, { x0: n0 - 1, x1: n0 + vals.length, y0: -lim, y1: lim, xlabel: 'n', xticks: [n0, 0, n0 + vals.length - 1].filter((v, i, a) => a.indexOf(v) === i), yticks: [-lim, 0, lim].map(v => +v.toPrecision(2)) });
  vals.forEach((v, i) => {
    const n = n0 + i, c = Math.max(-lim, Math.min(lim, v)), x = F.px(n), col = color ?? F.c.a;
    F.g.append(el('line', { x1: x, x2: x, y1: F.py(0), y2: F.py(c), stroke: col, 'stroke-width': 1.6 }));
    F.g.append(el('circle', { cx: x, cy: F.py(c), r: n === mark ? 6 : 2.8, fill: n === mark ? 'none' : col, stroke: col, 'stroke-width': 2 }));
    if (c !== v) F.g.append(el('path', { d: `M${x - 4},${F.py(c) + (v > 0 ? 6 : -6)}L${x + 4},${F.py(c) + (v > 0 ? 6 : -6)}L${x},${F.py(c) + (v > 0 ? -2 : 2)}Z`, fill: col }));
  });
  return F;
}
const median = xs => { if (!xs.length) return 1; const s = xs.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

function drawDtft(V) {
  const sums = partialSums(V.h, -SPAN, SPAN), lg = v => Math.log10(Math.max(v, 1e-12)), top = Math.ceil(lg(sums.at(-1)) + 0.3), bot = Math.floor(lg(Math.max(sums[0], 1e-3)));
  const F = frame($('plot-bibo'), ...dims($('plot-bibo'), 520, 320), { x0: 0, x1: SPAN, y0: bot, y1: top, xlabel: 'N', xticks: [0, 100, 200, 300, 400], yticks: [bot, top], yfmt: v => `10^${v}` });
  F.g.append(el('path', { d: pathOf(sums.map((s, N) => [F.px(N), F.py(lg(s))])), fill: 'none', stroke: V.d.stable ? F.c.a : F.c.b, 'stroke-width': 2.2 }));
  $('d-sum').textContent = V.d.stable ? fmt(sums.at(-1), 4) : `${sci(sums.at(-1))} and growing`;
  const svg = $('plot-mag'), [mW, mH] = dims(svg, 520, 320);
  if (!V.d.stable) { const G = frame(svg, mW, mH, { x0: 0, x1: Math.PI, y0: 0, y1: 1, xticks: [], yticks: [] }); G.g.append(el('text', { x: mW / 2, y: mH / 2, 'text-anchor': 'middle', 'font-size': 13 * fs(), fill: G.c.ink }, 'The ROC excludes |z| = 1: no DTFT')); $('d-time').textContent = '—'; $('d-freq').textContent = '—'; $('d-note').textContent = 'Pick a ring that contains the unit circle, if there is one, to see the DTFT and Parseval.'; return; }
  const P = parseval(V.S, V.ring); $('d-time').textContent = fmt(P.time, 6); $('d-freq').textContent = fmt(P.freq, 6); $('d-note').textContent = `Difference ${sci(Math.abs(P.time - P.freq))}.`;
  const ws = Array.from({ length: 301 }, (_, i) => (Math.PI * i) / 300), mag = ws.map(w => { const v = dtft(V.S, w); return 20 * Math.log10(Math.max(Math.hypot(v.re, v.im), 1e-6)); });
  const fromH = ws.filter((_, i) => i % 10 === 0).map(w => { let re = 0, im = 0; V.h.forEach((v, i) => { const n = i - SPAN; re += v * Math.cos(w * n); im -= v * Math.sin(w * n); }); return [w, 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-6))]; });
  const top2 = Math.ceil(Math.max(...mag) / 10) * 10 + 5, bot2 = Math.max(top2 - 70, Math.floor(Math.min(...mag) / 10) * 10 - 5);
  const G = frame(svg, mW, mH, { x0: 0, x1: Math.PI, y0: bot2, y1: top2, xlabel: 'ω', ylabel: 'dB', xticks: [0, Math.PI / 2, Math.PI], xfmt: v => (v === 0 ? '0' : v < 2 ? 'π/2' : 'π'), yticks: [bot2, top2] });
  G.g.append(el('path', { d: pathOf(ws.map((w, i) => [G.px(w), G.py(Math.max(bot2, mag[i]))])), fill: 'none', stroke: G.c.a, 'stroke-width': 2.4 }));
  G.g.append(el('path', { d: pathOf(fromH.map(([w, v]) => [G.px(w), G.py(Math.max(bot2, v))])), fill: 'none', stroke: G.c.b, 'stroke-width': 1.4, 'stroke-dasharray': '5 5' }));
}
function drawConv(V) {
  const n = +$('cn').value; $('cn-value').textContent = minus(String(n));
  const C = convolutionCheck(V.S, V.ring), yAt = m => C.y[m - C.y0] ?? 0, hAt = m => V.h[m + SPAN] ?? 0;
  const terms = INPUT.x.map((x, k) => x * hAt(n - k - INPUT.x0));
  $('c-y').textContent = sci(yAt(n)); $('c-terms').textContent = terms.map(t => sci(t)).join(' + ').replace(/\+ −/g, '− '); $('c-check').textContent = sci(C.worst);
  const ks = Array.from({ length: 41 }, (_, i) => i - 10), F = stems($('plot-terms'), 520, 300, -10, ks.map(k => hAt(n - k)));
  INPUT.x.forEach((x, k) => { const xx = F.px(k + INPUT.x0) + 4, lim = F.py(0); F.g.append(el('rect', { x: xx - 2, y: Math.min(lim, F.py(Math.max(-1e9, x))), width: 4, height: Math.abs(F.py(x) - lim), fill: F.c.b })); });
  stems($('plot-y'), 520, 300, -10, Array.from({ length: 41 }, (_, i) => yAt(i - 10)), { mark: n });
}

function update() {
  $('zr-value').textContent = fmt(+$('zr').value, 2); $('zt-value').textContent = $('zt').value;
  let V;
  try { V = view(poles, zeros, ringIndex); } catch (e) { $('z-error').textContent = e.message; return; }
  $('z-error').textContent = '';
  const ring = fillRings(V.S); if (ring.index !== V.ring.index) V = view(poles, zeros, ring.index);
  $('z-H').textContent = formula(poles, zeros); $('z-kind').textContent = V.d.kind; $('z-causal').textContent = V.d.causal ? 'yes' : 'no'; $('z-stable').textContent = V.d.stable ? 'yes: the ROC contains |z| = 1' : 'no';
  $('z-type').textContent = V.d.fir ? `FIR: ${V.S.b.length} ${V.S.b.length === 1 ? 'tap' : 'taps'}, ${V.S.originPoles} ${V.S.originPoles === 1 ? 'pole' : 'poles'} at z = 0` : `IIR: ${V.S.p.length} nonzero poles`; $('z-check').textContent = sci(V.check);
  drawZ(V); stems($('plot-h'), 520, 340, -HN, V.h.slice(SPAN - HN, SPAN + HN + 1)); drawDtft(V); drawConv(V);
}
function editSelected() {
  const it = items()[sel]; if (!it) return;
  let r = +$('zr').value; const t = +$('zt').value;
  if (it.kind === 'pole' && r < POLE_MIN) { r = POLE_MIN; $('zr').value = String(r); }
  it.e.r = r; it.e.t = t; ringIndex = null; fillElementList(); update();
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-h0', 'ans-h2', 'ans-hm1']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

function init() {
  loadPreset($('zpreset').value); fillElementList();
  $('zpreset').addEventListener('change', () => { loadPreset($('zpreset').value); fillElementList(); update(); });
  $('zel').addEventListener('change', () => { sel = +$('zel').value; fillElementList(); update(); });
  for (const id of ['zr', 'zt']) $(id).addEventListener('input', editSelected);
  $('zroc').addEventListener('change', () => { ringIndex = +$('zroc').value; update(); });
  $('z-add-pole').addEventListener('click', () => { poles.push({ r: 0.7, t: 90 }); sel = poles.length - 1; ringIndex = null; fillElementList(); update(); });
  $('z-add-zero').addEventListener('click', () => { zeros.push({ r: 1, t: 90 }); sel = poles.length + zeros.length - 1; ringIndex = null; fillElementList(); update(); });
  $('z-remove').addEventListener('click', () => { const it = items()[sel]; if (!it) return; (it.kind === 'pole' ? poles : zeros).splice(it.i, 1); sel = 0; ringIndex = null; fillElementList(); update(); });
  $('cn').addEventListener('input', () => { try { drawConv(view(poles, zeros, ringIndex)); } catch { /* error shown by update */ } });
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-h0', 'ans-h2', 'ans-hm1'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(update));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', update);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(update, 150); });
  update();
}
if (typeof document !== 'undefined') init();
