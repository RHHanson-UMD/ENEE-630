// Controller for the decimation lesson. All mathematics lives in decimation-engine.js.
import {SHAPES, GRID, analyze, X, term, decimatedSpectrum, sequence, comb, practiceProblem} from './decimation-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const PI = Math.PI;
export const DEFAULTS = {factor: 4, edge: 12, shape: 'triangle', filter: false};
export const PRESETS = {
  safe: {factor: 4, edge: 12, shape: 'triangle', filter: false},
  alias: {factor: 4, edge: 20, shape: 'triangle', filter: false},
  touch: {factor: 3, edge: 20, shape: 'triangle', filter: false},
  skew: {factor: 3, edge: 27, shape: 'skew', filter: false},
  twoband: {factor: 2, edge: 42, shape: 'twoband', filter: false},
  filtered: {factor: 4, edge: 20, shape: 'triangle', filter: true},
};
let practice = null, practiceN = 1;

const minus = s => s.replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** jπ/60 as a reduced fraction of π, e.g. 12 → "π/5", 40 → "2π/3". */
export function fracPi(j, den = GRID) {
  const g = gcd(j, den), p = j / g, q = den / g;
  return `${p === 1 ? '' : p}π${q === 1 ? '' : '/' + q}`;
}
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const copyColor = k => css(`--dc${k}`) || '#8be6d9';
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function html(tag, attrs = {}, text) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }

const OMEGA_TICKS = [[-PI, '−π'], [-PI / 2, '−π/2'], [0, '0'], [PI / 2, 'π/2'], [PI, 'π']];
function frame(svg, yr, {W = 1040, H = 230, top = 12, bottom = 34, xr = [-PI, PI], xticks = OMEGA_TICKS, xlabel = 'ω (rad/sample)', clearFirst = true, yticks} = {}) {
  if (clearFirst) clear(svg);
  const l = 54, r = 14;
  const px = v => l + (v - xr[0]) / (xr[1] - xr[0]) * (W - l - r);
  const py = v => top + (yr[1] - v) / (yr[1] - yr[0] || 1) * (H - top - bottom);
  const ink = css('--muted') || '#aab', line = css('--line') || '#333';
  const g = el('g', {'aria-hidden': 'true'});
  for (const yv of yticks ?? [yr[0], (yr[0] + yr[1]) / 2, yr[1]]) {
    g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: line, 'stroke-width': Math.abs(yv) < 1e-12 ? 1.4 : 0.7}));
    g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, fmt(yv, 3)));
  }
  for (const [xv, lab] of xticks) g.append(el('text', {x: px(xv), y: H - bottom + 15, 'text-anchor': 'middle', 'font-size': 11, fill: ink}, lab));
  if (xlabel) g.append(el('text', {x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12, fill: ink}, xlabel));
  svg.append(g);
  const body = el('g', {'aria-hidden': 'true'});
  svg.append(body);
  return {px, py, body, W, H, l, r, top, bottom};
}
const path = (pts, {px, py}) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('');
// Midpoint grid on [−π, π]: never lands on ω = ±π, where an ideal filter's two cut edges meet.
const GRID_PTS = Array.from({length: 1200}, (_, i) => -PI + 2 * PI * (i + 0.5) / 1200);
function vline(F, x, color, dash = '6 5') { F.body.append(el('line', {x1: F.px(x), x2: F.px(x), y1: F.top, y2: F.H - F.bottom, stroke: color, 'stroke-width': 1.3, 'stroke-dasharray': dash})); }

function read() {
  return {M: Number($('factor').value), j: Number($('edge').value), shape: $('shape').value, filter: $('filter').checked};
}
function setValues(v) {
  $('factor').value = String(v.factor); $('edge').value = String(v.edge); $('shape').value = v.shape; $('filter').checked = !!v.filter;
}

