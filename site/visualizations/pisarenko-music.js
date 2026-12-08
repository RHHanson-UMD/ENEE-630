// Controller for the Pisarenko and MUSIC lesson. All mathematics lives in music-engine.js.
import { preset, exactR, trace, eig, project, record, sampleR, zeros, zeroFreq, pseudo, pisarenko, music, peaks, resolves, periodogram, finiteModel, practiceProblem, problemText, solutionText, grade } from './music-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { mM: 6, mk: 1, fN: 32, fsnr: 20, fsep: 0.02, fM: 12, fseed: 7, op: 2 };
export const CLIP_DB = 60;
/** Baseline of the x tick labels below the axis, in SVG units; 20 keeps the first x tick clear of the lowest y tick label. */
export const X_TICK_DROP = 20;
const SLIDERS = ['mM', 'mk', 'fN', 'fsnr', 'fsep', 'fM', 'op'];

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const list = (xs, d = 4) => xs.map(v => fmt(v, d)).join(', ');
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', c: css('--pm3') || '#b6a5fa' });
const PALETTE = ['#8be6d9', '#f2c18c', '#b6a5fa', '#f59ab4', '#9fd36b', '#7fb2f0', '#e8d36b', '#d79bf0', '#6bd3c2', '#f0a77f', '#a3b4c8'];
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
function frame(svg, W0, H0, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, l: l0 = 52 }) {
  const n = narrow(), W = n ? screenW(svg) : W0, H = n ? screenH(W0, H0, W) : H0;
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const lab = v => (typeof v === 'string' ? v : fmt(v, Number.isInteger(v) ? 0 : Math.abs(v) < 1 ? 2 : 1));
  const yt = yticks ?? [y0, y1], l = n ? Math.max(l0, Math.ceil(10 + Math.max(...yt.map(v => tw(lab(v)))))) : l0;
  const r = n ? 18 : 12, t = 12, b = 44, c = C(), px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: H - b, y2: H - b, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const xt = xticks ?? [x0, x1];
  for (const v of n ? thin(xt, px, v => tw(lab(v)), lab) : xt) g.append(el('text', { x: px(v), y: H - b + X_TICK_DROP, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, lab(v)));
  for (const v of n ? thin(yt, py, () => 14, lab) : yt) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, lab(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 5, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); return { g, px, py, c, x0, x1, y0, y1 };
}
const db = v => 10 * Math.log10(Math.max(v, 1e-30));
/** A pseudo-spectrum in dB over [lo, hi], shifted so its maximum is 0 and clipped CLIP_DB below the top. */
function dbCurve(s, lo, hi, n = 1200) {
  const xs = Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n), ys = xs.map(f => db(s(f))), top = Math.max(...ys);
  return xs.map((f, i) => [f, Math.max(-CLIP_DB, ys[i] - top)]);
}
function spectrumPlot(svg, W, H, curves, truth, lo = -0.5, hi = 0.5) {
  const F = frame(svg, W, H, { x0: lo, x1: hi, y0: -CLIP_DB, y1: 3, xlabel: 'f', ylabel: 'dB', xticks: lo === -0.5 ? [-0.5, -0.25, 0, 0.25, 0.5] : [lo, (lo + hi) / 2, hi].map(v => +v.toFixed(3)), yticks: [-60, -40, -20, 0] });
  for (const f of truth) if (f >= lo && f <= hi) F.g.append(el('line', { x1: F.px(f), x2: F.px(f), y1: F.py(-CLIP_DB), y2: F.py(3), stroke: F.c.ink, 'stroke-dasharray': '3 4' }));
  for (const cv of curves) F.g.append(el('path', { d: pathOf(cv.pts.map(([f, y]) => [F.px(f), F.py(y)])), fill: 'none', stroke: cv.color, 'stroke-width': cv.width ?? 2, 'stroke-dasharray': cv.dash ?? '' }));
  return F;
}
/** z-plane with the unit circle, rays at the true angles −2πfᵢ, and zero sets drawn as rings. */
function zPlane(svg, sets, truth) {
  clear(svg); svg.setAttribute('viewBox', '0 0 400 400');
  const c = C(), R = 110, cx = 200, cy = 200, g = el('g', { 'aria-hidden': 'true' }), P = ([re, im]) => [cx + R * re, cy - R * im];
  g.append(el('line', { x1: 10, x2: 390, y1: cy, y2: cy, stroke: c.line })); g.append(el('line', { x1: cx, x2: cx, y1: 10, y2: 390, stroke: c.line }));
  g.append(el('circle', { cx, cy, r: R, fill: 'none', stroke: c.ink, 'stroke-dasharray': '5 4' }));
  for (const f of truth) { const t = -2 * Math.PI * f; g.append(el('line', { x1: cx, y1: cy, x2: cx + 1.6 * R * Math.cos(t), y2: cy - 1.6 * R * Math.sin(t), stroke: c.ink, opacity: 0.5 })); }
  sets.forEach(({ zs, color }) => zs.forEach(z => { const [x, y] = P(z); if (x > 4 && x < 396 && y > 4 && y < 396) g.append(el('circle', { cx: x, cy: y, r: 6, fill: 'none', stroke: color, 'stroke-width': 2.2 })); }));
  svg.append(g);
}

