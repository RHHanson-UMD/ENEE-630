// Controller for the Levinson–Durbin lesson. All mathematics lives in levinson-engine.js.
import {MAX_ORDER, SINGULAR_TOL, makeSequence, analyze, signConventions, partialCorrelation, derivationSteps, practiceProblem,
  PRACTICE_FIELDS, problemText, solutionText, grade} from './levinson-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const screenW = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
const DEFAULTS = {source: 'ar1', order: 6, rho1: 0.8, ar2rho: 0.9, ar2f: 0.15, f0: 0.1, noise: 0, record: '1, 3, 4, 2, 1, -1', estimator: 'biased', custom: '1, 0.9, 0.1', inspect: 1, convention: 'pef'};
const PRESETS = {
  ar1: {source: 'ar1', rho1: 0.8, order: 6, inspect: 2},
  ar2: {source: 'ar2', ar2rho: 0.9, ar2f: 0.15, order: 6, inspect: 2},
  sine: {source: 'sinusoid', f0: 0.1, noise: 0, order: 6, inspect: 2},
  sinenoise: {source: 'sinusoid', f0: 0.1, noise: 0.1, order: 8, inspect: 2},
  unbiased: {source: 'record', record: '1, 3, 4, 2, 1, -1', estimator: 'unbiased', order: 5, inspect: 2},
  biased: {source: 'record', record: '1, 3, 4, 2, 1, -1', estimator: 'biased', order: 5, inspect: 2},
  bad: {source: 'custom', custom: '1, 0.9, 0.1', order: 2, inspect: 2},
};
const SLIDERS = {order: v => String(v), rho1: v => v.toFixed(2), ar2rho: v => v.toFixed(2), ar2f: v => v.toFixed(3), f0: v => v.toFixed(3), noise: v => v.toFixed(2), inspect: v => String(v)};
let current = null, step = 0;

const minus = s => s.replace(/^-/, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sci = v => (v == null || !Number.isFinite(v) ? '—' : v === 0 ? '0' : minus(v.toExponential(1)));
const sign = () => ($('convention').value === 'parcor' ? -1 : 1);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function html(tag, attrs = {}, text) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }

function niceTicks([lo, hi]) {
  const raw = (hi - lo) / 5, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const st = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9 * st; v += st) out.push(Math.abs(v) < 1e-12 * st ? 0 : v);
  return out;
}
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
function axes(svg, xr, yr, xlabel, ylabel, xticks) {
  clear(svg);
  const nar = narrow(), W = nar ? screenW(svg) : 520, H = nar ? 260 : 280, l = 54, r = 14, t = nar ? 26 : 14, b = 40;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const px = v => l + (v - xr[0]) / (xr[1] - xr[0] || 1) * (W - l - r);
  const py = v => t + (yr[1] - v) / (yr[1] - yr[0] || 1) * (H - t - b);
  const ink = css('--muted') || '#aab', line = css('--line') || '#333';
  const g = el('g', {'aria-hidden': 'true'});
  for (const yv of niceTicks(yr)) {
    g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: line, 'stroke-width': yv === 0 ? 1.4 : 0.8}));
    g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, minus(String(+yv.toPrecision(4)))));
  }
  for (const xv of xticks) g.append(el('text', {x: px(xv), y: H - b + (nar ? 17 : 15), 'text-anchor': 'middle', 'font-size': 11, fill: ink}, xv));
  g.append(el('text', {x: (l + W - r) / 2, y: H - (nar ? 4 : 6), 'text-anchor': 'middle', 'font-size': 12, fill: ink}, xlabel));
  // Narrow screens: the y-axis title sits above the plot, clear of the tick labels.
  g.append(nar ? el('text', {x: l, y: 15, 'font-size': 12, fill: ink}, ylabel)
    : el('text', {x: 13, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: ink, transform: `rotate(-90 13 ${H / 2})`}, ylabel));
  svg.append(g);
  const body = el('g', {'aria-hidden': 'true'});
  svg.append(body);
  return {px, py, body};
}
const kindColor = kind => (kind === 'inside' ? css('--mint') : kind === 'singular' ? css('--violet') : css('--warm'));

