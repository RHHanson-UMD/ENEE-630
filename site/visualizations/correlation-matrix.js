// Controller for the correlation-matrix lesson. All mathematics lives in correlation-engine.js.
import {
  model, corrMatrix, structureChecks, hermitianEig, steering, alignment, numericRank, psdRange, eigenvalueFill, partition,
  ERGODIC, sampleMeanMse, realization, runningMean, monteCarloMse, practiceProblem, problemText, solutionText, grade,
} from './correlation-engine.js';
export { problemText, solutionText, grade };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { model: 'ar1', mmu: 0.8, mp: 0.65, mb: 0.7, mf0: 0.15, mB: 2, ms2: 1, mM: 8, hf0: 0.22, hB: 1.5, hs2: 0.4, hM: 10, pM: 3, eN: 600, eseed: 4 };
export const MC_PATHS = 300, PATHS = 5;

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const cfmt = ([re, im], d = 2) => (Math.abs(im) < 0.5 * 10 ** -d ? fmt(re, d) : `${fmt(re, d)}${im < 0 ? '−' : '+'}${fmt(Math.abs(im), d)}j`);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', text: css('--ink') || '#eef', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', c: css('--cm3') || '#b6a5fa' });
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
function frame(svg, W0, H0, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, logx, logy, l: l0 = 52 }) {
  const n = narrow(), W = n ? screenW(svg) : W0, H = n ? screenH(W0, H0, W) : H0;
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const lab = v => (logx || logy ? (Math.abs(v) >= 1000 || Math.abs(v) < 0.01 ? v.toExponential(0).replace('-', '−') : String(+v.toPrecision(3))) : fmt(v, Number.isInteger(v) ? 0 : 2));
  const xl = v => (typeof v === 'number' ? lab(v) : v), yt = yticks ?? [y0, y1], l = n ? Math.max(l0, Math.ceil(10 + Math.max(...yt.map(v => tw(lab(v)))))) : l0;
  const tx = v => (logx ? Math.log10(v) : v), ty = v => (logy ? Math.log10(v) : v), r = n ? 18 : 12, t = 12, b = 44, c = C();
  const px = x => l + (tx(x) - tx(x0)) / (tx(x1) - tx(x0)) * (W - l - r), py = y => t + (ty(y1) - ty(y)) / (ty(y1) - ty(y0)) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: H - b, y2: H - b, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const xt = xticks ?? [x0, x1];
  for (const v of n ? thin(xt, px, v => tw(xl(v)), xl) : xt) g.append(el('text', { x: px(v), y: H - b + 18, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, xl(v)));
  for (const v of n ? thin(yt, py, () => 14, lab) : yt) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, lab(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 5, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); return { g, px, py, c };
}
const W2 = () => (narrow() ? 420 : 520);

// ---------------------------------------------------------------- 1. builder

export function readModel() {
  const key = $('model').value, s2 = +$('ms2').value;
  const params = { whiteMean: { mu: +$('mmu').value, s2 }, ar1: { p: +$('mp').value, s2 }, ma1: { b: +$('mb').value, s2 }, harmonic: { f0: +$('mf0').value, B: +$('mB').value }, harmonicNoise: { f0: +$('mf0').value, B: +$('mB').value, s2 } }[key];
  return model(key, params);
}
export function modelText(mod) {
  const P = mod.params;
  return {
    whiteMean: `u[n] = ${fmt(P.mu, 1)} + v[n], v white with variance ${fmt(P.s2, 1)}: r[k] = σ²δ[k] + μ², so R = σ²I + μ²11ᵀ.`,
    ar1: `u[n] = ${fmt(P.p, 2)}·u[n−1] + v[n], var v = ${fmt(P.s2, 1)}, started in its stationary law. Its r[k] values fill the diagonals of the heat map.`,
    ma1: `u[n] = v[n] ${P.b < 0 ? '−' : '+'} ${fmt(Math.abs(P.b), 2)}·v[n−1], var v = ${fmt(P.s2, 1)}: r[0] = σ²(1 + b²), r[±1] = σ²b, r[k] = 0 otherwise.`,
    harmonic: `u[n] = A e^{j2π·${fmt(P.f0, 2)}·n}, E|A|² = ${fmt(P.B, 1)}: r[k] = B e^{j2πf₀k}.`,
    harmonicNoise: `u[n] = A e^{j2π·${fmt(P.f0, 2)}·n} + v[n], E|A|² = ${fmt(P.B, 1)}, var v = ${fmt(P.s2, 1)}: r[k] = B e^{j2πf₀k} + σ²δ[k].`,
  }[mod.key];
}
function heatColor(v, top) { // diverging: negative warm, positive mint
  const t = Math.max(-1, Math.min(1, v / (top || 1))), base = [26, 32, 46], pos = [139, 230, 217], neg = [242, 193, 140], c = base.map((b, i) => Math.round(b + ((t >= 0 ? pos : neg)[i] - b) * Math.abs(t)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function drawStems(svg, values, { W = W2(), H = 400, line: hline } = {}) {
  const top = Math.max(1e-9, ...values, hline ?? 0) * 1.1, n = values.length;
  const F = frame(svg, W, H, { x0: 0.5, x1: n + 0.5, y0: 0, y1: top, xlabel: 'index', xticks: n > 12 ? [1, Math.ceil(n / 2), n] : values.map((_, i) => i + 1), yticks: [0, top / 2, top].map(v => +v.toPrecision(2)) });
  if (hline != null) F.g.append(el('line', { x1: F.px(0.5), x2: F.px(n + 0.5), y1: F.py(hline), y2: F.py(hline), stroke: F.c.b, 'stroke-width': 1.5, 'stroke-dasharray': '6 5' }));
  values.forEach((v, i) => { F.g.append(el('line', { x1: F.px(i + 1), x2: F.px(i + 1), y1: F.py(0), y2: F.py(Math.max(0, v)), stroke: F.c.a, 'stroke-width': 2 })); F.g.append(el('circle', { cx: F.px(i + 1), cy: F.py(Math.max(0, v)), r: 4, fill: F.c.a })); });
}
function modelControls() {
  const key = $('model').value;
  document.querySelectorAll('[data-model]').forEach(l => { l.hidden = !l.dataset.model.split(' ').includes(key); });
  for (const id of ['mmu', 'mp', 'mb', 'mf0', 'mB', 'ms2', 'mM']) $(`${id}-value`).textContent = minus($(id).value);
}
function updateBuilder() {
  modelControls();
  let mod; try { mod = readModel(); $('merror').textContent = ''; } catch (e) { $('merror').textContent = e.message; return null; }
  const M = +$('mM').value, R = corrMatrix(mod, M), S = structureChecks(R), E = hermitianEig(R);
  $('mmodel').textContent = modelText(mod);
  $('m-herm').textContent = S.hermitianError.toExponential(1).replace('-', '−'); $('m-toep').textContent = S.toeplitzError.toExponential(1).replace('-', '−');
  $('m-eig').textContent = `${fmt(E.values[0], 4)}, ${fmt(E.values[M - 1], 4)}`; $('m-rank').textContent = `${numericRank(E.values)} of ${M}`;
  $('heat-cap').textContent = mod.complex ? 'Color: Re R[i][j] (R is complex here; Im R is antisymmetric). Each diagonal is one value of r[k].' : 'Color: R[i][j]. Each diagonal is one value of r[k].';
  const svg = $('plot-heat'); clear(svg); const S0 = 400, cell = S0 / M, top = Math.max(...R.flat().map(z => Math.abs(z[0]))), g = el('g', { 'aria-hidden': 'true' });
  R.forEach((row, i) => row.forEach((z, j) => g.append(el('rect', { x: j * cell, y: i * cell, width: cell + 0.4, height: cell + 0.4, fill: heatColor(z[0], top) }))));
  svg.append(g);
  drawStems($('plot-eig'), E.values);
  updatePsd(mod, M); updatePartition(mod);
  return mod;
}

// ---------------------------------------------------------------- 2. PSD

let fillCache = { key: '', fill: null };
function updatePsd(mod, M) {
  const { min, max, continuousMax } = psdRange(mod), key = JSON.stringify([mod.key, mod.params]);
  if (fillCache.key !== key) fillCache = { key, fill: eigenvalueFill(mod, 32) };
  const fill = fillCache.fill, cur = fill[M - 1].values;
  $('p-range').textContent = `${fmt(min, 3)}, ${fmt(max, 3)}`; $('p-eig').textContent = `[${fmt(cur[0], 3)}, ${fmt(cur[M - 1], 3)}]`;
  const inside = fill.every(f => f.values.every(v => v >= min - 1e-9 && v <= max + 1e-9));
  $('psdstatus').textContent = (inside ? `Every eigenvalue for M = 1 to 32 lies in [min P, max P].` : 'An eigenvalue falls outside [min P, max P].')
    + (mod.lines.length ? ` This model has a spectral line, so max P = ∞ and only the lower bound constrains the eigenvalues${mod.key === 'whiteMean' ? '; the line at ω = 0 is the mean.' : '.'}` : '');
  const W = W2(), ws = Array.from({ length: 401 }, (_, i) => -Math.PI + 2 * Math.PI * i / 400), topP = Math.max(continuousMax, ...cur, ...mod.lines.map(l => l.power), 1e-6) * 1.15;
  const F = frame($('plot-psd'), W, 360, { x0: -Math.PI, x1: Math.PI, y0: 0, y1: topP, xlabel: 'ω', xticks: [-Math.PI, 0, Math.PI].map(v => v), yticks: [0, +(topP / 2).toPrecision(2), +topP.toPrecision(2)] });
  F.g.append(el('path', { d: pathOf(ws.map(w => [F.px(w), F.py(mod.psd(w))])), fill: 'none', stroke: F.c.a, 'stroke-width': 2.2 }));
  for (const L of mod.lines) { const x = F.px(((L.w + Math.PI) % (2 * Math.PI)) - Math.PI); F.g.append(el('line', { x1: x, x2: x, y1: F.py(mod.psd(L.w)), y2: F.py(topP * 0.95), stroke: F.c.b, 'stroke-width': 2.5 })); F.g.append(el('path', { d: `M${x - 6},${F.py(topP * 0.95) + 10}L${x},${F.py(topP * 0.95)}L${x + 6},${F.py(topP * 0.95) + 10}`, fill: 'none', stroke: F.c.b, 'stroke-width': 2.5 })); }
  for (const v of [min, max]) if (Number.isFinite(v)) F.g.append(el('line', { x1: F.px(-Math.PI), x2: F.px(Math.PI), y1: F.py(v), y2: F.py(v), stroke: F.c.c, 'stroke-width': 1.5, 'stroke-dasharray': '6 5' }));
  const topE = Math.max(...fill[31].values, Number.isFinite(max) ? max : 0) * 1.1;
  const G = frame($('plot-fill'), W, 360, { x0: 0, x1: 33, y0: 0, y1: topE, xlabel: 'M', xticks: [1, 8, 16, 24, 32], yticks: [0, +(topE / 2).toPrecision(2), +topE.toPrecision(2)] });
  for (const v of [min, max]) if (Number.isFinite(v)) G.g.append(el('line', { x1: G.px(0), x2: G.px(33), y1: G.py(v), y2: G.py(v), stroke: G.c.c, 'stroke-width': 1.5, 'stroke-dasharray': '6 5' }));
  fill.forEach(f => f.values.forEach(v => G.g.append(el('circle', { cx: G.px(f.M), cy: G.py(Math.max(0, v)), r: f.M === M ? 3.5 : 2, fill: f.M === M ? 'none' : G.c.a, stroke: f.M === M ? G.c.b : 'none', 'stroke-width': 1.6 }))));
}

// ---------------------------------------------------------------- 3. rank

export const wrap = t => { let x = ((t + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; if (x <= -Math.PI + 1e-12) x = Math.PI; return x; };
export function rankState(f0, B, s2, M) {
  const mod = s2 > 0 ? model('harmonicNoise', { f0, B, s2 }) : model('harmonic', { f0, B }), E = hermitianEig(corrMatrix(mod, M)), q = E.vectors[M - 1];
  const phase = q.map(z => wrap(Math.atan2(z[1], z[0]) - Math.atan2(q[0][1], q[0][0])));
  return { E, q, phase, rank: numericRank(E.values), align: alignment(q, steering(2 * Math.PI * f0, M)) };
}
function updateRank() {
  for (const id of ['hf0', 'hB', 'hs2', 'hM']) $(`${id}-value`).textContent = minus($(id).value);
  const f0 = +$('hf0').value, B = +$('hB').value, s2 = +$('hs2').value, M = +$('hM').value, S = rankState(f0, B, s2, M), rest = S.E.values.slice(0, M - 1);
  $('h-rank').textContent = `${S.rank} of ${M}`; $('h-top').textContent = `${fmt(S.E.values[M - 1], 4)}; ${fmt(s2 + M * B, 4)}`;
  $('h-rest').textContent = rest.length ? `${fmt(Math.min(...rest), 4)} to ${fmt(Math.max(...rest), 4)} (${rest.length} of them)` : 'none';
  $('h-align').textContent = fmt(S.align, 6);
  drawStems($('plot-heig'), S.E.values, { H: 340, line: s2 });
  const F = frame($('plot-hvec'), W2(), 340, { x0: -0.5, x1: M - 0.5, y0: -Math.PI, y1: Math.PI, xlabel: 'm', ylabel: 'phase', xticks: [0, M - 1], yticks: [-Math.PI, 0, Math.PI] });
  const ms = Array.from({ length: M }, (_, m) => m);
  ms.forEach(m => { const t = wrap(-2 * Math.PI * f0 * m); F.g.append(el('rect', { x: F.px(m) - 5, y: F.py(t) - 5, width: 10, height: 10, fill: 'none', stroke: F.c.b, 'stroke-width': 1.6 })); });
  ms.forEach(m => F.g.append(el('circle', { cx: F.px(m), cy: F.py(S.phase[m]), r: 3.5, fill: F.c.a })));
}

// ---------------------------------------------------------------- 4. partition

function fillTable(tbody, R, mark) {
  tbody.replaceChildren(...R.map((row, i) => { const tr = document.createElement('tr'); row.forEach((z, j) => { const td = document.createElement('td'); td.textContent = cfmt(z, 2); const m = mark(i, j); if (m) td.dataset[m] = 'true'; tr.append(td); }); return tr; }));
}
function updatePartition(mod) {
  const M = +$('pM').value; $('pM-value').textContent = String(M);
  const P = partition(mod, M);
  fillTable($('pt-old'), P.R1, (i, j) => (i < M && j < M ? 'block' : i === M && j === M ? 'corner' : null));
  fillTable($('pt-new'), P.R1, (i, j) => (i > 0 && j > 0 ? 'block' : i === 0 && j === 0 ? 'corner' : null));
  fillTable($('pt-back'), P.backward, () => null);
  const same = P.backward.every((row, i) => row.every((z, j) => Math.abs(z[0] - P.transpose[i][j][0]) < 1e-12 && Math.abs(z[1] - P.transpose[i][j][1]) < 1e-12));
  $('pstatus').textContent = `Both highlighted blocks equal R_${M}, and the corners equal r[0] = ${cfmt(mod.r(0), 3)}. The backward-ordered matrix ${same ? 'equals' : 'differs from'} Rᵀ${mod.complex ? ', which for this complex process differs from R.' : ', which equals R for a real process.'}`;
}

// ---------------------------------------------------------------- 5. ergodicity

let mcCache = { seed: -1, N: 0, pts: null };
export const MC_SIZES = [20, 50, 100, 200, 500, 1000, 2000];
function updateErgodic() {
  $('eN-value').textContent = $('eN').value;
  const N = +$('eN').value, seed = Number($('eseed').value);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) { $('eerror').textContent = 'The seed must be a whole number from 0 to 4294967295.'; return; }
  $('eerror').textContent = '';
  const exact = k => sampleMeanMse(ERGODIC[k].c, N);
  $('e-mse').textContent = `${fmt(exact('decaying'), 4)}, ${fmt(exact('offset'), 4)}`;
  if (mcCache.seed !== seed) mcCache = { seed, pts: MC_SIZES.map(n => ({ n, d: monteCarloMse('decaying', n, MC_PATHS, seed), o: monteCarloMse('offset', n, MC_PATHS, seed) })) };
  const mcAtN = [monteCarloMse('decaying', N, MC_PATHS, seed + 1), monteCarloMse('offset', N, MC_PATHS, seed + 1)];
  $('e-mc').textContent = `${fmt(mcAtN[0], 4)}, ${fmt(mcAtN[1], 4)}`;
  const W = W2(), ns = Array.from({ length: 80 }, (_, i) => Math.round(10 * 200 ** (i / 79)));
  const F = frame($('plot-mse'), W, 360, { x0: 10, x1: 2000, y0: 0.003, y1: 2, xlabel: 'N', xticks: [10, 100, 1000], yticks: [0.01, 0.1, 1], logx: true, logy: true });
  for (const [k, dash] of [['decaying', null], ['offset', '7 5']]) F.g.append(el('path', { d: pathOf(ns.map(n => [F.px(n), F.py(sampleMeanMse(ERGODIC[k].c, n))])), fill: 'none', stroke: k === 'decaying' ? F.c.a : F.c.b, 'stroke-width': 2.2, ...(dash ? { 'stroke-dasharray': dash } : {}) }));
  for (const p of mcCache.pts) { F.g.append(el('circle', { cx: F.px(p.n), cy: F.py(p.d), r: 3.5, fill: F.c.a })); F.g.append(el('circle', { cx: F.px(p.n), cy: F.py(p.o), r: 3.5, fill: F.c.b })); }
  F.g.append(el('line', { x1: F.px(N), x2: F.px(N), y1: F.py(2), y2: F.py(0.003), stroke: F.c.ink, 'stroke-dasharray': '3 4' }));
  const paths = ['decaying', 'offset'].flatMap(k => Array.from({ length: PATHS }, (_, i) => ({ k, m: runningMean(realization(k, N, (seed * 7919 + i * 31 + (k === 'offset' ? 17 : 0)) >>> 0)) })));
  const ext = Math.max(1.6, ...paths.flatMap(p => p.m.slice(Math.min(5, N - 1)).map(v => Math.abs(v - 1)))) , lo = 1 - Math.min(ext, 2), hi = 1 + Math.min(ext, 2);
  const G = frame($('plot-paths'), W, 360, { x0: 1, x1: N, y0: lo, y1: hi, xlabel: 'n', xticks: [1, N], yticks: [+lo.toFixed(1), 1, +hi.toFixed(1)] });
  G.g.append(el('line', { x1: G.px(1), x2: G.px(N), y1: G.py(1), y2: G.py(1), stroke: G.c.text, 'stroke-width': 1.2 }));
  const step = Math.max(1, Math.floor(N / 300));
  for (const p of paths) G.g.append(el('path', { d: pathOf(p.m.map((v, i) => [i, v]).filter(([i]) => i % step === 0 || i === N - 1).map(([i, v]) => [G.px(i + 1), G.py(Math.max(lo, Math.min(hi, v)))])), fill: 'none', stroke: p.k === 'decaying' ? G.c.a : G.c.b, 'stroke-width': 1.6, ...(p.k === 'offset' ? { 'stroke-dasharray': '6 4' } : {}) }));
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-r0', 'ans-r1', 'ans-lmin', 'ans-lmax']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function redrawAll() { updateBuilder(); updateRank(); updateErgodic(); }
function init() {
  $('model').addEventListener('change', updateBuilder);
  for (const id of ['mmu', 'mp', 'mb', 'mf0', 'mB', 'ms2', 'mM']) $(id).addEventListener('input', updateBuilder);
  for (const id of ['hf0', 'hB', 'hs2', 'hM']) $(id).addEventListener('input', updateRank);
  $('pM').addEventListener('input', () => { try { updatePartition(readModel()); } catch (e) { $('merror').textContent = e.message; } });
  $('eN').addEventListener('input', updateErgodic); $('eseed').addEventListener('input', updateErgodic);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-r0', 'ans-r1', 'ans-lmin', 'ans-lmax'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 4 ? 'All four correct.' : `${right} of 4 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redrawAll, 150); });
  redrawAll();
}
if (typeof document !== 'undefined') init();
