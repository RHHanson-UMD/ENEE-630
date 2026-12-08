// Controller for the Kalman one-step predictor lesson. All mathematics lives in kalman-engine.js.
import {run, steadyState, sampleAcf, scalarMap, scalarFixedPoint} from './kalman-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const N_STEPS = 60;
export const DEFAULTS = {q: '0.05', r: '4', k0: '10', seed: 7};
export const PRESETS = {
  base: {q: '0.05', r: '4', k0: '10'},
  model: {q: '0.001', r: '4', k0: '10'},
  sensor: {q: '0.05', r: '0.25', k0: '10'},
  sure: {q: '0.05', r: '4', k0: '0.1'},
};
let rows = null, steady = null, n = 1, lastSeed = DEFAULTS.seed, timer = null;

const minus = s => s.replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const vec = (v, d = 4) => `[${v.map(x => fmt(x, d)).join(', ')}]ᵀ`;
const mat = (A, d = 4) => `[[${A[0].map(x => fmt(x, d)).join(', ')}], [${A[1].map(x => fmt(x, d)).join(', ')}]]`;
const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(c => { if (c.nodeName !== 'title' && c.nodeName !== 'desc') c.remove(); }); }

function niceStep([lo, hi]) {
  const raw = (hi - lo) / 4 || 1, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
function niceTicks([lo, hi]) {
  const st = niceStep([lo, hi]), out = [];
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9 * st; v += st) out.push(Math.abs(v) < 1e-12 * st ? 0 : v);
  return out;
}
/** Ticks over [lo, hi] with labels written to the decimals the step needs, so binary noise such as
 *  0.30000000000000004 never reaches a label and every label parses back to its tick within step/2. */
export function tickLabels([lo, hi]) {
  const step = niceStep([lo, hi]), ticks = niceTicks([lo, hi]);
  let d = Math.max(0, -Math.floor(Math.log10(step)));
  while (d < 10 && Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) > 1e-6) d++;
  return {step, ticks, labels: ticks.map(v => minus((Math.abs(v) < 1e-9 * step ? 0 : v).toFixed(d)))};
}
/** Upper end of both cobweb axes: 15 % above the start, the fixed point and the first iterate. */
export const cobwebTop = (q, r, k0) => Math.max(k0, scalarFixedPoint(1, q, r), scalarMap(1, q, r, k0)) * 1.15;
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const width = svg => Math.max(200, Math.round(svg.getBoundingClientRect().width) || 320);
/** corner: both axes start at the same value, so the x tick row drops 4 units to clear the lowest y tick label, and the frame
 *  grows 8 units so the x title has its own row below the ticks. */
function frame(svg, xr, yr, {W = 520, H = 240, xlabel = 'n', ylabel = '', yticks, ytext = v => minus(String(+v.toPrecision(3))), corner = false} = {}) {
  clear(svg);
  const nw = narrow();
  if (nw) W = width(svg);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const l = 54, r = 14, t = 12, b = (nw ? 44 : 34) + (corner ? 8 : 0), xt = corner ? 19 : 15;
  const px = v => l + (v - xr[0]) / (xr[1] - xr[0] || 1) * (W - l - r), py = v => t + (yr[1] - v) / (yr[1] - yr[0] || 1) * (H - t - b);
  const ink = css('--muted'), line = css('--line'), g = el('g', {'aria-hidden': 'true'});
  for (const yv of yticks ?? niceTicks(yr)) { g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: line, 'stroke-width': Math.abs(yv) < 1e-12 ? 1.4 : 0.6})); g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, ytext(yv))); }
  const XT = tickLabels(xr);
  XT.ticks.forEach((xv, i) => g.append(el('text', {x: px(xv), y: H - b + xt, 'text-anchor': 'middle', 'font-size': 11, fill: ink}, XT.labels[i])));
  g.append(el('text', {x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12, fill: ink}, xlabel));
  if (ylabel && nw) g.append(el('text', {x: l + 6, y: t + 12, 'font-size': 12, fill: ink}, ylabel));
  else if (ylabel) g.append(el('text', {x: 13, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: ink, transform: `rotate(-90 13 ${H / 2})`}, ylabel));
  svg.append(g);
  const body = el('g', {'aria-hidden': 'true'}); svg.append(body);
  return {px, py, body, t, b, H, W, l, r};
}
const path = (pts, {px, py}) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('');