// ---- Inputs ----
function setValues(values) {
  $('order').max = String(MAX_ORDER); $('inspect').max = String(MAX_ORDER);
  for (const [k, v] of Object.entries(values)) {
    const node = $(k); if (!node) continue;
    node.value = String(v);
    if (SLIDERS[k]) $(`${k}-value`).textContent = SLIDERS[k](Number(v));
  }
}
function showSourceControls() {
  const src = $('source').value;
  document.querySelectorAll('.lab-controls label[data-for]').forEach(lab => { lab.hidden = lab.dataset.for !== src; });
}
function readSpec() {
  const src = $('source').value;
  const spec = {kind: src, rho: Number($('rho1').value), f0: Number($('f0').value), noise: Number($('noise').value), estimator: $('estimator').value};
  if (src === 'ar2') { spec.rho = Number($('ar2rho').value); spec.f = Number($('ar2f').value); }
  if (src === 'record') spec.text = $('record').value;
  if (src === 'custom') spec.text = $('custom').value;
  return spec;
}

function update() {
  showSourceControls();
  $('error').textContent = '';
  ['record', 'custom'].forEach(id => $(id).removeAttribute('aria-invalid'));
  let seq;
  try {
    seq = makeSequence(readSpec(), MAX_ORDER);
    if (seq.r.length < 2) throw new RangeError('At least two lags (r[0] and r[1]) are needed.');
    if ($('source').value === 'record' && seq.x.length > 13) throw new RangeError('Use at most 13 samples.');
  } catch (err) {
    const src = $('source').value;
    if (src === 'record' || src === 'custom') $(src).setAttribute('aria-invalid', 'true');
    $('error').textContent = `${err.message} The previous result is still shown.`;
    return;
  }
  const maxM = Math.min(MAX_ORDER, seq.r.length - 1), order = $('order');
  order.max = String(maxM);
  if (Number(order.value) > maxM) order.value = String(maxM);
  $('order-value').textContent = order.value;
  const A = analyze(seq.r, Number(order.value));
  A.label = seq.label;
  const computed = A.result.orders.length - 1, insp = $('inspect');
  insp.max = String(Math.max(1, computed)); insp.disabled = computed < 1;
  if (Number(insp.value) > computed) insp.value = String(Math.max(1, computed));
  $('inspect-value').textContent = insp.value;
  current = A;
  render();
}

// ---- Rendering ----
function statusText(A) {
  const res = A.result;
  if (res.status === 'valid') return 'Valid: positive definite';
  if (res.status === 'singular') return `Numerical singularity at order ${res.firstBad}`;
  if (res.status === 'zero') return 'Zero sequence';
  return 'Not an autocorrelation';
}
function verdict(A) {
  const res = A.result, M = A.M, out = [];
  const span = (cls, text) => { const s = html('span', {class: cls}, text); out.push(s); };
  if (res.status === 'valid') {
    span('ok', `Every |Γₘ| < 1 for m = 1, …, ${M}, so R${sub(M + 1)} is positive definite. `);
    const lastNZ = res.orders.slice(1).reduce((p, o) => (Math.abs(o.Gamma) > 1e-9 ? o.m : p), 0);
    out.push(lastNZ < M ? `Γₘ = 0 (to 10⁻⁹) for every m > ${lastNZ}: more past samples do not reduce the error, as for an AR(${lastNZ}) process.` : 'The error power is still falling at the highest order shown.');
  } else if (res.status === 'singular') {
    span('bad', `|Γ${sub(res.firstBad)}| ≈ 1 (|1 − Γ²| ≤ ${SINGULAR_TOL}). The recursion stops before dividing by a numerically small pivot. `);
    out.push(`An exactly singular positive-semidefinite autocorrelation describes a process with zero prediction error at this order.`);
    if (res.continuation?.checked) out.push(res.continuation.mismatches.length
      ? ' The later lags differ from the exact singular continuation.'
      : ' The later lags agree with the singular continuation within tolerance.');
  } else if (res.status === 'zero') {
    span('bad', res.reason);
  } else {
    span('bad', res.firstBad && res.orders[res.firstBad]?.kind === 'outside' ? `|Γ${sub(res.firstBad)}| = ${fmt(Math.abs(res.orders[res.firstBad].Gamma))} > 1, so P${sub(res.firstBad)} < 0. ` : `${res.reason} `);
    out.push(res.orders.length > 1 ? 'No WSS process has this autocorrelation. The recursion still reproduces the direct solve of the same equations; only the probabilistic meaning is lost.' : 'No WSS process has this autocorrelation, and the recursion cannot start.');
  }
  $('verdict').replaceChildren(...out);
}
const SUBS = '₀₁₂₃₄₅₆₇₈₉';
function sub(n) { return String(n).split('').map(d => SUBS[d]).join(''); }