function update() {
  const {M, j, shape, filter} = read();
  $('factor-value').textContent = String(M);
  $('edge-value').textContent = fracPi(j);
  let A;
  try { A = analyze({shape, M, j, filter}); $('error').textContent = ''; } catch (e) { $('error').textContent = e.message; return; }
  $('out-limit').textContent = fracPi(GRID / M);
  $('out-stretch').textContent = fracPi(M * j);
  $('out-alias').textContent = A.overlap.aliased ? 'yes' : 'no';
  $('out-dev').textContent = fmt(A.deviation, 4);
  const notes = [];
  const rel = j * M === GRID ? `ω₀ = π/M = ${fracPi(j)}` : j * M > GRID ? `ω₀ = ${fracPi(j)} > π/M = ${fracPi(GRID / M)}` : `ω₀ = ${fracPi(j)} < π/M = ${fracPi(GRID / M)}`;
  if (filter) notes.push(`${rel}. The filter keeps |ω| < π/M only, so no copies overlap${A.conditionAliases ? ', but the part of X beyond π/M is lost' : ' and, since the band already fits, nothing is lost'}.`);
  else if (A.overlap.aliased) notes.push(`${rel}: the copies overlap on ${fmt(A.overlap.measure / PI, 3)}π of [−π, π], and Y_D differs from the stretch by up to ${fmt(A.deviation, 4)}.`);
  else if (j * M === GRID) notes.push(`${rel}: the copies touch at ω = ±π, where both are zero. No aliasing.`);
  else notes.push(`${rel}: only the k = 0 term reaches [−π, π]. No aliasing; Y_D is X stretched by ${M} and scaled by 1/${M}.`);
  $('verdict').textContent = notes.join(' ');
  drawInput(A); drawTerms(A); drawSum(A); drawTime(A); updateComb();
}

function drawInput(A) {
  const F = frame($('plot-x'), [0, 1.1], {yticks: [0, 0.5, 1]});
  if (A.filter) {
    F.body.append(el('rect', {x: F.px(-A.edge), y: F.top, width: F.px(A.edge) - F.px(-A.edge), height: F.H - F.top - F.bottom, fill: css('--mint'), opacity: 0.12}));
    F.body.append(el('path', {d: path(GRID_PTS.map(w => [w, X(A.raw, w)]), F), fill: 'none', stroke: css('--faint'), 'stroke-width': 1.4, 'stroke-dasharray': '3 4'}));
  }
  F.body.append(el('path', {d: path(GRID_PTS.map(w => [w, X(A.spec, w)]), F), fill: 'none', stroke: css('--ink'), 'stroke-width': 2.4}));
  vline(F, -A.edge, css('--warm')); vline(F, A.edge, css('--warm'));
  $('plot-x-d').textContent = `${SHAPES[A.shape]} with band edge ${fracPi(A.j)}; dashed lines at ±π/${A.M}.${A.filter ? ' The filter passband |ω| < π/' + A.M + ' is shaded.' : ''}`;
}

function drawTerms(A) {
  const M = A.M, F = frame($('plot-terms'), [0, 1.1 / M], {yticks: [0, 0.5 / M, 1 / M]});
  const key = $('terms-key'); key.replaceChildren();
  const reach = [];
  for (let k = 0; k < M; k++) {
    const pts = GRID_PTS.map(w => [w, term(A.spec, M, k, w)]);
    const color = copyColor(k);
    F.body.append(el('path', {d: `${path(pts, F)}L${F.px(PI)},${F.py(0)}L${F.px(-PI)},${F.py(0)}Z`, fill: color, opacity: 0.22, stroke: 'none'}));
    F.body.append(el('path', {d: path(pts, F), fill: 'none', stroke: color, 'stroke-width': 2}));
    const span = html('span'); const sw = html('i'); sw.style.background = color; span.append(sw, `k = ${k}`); key.append(span);
    if (pts.some(([, v]) => v > 1e-12)) reach.push(k);
  }
  $('plot-terms-d').textContent = `${M} terms; on [−π, π] the terms k = ${reach.join(', ')} are nonzero.`;
}

function drawSum(A) {
  const M = A.M, ys = GRID_PTS.map(w => decimatedSpectrum(A.spec, M, w)), top = Math.max(1 / M, ...ys) * 1.1;
  const F = frame($('plot-sum'), [0, top], {yticks: [0, top / 2.2, top / 1.1]});
  for (const [a, b] of A.overlap.intervals) {
    F.body.append(el('rect', {x: F.px(a), y: F.top, width: Math.max(1, F.px(b) - F.px(a)), height: F.H - F.top - F.bottom, fill: css('--dc-alias'), opacity: 0.18}));
    for (let x = F.px(a); x < F.px(b); x += 10) F.body.append(el('line', {x1: x, x2: Math.min(x + 8, F.px(b)), y1: F.H - F.bottom, y2: F.H - F.bottom - 8, stroke: css('--dc-alias'), 'stroke-width': 1}));
  }
  F.body.append(el('path', {d: path(GRID_PTS.map(w => [w, X(A.spec, w / M) / M]), F), fill: 'none', stroke: css('--faint'), 'stroke-width': 1.6, 'stroke-dasharray': '7 5'}));
  F.body.append(el('path', {d: path(GRID_PTS.map((w, i) => [w, ys[i]]), F), fill: 'none', stroke: css('--ink'), 'stroke-width': 2.4}));
  const ov = A.overlap.intervals.map(([a, b]) => `${fmt(a / PI, 3)}π to ${fmt(b / PI, 3)}π`).join(' and ');
  $('plot-sum-d').textContent = `Y_D peaks at ${fmt(Math.max(...ys), 4)}. ${ov ? 'Overlap from ' + ov + '.' : 'No overlap.'}`;
}