function params() { return {q: Number($('q').value), r: Number($('r').value), k0: Number($('k0').value)}; }
function setValues(v) { for (const [k, val] of Object.entries(v)) { const node = $(k); if (node) node.value = String(val); } }
function readSeed() {
  const s = $('seed').value.trim(), v = Number(s), ok = s !== '' && Number.isInteger(v) && v >= 0 && v <= 4294967295;
  $('seed').setAttribute('aria-invalid', String(!ok)); if (ok) lastSeed = v; return ok;
}

function recompute() {
  stop();
  const okSeed = readSeed();
  $('error').textContent = okSeed ? '' : `Seed must be a whole number from 0 to 4294967295; still using ${lastSeed}.`;
  try { const p = params(); rows = run({...p, N: N_STEPS, seed: lastSeed}); steady = steadyState(p); }
  catch (e) { $('error').textContent = e.message; return; }
  render();
}

function render() {
  const R = rows[n - 1];
  $('out-n').textContent = `${n} of ${N_STEPS}`;
  $('out-g').textContent = vec(R.G);
  $('out-alpha').textContent = `${fmt(R.alpha, 3)}  (variance ${fmt(R.S, 3)})`;
  $('out-ginf').textContent = vec(steady.G);
  const dg = Math.max(Math.abs(R.G[0] - steady.G[0]), Math.abs(R.G[1] - steady.G[1]));
  const z = Math.abs(R.alpha) / Math.sqrt(R.S);
  $('verdict').textContent = `n = ${n}: the gain is ${dg < 1e-3 ? 'within 0.001 of' : fmt(dg, 3) + ' away from'} its steady state. The innovation is ${fmt(z, 2)} predicted standard deviations from zero${z > 2 ? ', an unusually large surprise' : ''}.`;
  $('val-1').textContent = `C K(n,n−1) Cᴴ + Q₂ = ${fmt(R.S)};  G(n) = ${vec(R.G)}`;
  $('val-2').textContent = `y(n) = ${fmt(R.y)},  C x̂(n|𝒴ₙ₋₁) = ${fmt(R.xp[0])};  α(n) = ${fmt(R.alpha)}`;
  $('val-3').textContent = `x̂(n+1|𝒴ₙ) = ${vec(R.xNext)}  (true x(n+1) = ${vec(R.xNextTrue)})`;
  $('val-4').textContent = `K(n) = ${mat(R.Kf)}`;
  $('val-5').textContent = `K(n+1,n) = ${mat(R.Knext)}`;
  drawTrack(); drawInnov(); drawAcf(); drawGain(); drawCov(); drawCobweb();
}

function marker(F) { F.body.append(el('line', {x1: F.px(n), x2: F.px(n), y1: F.t, y2: F.H - F.b, stroke: css('--warm'), 'stroke-width': 1, 'stroke-dasharray': '3 3'})); }

function drawTrack() {
  const shown = rows.slice(0, n);
  const truth = rows.map(r => [r.n + 1, r.xNextTrue[0]]), pred = shown.map(r => [r.n + 1, r.xNext[0]]), sd = shown.map(r => 2 * Math.sqrt(r.Knext[0][0]));
  const ys = [...truth.map(p => p[1]), ...rows.map(r => r.y)];
  const lo = Math.min(...ys), hi = Math.max(...ys), pad = 0.1 * (hi - lo || 1);
  const F = frame($('plot-track'), [1, N_STEPS + 1], [lo - pad, hi + pad], {W: 1040, H: 280, ylabel: 'position'});
  if (pred.length) {
    const up = pred.map(([x, y], i) => [x, y + sd[i]]), dn = pred.map(([x, y], i) => [x, y - sd[i]]).reverse();
    F.body.append(el('path', {d: path(up, F) + path(dn, F).replace(/^M/, 'L') + 'Z', fill: css('--violet'), opacity: 0.18}));
    F.body.append(el('path', {d: path(pred, F), fill: 'none', stroke: css('--violet'), 'stroke-width': 2, 'stroke-dasharray': '7 4'}));
  }
  F.body.append(el('path', {d: path(truth, F), fill: 'none', stroke: css('--ink'), 'stroke-width': 2}));
  for (const r of shown) F.body.append(el('circle', {cx: F.px(r.n), cy: F.py(r.y), r: 3, fill: css('--mint')}));
  marker(F);
  const R = rows[n - 1];
  $('plot-track-d').textContent = `At n = ${n}: true x₁(n+1) = ${fmt(R.xNextTrue[0], 2)}, predicted ${fmt(R.xNext[0], 2)} ± ${fmt(2 * Math.sqrt(R.Knext[0][0]), 2)}.`;
}