function render() {
  const A = current; if (!A) return;
  const res = A.result, s = sign(), m = Number($('inspect').value), orders = res.orders, last = A.last;
  const sym = s === 1 ? 'Γ' : 'κ';
  $('out-status').textContent = statusText(A);
  $('out-first').textContent = res.firstBad ? `m = ${res.firstBad}` : res.status === 'valid' ? `none up to M = ${A.M}` : '—';
  $('out-p').textContent = res.orders.length > 1 && A.r[0] > 0 ? `${fmt(last.P)} (${fmt(last.P / A.r[0])})` : fmt(last.P);
  $('out-eig').textContent = A.minEig == null ? '—' : Math.abs(A.minEig) < 1e-4 ? sci(A.minEig) : fmt(A.minEig);
  const coef = A.compare.map(c => c.coefDiff), det = A.compare.map(c => c.detDiff);
  $('out-diff').textContent = !coef.length ? '—' : coef.some(v => v == null) ? 'direct solve singular' : sci(Math.max(...coef));
  $('out-det').textContent = det.length ? sci(Math.max(...det)) : '—';
  $('out-zero').textContent = A.zeros.length ? fmt(Math.max(...A.zeros.map(z => z.mag))) : '—';
  const o = orders[m];
  $('out-gamma').textContent = o && o.Gamma != null ? `${sym}${sub(m)} = ${fmt(s * o.Gamma)}` : '—';
  $('th-gamma').replaceChildren(s === 1 ? 'Γ' : '−Γ', html('sub', {}, 'm'));
  verdict(A);
  renderTable(A, m, s);
  plotGamma(A, m, s);
  plotPower(A, m);
  plotMatrix(A, m);
  plotZeros(A);
  renderConventions(A, m);
  renderStep();
}

function renderTable(A, m, s) {
  const body = $('table-body'), rows = [];
  A.result.orders.forEach(o => {
    const tr = html('tr', o.m === m ? {class: 'sel'} : {});
    const c = A.compare.find(q => q.m === o.m);
    const cell = (text, cls) => tr.append(html('td', cls ? {class: cls} : {}, text));
    tr.append(html('th', {scope: 'row'}, String(o.m)));
    cell(o.Delta == null ? '—' : fmt(o.Delta), o.Delta == null ? 'na' : '');
    cell(o.Gamma == null ? '—' : fmt(s * o.Gamma), o.Gamma == null ? 'na' : '');
    cell(o.Gamma == null ? '—' : o.kind === 'singular' ? '≈1 (numerical cutoff)' : fmt(Math.abs(o.Gamma)), o.kind === 'inside' ? 'ok' : o.kind === 'start' ? 'na' : 'bad');
    cell(fmt(o.P), o.P < 0 ? 'bad' : '');
    cell(`[${o.a.map(v => fmt(v)).join(', ')}]`, 'vec');
    cell(c ? (c.coefDiff == null ? 'singular' : sci(c.coefDiff)) : '—', c ? '' : 'na');
    cell(c ? sci(c.detDiff) : '—', c ? '' : 'na');
    rows.push(tr);
  });
  const stopped = A.result.orders.length - 1;
  if (A.result.status !== 'zero' && stopped < A.M && A.r[0] > 0) {
    const tr = html('tr'); const td = html('td', {colspan: 8, class: 'na'}, `Orders ${stopped + 1}–${A.M}: undefined, because Γ${sub(stopped + 1)} would divide by P${sub(stopped)} = 0.`);
    td.style.textAlign = 'left'; tr.append(td); rows.push(tr);
  }
  body.replaceChildren(...rows);
}