function stems(F, items, color) {
  for (const {n, re, im, filled} of items) {
    F.body.append(el('line', {x1: F.px(n), x2: F.px(n), y1: F.py(0), y2: F.py(re), stroke: color, 'stroke-width': 1.6}));
    F.body.append(el('circle', {cx: F.px(n), cy: F.py(re), r: 3.6, fill: filled ? color : css('--surface'), stroke: color, 'stroke-width': 1.6}));
    if (im != null) {
      F.body.append(el('line', {x1: F.px(n) + 3, x2: F.px(n) + 3, y1: F.py(0), y2: F.py(im), stroke: css('--violet'), 'stroke-width': 1.2, 'stroke-dasharray': '2 2'}));
      F.body.append(el('rect', {x: F.px(n) + 0.5, y: F.py(im) - 2.5, width: 5, height: 5, fill: 'none', stroke: css('--violet'), 'stroke-width': 1.2}));
    }
  }
}
function drawTime(A) {
  const svg = $('plot-time'), M = A.M, N = 24, cplx = A.shape === 'skew';
  const xs = Array.from({length: 2 * N + 1}, (_, i) => { const n = i - N, v = sequence(A.spec, n); return {n, re: v.re, im: cplx ? v.im : null, filled: n % M === 0}; });
  const lim = Math.max(1e-9, ...xs.map(v => Math.max(Math.abs(v.re), Math.abs(v.im ?? 0)))) * 1.15;
  const T = frame(svg, [-lim, lim], {H: 150, top: 10, bottom: 26, xr: [-N - 1, N + 1], xticks: [-24, -12, 0, 12, 24].map(v => [v, minus(String(v))]), xlabel: 'n', yticks: [-lim / 1.15, 0, lim / 1.15]});
  stems(T, xs, css('--mint'));
  const mMax = Math.floor(N / M), ys = xs.filter(v => v.n % M === 0).map(v => ({...v, n: v.n / M, filled: true}));
  const B = frame(svg, [-lim, lim], {H: 300, top: 160, bottom: 26, xr: [-mMax - 1, mMax + 1], xticks: [-mMax, 0, mMax].map(v => [v, minus(String(v))]), xlabel: 'm', clearFirst: false, yticks: [-lim / 1.15, 0, lim / 1.15]});
  stems(B, ys, css('--warm'));
  $('plot-time-d').textContent = `x[0] = ${fmt(xs[N].re, 4)} = y_D[0]. ${ys.length} of the ${xs.length} samples shown are kept.${cplx ? ' The sequence is complex.' : ''}`;
}

function updateComb() {
  const M = Number($('factor').value), n = Number($('comb-n').value), C = comb(M, n);
  $('comb-n-value').textContent = minus(String(n));
  const svg = $('plot-comb'); clear(svg);
  const cx = 260, cy = 150, R = 22, g = el('g', {'aria-hidden': 'true'}), line = css('--line');
  g.append(el('circle', {cx, cy, r: R, fill: 'none', stroke: css('--muted'), 'stroke-width': 1}));
  g.append(el('line', {x1: cx - 6.4 * R, x2: cx + 6.4 * R, y1: cy, y2: cy, stroke: line}), el('line', {x1: cx, x2: cx, y1: cy - 6.4 * R, y2: cy + 6.4 * R, stroke: line}));
  const arrow = (re, im, color, w) => {
    const x = cx + R * re, y = cy - R * im, a = Math.atan2(cy - y, x - cx), h = 7;
    g.append(el('line', {x1: cx, y1: cy, x2: x, y2: y, stroke: color, 'stroke-width': w}));
    if (Math.hypot(re, im) > 1e-9) g.append(el('path', {d: `M${x},${y}L${x - h * Math.cos(a - 0.4)},${y + h * Math.sin(a - 0.4)}L${x - h * Math.cos(a + 0.4)},${y + h * Math.sin(a + 0.4)}Z`, fill: color}));
  };
  C.phasors.forEach((p, k) => arrow(p.re, p.im, copyColor(k), 2));
  arrow(C.sum.re, C.sum.im, css('--ink'), 4);
  svg.append(g);
  const s = Math.hypot(C.sum.re, C.sum.im);
  $('comb-readout').textContent = `M = ${M}, n = ${minus(String(n))}: the phasors sum to ${fmt(s, 3)}, so c_M[n] = ${fmt(s / M, 3)}. ${C.divides ? `${M} divides ${minus(String(n))}: every phasor equals 1 and the sample is kept.` : `${M} does not divide ${minus(String(n))}: the phasors cancel and the sample is dropped.`}`;
  $('plot-comb-d').textContent = $('comb-readout').textContent;
}