function drawInnov() {
  const shown = rows.slice(0, n), lim = Math.max(...rows.map(r => Math.max(Math.abs(r.alpha), 2 * Math.sqrt(r.S)))) * 1.1;
  const F = frame($('plot-innov'), [0, N_STEPS + 1], [-lim, lim], {ylabel: 'α(n)'});
  const band = rows.map(r => [r.n, 2 * Math.sqrt(r.S)]);
  F.body.append(el('path', {d: path(band, F) + path(band.map(([x, y]) => [x, -y]).reverse(), F).replace(/^M/, 'L') + 'Z', fill: css('--violet'), opacity: 0.14}));
  for (const r of shown) F.body.append(el('rect', {x: F.px(r.n) - 2.5, y: Math.min(F.py(0), F.py(r.alpha)), width: 5, height: Math.max(1, Math.abs(F.py(r.alpha) - F.py(0))), fill: Math.abs(r.alpha) > 2 * Math.sqrt(r.S) ? css('--warm') : css('--mint')}));
  marker(F);
  const out = shown.filter(r => Math.abs(r.alpha) > 2 * Math.sqrt(r.S)).length;
  $('plot-innov-d').textContent = `${out} of ${n} innovations fall outside ±2 predicted standard deviations (about 5% expected).`;
}

function drawAcf() {
  const L = 15, F = frame($('plot-acf'), [0, L + 1], [-0.6, 0.6], {xlabel: 'lag', ylabel: 'ACF', yticks: [-0.5, 0, 0.5]});
  if (n < 20) { $('plot-acf-d').textContent = `Shown once n ≥ 20 (now n = ${n}).`; return; }
  const z = rows.slice(0, n).map(r => r.alpha / Math.sqrt(r.S)), acf = sampleAcf(z, L), bnd = 2 / Math.sqrt(n);
  for (const s of [bnd, -bnd]) F.body.append(el('line', {x1: F.px(0), x2: F.px(L + 1), y1: F.py(s), y2: F.py(s), stroke: css('--warm'), 'stroke-dasharray': '5 4'}));
  let out = 0;
  for (let k = 1; k <= L; k++) {
    const v = Math.max(-0.6, Math.min(0.6, acf[k])); if (Math.abs(acf[k]) > bnd) out++;
    F.body.append(el('line', {x1: F.px(k), x2: F.px(k), y1: F.py(0), y2: F.py(v), stroke: css('--mint'), 'stroke-width': 3}));
  }
  $('plot-acf-d').textContent = `${out} of ${L} lags outside ±2/√n = ±${fmt(bnd, 3)} (about 5% expected for white innovations).`;
}

function drawGain() {
  const hi = Math.max(...rows.flatMap(r => r.G), steady.G[0]) * 1.1, lo = Math.min(0, ...rows.flatMap(r => r.G)) * 1.1;
  const F = frame($('plot-gain'), [1, N_STEPS], [lo, hi], {ylabel: 'gain'});
  const shown = rows.slice(0, n);
  for (const [k, dash] of [[0, ''], [1, '6 4']]) {
    F.body.append(el('line', {x1: F.px(1), x2: F.px(N_STEPS), y1: F.py(steady.G[k]), y2: F.py(steady.G[k]), stroke: css('--faint'), 'stroke-width': 0.8}));
    F.body.append(el('path', {d: path(shown.map(r => [r.n, r.G[k]]), F), fill: 'none', stroke: css('--warm'), 'stroke-width': 2, 'stroke-dasharray': dash}));
  }
  marker(F);
  $('plot-gain-d').textContent = `G(${n}) = ${vec(rows[n - 1].G, 3)}; steady state ${vec(steady.G, 3)}.`;
}