function plotGamma(A, m, s) {
  const svg = $('plot-gamma'), os = A.result.orders.slice(1), M = A.M;
  const big = Math.max(1.2, ...os.map(o => Math.abs(o.Gamma) * 1.1));
  const {px, py, body} = axes(svg, [0.4, M + 0.6], [-big, big], 'order m', s === 1 ? 'Γₘ (prediction-error sign)' : '−Γₘ (opposite sign)', Array.from({length: M}, (_, i) => i + 1));
  body.append(el('rect', {x: px(0.4), y: py(1), width: px(M + 0.6) - px(0.4), height: py(-1) - py(1), fill: css('--mint'), opacity: 0.1}));
  [1, -1].forEach(v => body.append(el('line', {x1: px(0.4), x2: px(M + 0.6), y1: py(v), y2: py(v), stroke: css('--mint'), 'stroke-dasharray': '5 4', 'stroke-width': 1.2})));
  os.forEach(o => {
    const col = kindColor(o.kind), y = s * o.Gamma;
    body.append(el('line', {x1: px(o.m), x2: px(o.m), y1: py(0), y2: py(y), stroke: col, 'stroke-width': o.m === m ? 3.5 : 2.2}));
    body.append(el('circle', {cx: px(o.m), cy: py(y), r: o.m === m ? 6 : 4.5, fill: col}));
  });
  for (let k = os.length + 1; k <= M; k++) body.append(el('text', {x: px(k), y: py(0) - 6, 'text-anchor': 'middle', 'font-size': 13, fill: css('--faint')}, '×'));
  $('plot-gamma-d').textContent = os.length ? `Coefficients: ${os.map(o => `order ${o.m}: ${fmt(s * o.Gamma)}`).join('; ')}.` : 'No coefficients: the recursion could not start.';
}

function plotPower(A, m) {
  const svg = $('plot-power'), os = A.result.orders, M = A.M, r0 = Math.abs(A.r[0]) || 1;
  const vals = os.map(o => o.P / r0), lo = Math.min(0, ...vals) * 1.1, hi = Math.max(1, ...vals) * 1.08;
  const {px, py, body} = axes(svg, [-0.6, M + 0.6], [lo, hi], 'order m', 'Pₘ / r[0]', Array.from({length: M + 1}, (_, i) => i));
  const w = Math.min(28, 300 / (M + 1));
  vals.forEach((v, i) => {
    const col = os[i].P < 0 ? css('--warm') : i === m ? css('--violet') : css('--mint');
    body.append(el('rect', {x: px(i) - w / 2, y: Math.min(py(v), py(0)), width: w, height: Math.max(1, Math.abs(py(v) - py(0))), fill: col, opacity: 0.85}));
  });
  $('plot-power-d').textContent = `Normalized error power: ${vals.map((v, i) => `P${sub(i)}/r[0] = ${fmt(v)}`).join('; ')}.`;
}

function plotMatrix(A, m) {
  const svg = $('plot-matrix'); clear(svg);
  // Narrow screens: drawn at the on-screen width, with the key on two lines below the matrix.
  const nar = narrow(), W = nar ? screenW(svg) : 520, H = nar ? 306 : 280;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const n = Math.min(A.M + 1, A.r.length), size = nar ? Math.min(250, W - 20) : 250, cs = size / n, x0 = (W - size) / 2, y0 = 15;
  const scale = Math.max(...A.r.slice(0, n).map(Math.abs)) || 1, g = el('g', {'aria-hidden': 'true'});
  const pos = css('--mint'), neg = css('--warm'), ink = css('--ink'), line = css('--line');
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = A.r[Math.abs(i - j)];
    g.append(el('rect', {x: x0 + j * cs, y: y0 + i * cs, width: cs, height: cs, fill: v >= 0 ? pos : neg, 'fill-opacity': 0.08 + 0.8 * Math.abs(v) / scale, stroke: line, 'stroke-width': 0.6}));
    if (n <= 7) g.append(el('text', {x: x0 + (j + 0.5) * cs, y: y0 + (i + 0.5) * cs + 4, 'text-anchor': 'middle', 'font-size': n <= 4 ? 13 : 11, fill: ink}, fmt(v, n <= 4 ? 3 : 2)));
  }
  const k = Math.min(m + 1, n);
  g.append(el('rect', {x: x0, y: y0, width: k * cs, height: k * cs, fill: 'none', stroke: css('--violet'), 'stroke-width': 3}));
  if (nar) {
    g.append(el('text', {x: W / 2, y: 283, 'text-anchor': 'middle', 'font-size': 12, fill: css('--muted')}, `R${sub(n)}: entry (i, j) = r[|i − j|];`));
    g.append(el('text', {x: W / 2, y: 299, 'text-anchor': 'middle', 'font-size': 12, fill: css('--muted')}, `green ≥ 0, orange < 0; outline = R${sub(k)}`));
  } else g.append(el('text', {x: 260, y: 278, 'text-anchor': 'middle', 'font-size': 12, fill: css('--muted')}, `R${sub(n)}: entry (i, j) = r[|i − j|]; green ≥ 0, orange < 0; outline = R${sub(k)}`));
  svg.append(g);
  $('plot-matrix-d').textContent = `${n} by ${n} Toeplitz matrix with first row ${A.r.slice(0, n).map(v => fmt(v)).join(', ')}. Smallest eigenvalue ${fmt(A.minEig)}.`;
}