// ---- Practice ----
function parseAnswer(s) {
  const t = s.trim().replace(/−/g, '-'), m = t.match(/^(-?\d+(?:\.\d*)?|-?\.\d+)\s*\/\s*(-?\d+(?:\.\d*)?)$/);
  const v = m ? Number(m[1]) / Number(m[2]) : t === '' ? NaN : Number(t);
  return Number.isFinite(v) ? v : null;
}
function newPractice() {
  practice = practiceProblem((Date.now() + practiceN * 7919) >>> 0);
  $('practice-id').textContent = `#${practiceN++}`;
  $('practice-w').textContent = fracPi(practice.j);
  $('practice-m').textContent = String(practice.M);
  $('ans-alias').value = '';
  for (const id of ['ans-alias', 'ans-y0', 'ans-ypi']) $(id).removeAttribute('aria-invalid');
  $('ans-y0').value = ''; $('ans-ypi').value = '';
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}
function checkPractice(ev) {
  ev.preventDefault();
  let right = 0;
  const okAlias = $('ans-alias').value === (practice.aliased ? 'yes' : 'no');
  $('ans-alias').setAttribute('aria-invalid', String(!okAlias)); if (okAlias) right++;
  for (const [id, v] of [['ans-y0', practice.y0], ['ans-ypi', practice.yPi]]) {
    const g = parseAnswer($(id).value), ok = g != null && Math.abs(g - v) <= 0.005 * Math.max(Math.abs(v), 1e-3);
    $(id).setAttribute('aria-invalid', String(!ok)); if (ok) right++;
  }
  $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct. Hint: list the k for which (ω − 2πk)/M, moved into [−π, π], lies inside the band, and add those values of X.`;
}
function showSolution() {
  const {M, j} = practice, w0 = fracPi(j), lines = [];
  lines.push(`π/M = ${fracPi(GRID / M)}; ω₀ = ${w0} is ${practice.aliased ? 'greater, so the copies overlap' : 'smaller, so they do not'}.`);
  for (const [w, lab, val] of [[0, '0', practice.y0], [PI, 'π', practice.yPi]]) {
    const parts = [];
    for (let k = 0; k < M; k++) {
      const u = (w - 2 * PI * k) / M, v = u - 2 * PI * Math.round(u / (2 * PI)), x = Math.max(0, 1 - Math.abs(v) / (j * PI / GRID));
      if (x > 1e-12) parts.push(`k = ${k}: X(${fmt(v / PI, 4)}π) = ${fmt(x, 4)}`);
    }
    lines.push(`Y_D(${lab}) = (1/${M})[${parts.length ? parts.join(' + ') : '0'}] = ${fmt(val, 4)}`);
  }
  $('practice-solution').replaceChildren(...lines.map(t => html('p', {class: 'lab-formula'}, t)));
  $('practice-solution').hidden = false;
}

// ---- Wiring ----
function init() {
  setValues(DEFAULTS);
  $('factor').addEventListener('input', update); $('edge').addEventListener('input', update);
  $('shape').addEventListener('change', update); $('filter').addEventListener('change', update);
  $('comb-n').addEventListener('input', updateComb);
  $('reset').addEventListener('click', () => { setValues(DEFAULTS); $('comb-n').value = '1'; update(); });
  document.querySelectorAll('[data-preset],[data-load]').forEach(b => b.addEventListener('click', () => {
    setValues(PRESETS[b.dataset.preset ?? b.dataset.load]); update();
    if (b.dataset.load) $('experiment').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }));
  $('practice-form').addEventListener('submit', checkPractice);
  $('practice-show').addEventListener('click', showSolution);
  $('practice-new').addEventListener('click', newPractice);
  new MutationObserver(update).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  newPractice(); update();
}
if (typeof document !== 'undefined') init();