function drawCov() {
  const vals = rows.flatMap(r => [r.Knext[0][0], r.Knext[1][1]]).concat([steady.K[0][0], steady.K[1][1]]);
  const lo = Math.floor(Math.log10(Math.min(...vals))), hi = Math.ceil(Math.log10(Math.max(...vals)));
  const F = frame($('plot-cov'), [1, N_STEPS], [lo, hi], {ylabel: 'variance', yticks: Array.from({length: hi - lo + 1}, (_, i) => lo + i), ytext: v => `10${v < 0 ? '⁻' : ''}${String(Math.abs(v)).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])}`});
  const shown = rows.slice(0, n);
  for (const [i, dash] of [[0, ''], [1, '6 4']]) {
    F.body.append(el('line', {x1: F.px(1), x2: F.px(N_STEPS), y1: F.py(Math.log10(steady.K[i][i])), y2: F.py(Math.log10(steady.K[i][i])), stroke: css('--faint'), 'stroke-width': 0.8}));
    F.body.append(el('path', {d: path(shown.map(r => [r.n, Math.log10(r.Knext[i][i])]), F), fill: 'none', stroke: css('--violet'), 'stroke-width': 2, 'stroke-dasharray': dash}));
  }
  marker(F);
  $('plot-cov-d').textContent = `K(${n + 1},${n}) diagonal ${fmt(rows[n - 1].Knext[0][0], 3)} and ${fmt(rows[n - 1].Knext[1][1], 3)}; steady state ${fmt(steady.K[0][0], 3)} and ${fmt(steady.K[1][1], 3)}.`;
}

function drawCobweb() {
  const {q, r, k0} = params(), kstar = scalarFixedPoint(1, q, r);
  const top = cobwebTop(q, r, k0), T = tickLabels([0, top]);
  const F = frame($('plot-cobweb'), [0, top], [0, top], {H: 368, corner: true, xlabel: 'K(n,n−1)', ylabel: 'K(n+1,n)', yticks: T.ticks, ytext: v => T.labels[T.ticks.indexOf(v)]});
  F.body.append(el('path', {d: path([[0, 0], [top, top]], F), stroke: css('--faint'), 'stroke-width': 1.2, fill: 'none'}));
  F.body.append(el('path', {d: path(Array.from({length: 201}, (_, i) => { const k = top * i / 200; return [k, scalarMap(1, q, r, k)]; }), F), stroke: css('--violet'), 'stroke-width': 2.2, fill: 'none'}));
  let k = k0; const pts = [[k, 0]];
  for (let i = 0; i < 12; i++) { const k2 = scalarMap(1, q, r, k); pts.push([k, k2], [k2, k2]); k = k2; }
  F.body.append(el('path', {d: path(pts, F), stroke: css('--warm'), 'stroke-width': 1.5, fill: 'none'}));
  F.body.append(el('circle', {cx: F.px(kstar), cy: F.py(kstar), r: 5, fill: css('--mint')}));
  $('plot-cobweb-d').textContent = `Scalar map with Q₁ = ${q}, Q₂ = ${r}, starting at ${k0}; fixed point ${fmt(kstar, 4)}, reached to ${fmt(Math.abs(k - kstar), 6)} after 12 steps.`;
}

// ---- Stepping ----
function stop() { if (timer) { clearInterval(timer); timer = null; } $('run').textContent = `Run to n = ${N_STEPS}`; }
function goTo(m) { n = Math.max(1, Math.min(N_STEPS, m)); render(); }
function runAll() {
  if (timer) { stop(); return; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { goTo(N_STEPS); return; }
  $('run').textContent = 'Pause';
  timer = setInterval(() => { if (n >= N_STEPS) { stop(); return; } goTo(n + 1); }, 120);
}

function init() {
  setValues(DEFAULTS);
  for (const id of ['q', 'r', 'k0']) $(id).addEventListener('change', recompute);
  $('seed').addEventListener('input', recompute);
  $('step').addEventListener('click', () => { stop(); goTo(n + 1); });
  $('run').addEventListener('click', runAll);
  $('restart').addEventListener('click', () => { stop(); goTo(1); });
  $('reset').addEventListener('click', () => { setValues(DEFAULTS); n = 1; recompute(); });
  document.querySelectorAll('[data-preset],[data-load]').forEach(b => b.addEventListener('click', () => {
    setValues(PRESETS[b.dataset.preset ?? b.dataset.load]); n = 1; recompute();
    if (b.dataset.load) $('experiment').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }));
  new MutationObserver(() => rows && render()).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', () => rows && render());
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(() => rows && render(), 150); });
  recompute();
}
if (typeof document !== 'undefined') init();