function plotZeros(A) {
  const svg = $('plot-zeros'); clear(svg);
  // Narrow screens: drawn at the on-screen width; the axes shrink so 'Re z' still fits on the right.
  const nar = narrow(), W = nar ? screenW(svg) : 520;
  svg.setAttribute('viewBox', `0 0 ${W} 280`);
  const zs = A.zeros, R = Math.max(1.25, ...zs.map(z => z.mag * 1.12)), half = nar ? Math.min(120, W / 2 - 40) : 120, cx = W / 2, cy = 135, k = half / R;
  const g = el('g', {'aria-hidden': 'true'}), muted = css('--muted'), line = css('--line');
  g.append(el('line', {x1: cx - half, x2: cx + half, y1: cy, y2: cy, stroke: line}));
  g.append(el('line', {x1: cx, x2: cx, y1: cy - half, y2: cy + half, stroke: line}));
  g.append(el('circle', {cx, cy, r: k, fill: 'none', stroke: muted, 'stroke-dasharray': '5 4'}));
  g.append(el('text', {x: cx + half + 6, y: cy + 4, 'font-size': 11, fill: muted}, 'Re z'));
  g.append(el('text', {x: cx + 4, y: cy - half - 2, 'font-size': 11, fill: muted}, 'Im z'));
  g.append(el('text', {x: cx + k * Math.SQRT1_2 + 4, y: cy - k * Math.SQRT1_2 - 4, 'font-size': 11, fill: muted}, '|z| = 1'));
  zs.forEach(z => {
    const col = Math.abs(z.mag - 1) < 1e-6 ? css('--violet') : z.mag < 1 ? css('--mint') : css('--warm');
    g.append(el('circle', {cx: cx + k * z.re, cy: cy - k * z.im, r: 6, fill: 'none', stroke: col, 'stroke-width': 2.5}));
  });
  if (!zs.length) g.append(el('text', {x: cx, y: cy - 10, 'text-anchor': 'middle', 'font-size': 12, fill: muted}, 'A₀(z) = 1 has no zeros'));
  svg.append(g);
  $('plot-zeros-d').textContent = zs.length ? `Zeros of A${sub(A.last.m)}(z): ${zs.map(z => `${fmt(z.re, 3)}${z.im < 0 ? ' − ' : ' + '}j${fmt(Math.abs(z.im), 3)} (|z| = ${fmt(z.mag, 3)})`).join('; ')}.` : 'No zeros.';
}

function renderConventions(A, m) {
  const o = A.result.orders[m];
  if (!o || o.Gamma == null) { ['conv-pef', 'conv-pred', 'conv-parcor', 'conv-schur'].forEach(id => { $(id).textContent = '—'; }); return; }
  const c = signConventions(o.Gamma);
  $('conv-pef').textContent = `Γ${sub(m)} = ${fmt(c.predictionError)}`;
  $('conv-pred').textContent = fmt(c.lastPredictor);
  if (A.result.orders.slice(1, m + 1).some(order => order.kind === 'outside')) {
    $('conv-parcor').textContent = '— (indefinite block)';
    $('conv-schur').textContent = '— (indefinite block)';
    return;
  }
  $('conv-parcor').textContent = fmt(c.partialCorrelation);
  let pc = NaN; try { pc = partialCorrelation(A.r, m); } catch { /* falls through to the message */ }
  $('conv-schur').textContent = Number.isFinite(pc) ? `${fmt(pc)}${Math.abs(pc) > 1 + 1e-9 ? ' (|·| > 1: not a correlation)' : ''}` : 'unavailable (Schur solve could not resolve a correlation)';
}