// ---------------------------------------------------------------- 1–3 exact model

export function modelState(key, M) {
  const m = preset(key), p = m.f.length, Mu = Math.max(M, p + 1), R = exactR(m, Mu), E = eig(R);
  return { m, p, M: Mu, raised: Mu !== M, R, E, tr: Mu * (m.A.reduce((s, a) => s + a * a, 0) + m.s2) };
}
let state = null;
function updateModel() {
  const S = state = modelState($('mpreset').value, +$('mM').value);
  if (S.raised) $('mM').value = String(S.M);
  $('merror').textContent = S.raised ? `M raised to p + 1 = ${S.M}, the smallest size with a noise subspace.` : '';
  const { m, p, M, E } = S;
  $('m-sum').textContent = fmt(E.values.reduce((s, v) => s + v, 0), 4); $('m-trace').textContent = fmt(S.tr, 4);
  $('m-noise').textContent = list(E.values.slice(0, M - p), 4); $('m-signal').textContent = list(E.values.slice(M - p), 3);
  const top = Math.max(...E.values) * 1.1, F = frame($('plot-eig'), 520, 320, { x0: 0.3, x1: M + 0.7, y0: 0, y1: top, xlabel: 'k', xticks: Array.from({ length: M }, (_, i) => i + 1), yticks: [0, +(top / 2).toFixed(2), +top.toFixed(2)] });
  const bw = narrow() ? Math.min(24, 0.7 * (F.px(2) - F.px(1))) : 24;
  E.values.forEach((v, k) => F.g.append(el('rect', { x: F.px(k + 1) - bw / 2, y: F.py(v), width: bw, height: Math.max(1, F.py(0) - F.py(v)), fill: k < M - p ? F.c.b : F.c.a })));
  F.g.append(el('line', { x1: F.px(0.3), x2: F.px(M + 0.7), y1: F.py(m.s2), y2: F.py(m.s2), stroke: F.c.b, 'stroke-dasharray': '6 4' }));
  // orthogonality bars
  const vals = E.vectors.map(v => m.f.map(f => Math.hypot(...project(f, v)))), vmax = Math.max(...vals.flat()) * 1.1 || 1;
  const G = frame($('plot-orth'), 520, 320, { x0: 0.3, x1: M + 0.7, y0: 0, y1: vmax, xlabel: 'k', xticks: Array.from({ length: M }, (_, i) => i + 1), yticks: [0, +vmax.toFixed(2)] });
  const gw = narrow() ? Math.min(30, 0.8 * (G.px(2) - G.px(1))) : 30, w = gw / p;
  vals.forEach((row, k) => row.forEach((v, i) => G.g.append(el('rect', { x: G.px(k + 1) - gw / 2 + i * w, y: G.py(v), width: w - 1, height: Math.max(0.5, G.py(0) - G.py(v)), fill: PALETTE[i] }))));
  G.g.append(el('line', { x1: G.px(M - p + 0.5), x2: G.px(M - p + 0.5), y1: G.py(0), y2: G.py(vmax), stroke: G.c.ink, 'stroke-dasharray': '4 4' }));
  updatePisarenko(); updateMusic();
}
function updatePisarenko() {
  const { m } = state, P = pisarenko(m);
  $('p-lmin').textContent = `${fmt(P.lambdaMin, 6)} (σ_w² = ${m.s2})`; $('p-freqs').textContent = list(P.freqs, 6); $('p-true').textContent = list([...m.f].sort((a, b) => a - b), 6);
  $('p-rad').textContent = Math.max(...P.zeros.map(z => Math.abs(Math.hypot(...z) - 1))).toExponential(1).replace('-', '−');
  zPlane($('plot-pz'), [{ zs: P.zeros, color: C().a }], m.f);
  spectrumPlot($('plot-ps'), 520, 400, [{ pts: dbCurve(P.spectrum, -0.5, 0.5), color: C().a }], m.f);
}
function updateMusic() {
  const { m, p, M, R } = state, Mu = music(R, p), nNoise = M - p;
  $('mk').max = String(nNoise); if (+$('mk').value > nNoise) $('mk').value = String(nNoise); $('mk').disabled = !$('msingle').checked; $('mk-value').textContent = $('mk').value;
  const single = $('msingle').checked, k = +$('mk').value - 1, s = single ? f => pseudo(f, [Mu.noise[k]]) : Mu.spectrum;
  $('u-count').textContent = String(nNoise); $('u-peaks').textContent = list(peaks(Mu.spectrum, p), 5);
  const extra = Mu.zerosEach.flatMap(zs => zs.filter(z => !m.f.some(f => Math.abs(Math.hypot(...z) - 1) < 1e-5 && Math.abs(zeroFreq(z) - f) < 1e-5)));
  $('u-extra').textContent = extra.length ? `|z| = ${fmt(extra.reduce((b, z) => (Math.abs(Math.hypot(...z) - 1) < Math.abs(Math.hypot(...b) - 1) ? z : b)).reduce((a, v) => Math.hypot(a, v), 0), 3)}` : 'none (M = p + 1)';
  $('u-caption').textContent = single ? `Pseudo-spectrum of noise eigenvector ${k + 1} alone, dB` : 'MUSIC pseudo-spectrum, dB';
  zPlane($('plot-uz'), Mu.zerosEach.map((zs, i) => ({ zs, color: PALETTE[i % PALETTE.length] })).filter((_, i) => !single || i === k), m.f);
  spectrumPlot($('plot-us'), 520, 400, [{ pts: dbCurve(s, -0.5, 0.5), color: single ? PALETTE[k % PALETTE.length] : C().a }], m.f);
}