function renderStep() {
  if (!current) return;
  const steps = derivationSteps(current, Number($('inspect').value));
  step = Math.min(step, steps.length - 1);
  const st = steps[step];
  $('step-title').textContent = st.title; $('step-formula').textContent = st.formula; $('step-detail').textContent = st.detail;
  $('step-count').textContent = `Step ${step + 1} of ${steps.length}`;
  $('step-prev').disabled = step === 0; $('step-next').disabled = step === steps.length - 1;
}

// ---- Practice ----
let problemSeed = 1, problem = null, hintsShown = 0;
function showProblem() {
  const p = practiceProblem(problemSeed);
  $('practice-id').textContent = `#${problemSeed}`;
  $('practice-text').textContent = problemText(p);
  PRACTICE_FIELDS.forEach(({id}) => { $(id).value = ''; $(id).removeAttribute('aria-invalid'); });
  $('practice-feedback').textContent = ''; $('practice-hints').replaceChildren(); $('practice-solution').hidden = true; hintsShown = 0;
  return p;
}
function hints(p) {
  return [
    'Order 1 has a single coefficient: Γ₁ = −r[1]/r[0], and P₁ = (1 − Γ₁²)r[0].',
    `With a₁ = [1, Γ₁], the mismatch is Δ₁ = r[2] + Γ₁·r[1]. Then Γ₂ = −Δ₁/P₁ and P₂ = (1 − Γ₂²)P₁.`,
    'Here |Γ₁| < 1, so validity requires |Γ₂| ≤ 1. Equality gives a valid singular positive-semidefinite matrix.',
  ];
}

function bind() {
  document.querySelectorAll('.lab-controls input, .lab-controls select, .lab-controls textarea').forEach(node => {
    node.addEventListener('input', () => {
      if (SLIDERS[node.id]) $(`${node.id}-value`).textContent = SLIDERS[node.id](Number(node.value));
      if (node.id === 'inspect' || node.id === 'convention') { step = Math.min(step, 5); render(); } else update();
    });
  });
  $('reset').addEventListener('click', () => { setValues(DEFAULTS); step = 0; update(); });
  const load = name => { setValues({...DEFAULTS, ...PRESETS[name]}); step = 0; update(); };
  document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => load(b.dataset.preset)));
  document.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => { load(b.dataset.load); $('experiment').scrollIntoView({block: 'start'}); }));
  $('step-prev').addEventListener('click', () => { step = Math.max(0, step - 1); renderStep(); });
  $('step-next').addEventListener('click', () => { step += 1; renderStep(); });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(render));
  $('practice-new').addEventListener('click', () => { problemSeed = (problemSeed + 1) % 4294967296; problem = showProblem(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ok = grade(problem.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
    PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', ok[i] ? 'false' : 'true'));
    const wrong = ['Γ₁', 'P₁', 'Γ₂', 'P₂', 'validity'].filter((_, i) => !ok[i]);
    $('practice-feedback').textContent = !wrong.length ? 'All five correct.' : `${5 - wrong.length} of 5 correct. Check: ${wrong.join(', ')}${hintsShown < 3 ? '. Try a hint' : ''}.`;
  });
  $('practice-hint').addEventListener('click', () => {
    const list = hints(problem);
    if (hintsShown < list.length) $('practice-hints').append(html('li', {}, list[hintsShown++]));
    if (hintsShown >= list.length) $('practice-feedback').textContent = 'All hints shown.';
  });
  $('practice-show').addEventListener('click', () => {
    const lines = solutionText(problem), sol = $('practice-solution');
    // The two computation steps are formulas; the validity verdict is plain text.
    sol.replaceChildren(...lines.map((t, i) => html('p', i < 2 ? {class: 'lab-formula'} : {}, t)));
    sol.hidden = false;
  });
}

bind();
if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', () => current && render());
{ let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(() => current && render(), 150); }); }
setValues(DEFAULTS);
problem = showProblem();
update();