// ---------------------------------------------------------------- 4 finite data

/** The size actually used: at most N/2, so that R̂ averages K = N − M + 1 ≥ M tap vectors and has full rank. */
export const effectiveM = (M, N) => Math.max(3, Math.min(M, Math.floor(N / 2)));
export function finiteState(N, snr, sep, M, seed, pGuess = 2) {
  const m = finiteModel(sep, snr), x = record(m, N, seed), Rh = sampleR(x, M), Mu = music(Rh, 2), pg = periodogram(x), tol = sep / 4;
  return { m, x, Rh, Mu, pg, tol, musicOk: resolves(Mu.spectrum, m.f, tol), pgOk: resolves(pg, m.f, tol), guess: music(Rh, Math.min(pGuess, M - 1)) };
}
const seedOk = () => { const s = $('fseed').value.trim(), n = Number(s), ok = s !== '' && Number.isInteger(n) && n >= 0 && n <= 4294967295; $('fseed').setAttribute('aria-invalid', String(!ok)); return ok ? n : null; };
function updateFinite() {
  const seed = seedOk();
  if (seed == null) { $('ferror').textContent = 'The seed must be a whole number from 0 to 4294967295.'; return; }
  const N = +$('fN').value, sep = +$('fsep').value, M = effectiveM(+$('fM').value, N);
  $('ferror').textContent = M < +$('fM').value ? `Using M = ${M}, so that R̂ averages K = N − M + 1 = ${N - M + 1} tap vectors, at least M.` : '';
  $('op').max = String(Math.min(4, M - 1)); if (+$('op').value > M - 1) $('op').value = String(M - 1);
  const S = finiteState(N, +$('fsnr').value, sep, M, seed, +$('op').value), noise = S.Mu.values.slice(0, S.Rh.length - 2);
  $('f-ray').textContent = `${fmt(1 / N, 4)} against ${fmt(sep, 3)}`; $('f-pg').textContent = S.pgOk ? 'yes' : 'no'; $('f-mu').textContent = S.musicOk ? 'yes' : 'no';
  $('f-noise').textContent = `${fmt(Math.min(...noise), 4)} to ${fmt(Math.max(...noise), 4)} (σ_w² = ${fmt(S.m.s2, 4)})`;
  zPlane($('plot-fz'), S.Mu.zerosEach.map((zs, i) => ({ zs, color: PALETTE[i % PALETTE.length] })), S.m.f);
  const half = Math.max(3 * sep, 0.08), lo = 0.2 - half, hi = 0.2 + half;
  spectrumPlot($('plot-fs'), 520, 400, [{ pts: dbCurve(S.Mu.spectrum, lo, hi, 600), color: C().a, width: 2.4 }, { pts: dbCurve(S.pg, lo, hi, 600), color: C().b, dash: '7 5' }], S.m.f, lo, hi);
  // model order card
  const v = S.guess.values, ratios = v.slice(1).map((x, i) => x / v[i]), at = ratios.indexOf(Math.max(...ratios));
  $('o-gap').textContent = `${ratios[at] >= 1e4 ? ratios[at].toExponential(1) : fmt(ratios[at], 1)}, which suggests p = ${v.length - 1 - at}`;
  const pk = peaks(S.guess.spectrum, S.guess.signal.length);
  $('o-peaks').textContent = list(pk, 4);
  spectrumPlot($('plot-o'), 1040, 260, [{ pts: dbCurve(S.guess.spectrum, -0.5, 0.5), color: C().c }], S.m.f);
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-lmax', 'ans-lmin', 'ans-angle']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function syncOutputs() { for (const k of SLIDERS) $(`${k}-value`).textContent = minus($(k).value); }
function redrawAll() { syncOutputs(); updateModel(); updateFinite(); syncOutputs(); }
function init() {
  $('mpreset').addEventListener('change', () => { updateModel(); syncOutputs(); });
  $('mM').addEventListener('input', () => { updateModel(); syncOutputs(); });
  $('msingle').addEventListener('change', updateMusic); $('mk').addEventListener('input', () => { syncOutputs(); updateMusic(); });
  for (const k of ['fN', 'fsnr', 'fsep', 'fM', 'op']) $(k).addEventListener('input', () => { updateFinite(); syncOutputs(); });
  $('fseed').addEventListener('change', updateFinite);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-lmax', 'ans-lmin', 'ans-angle'], ok = grade(practice.answers, ids.map(id => $(id).value));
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
