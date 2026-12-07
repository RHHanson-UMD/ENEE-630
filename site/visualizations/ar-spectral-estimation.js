// Controller for the AR spectral-estimation lesson. All mathematics lives in ar-estimation-engine.js.
import {MAX_ORDER, CRITERIA, PROCESSES, analyze, truePsd, arSpectrum, poles, selectionFrequencies, practiceProblem,
  PRACTICE_FIELDS, problemText, solutionText, grade} from './ar-estimation-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const screenW = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
const DEFAULTS = {process: 'ar2', length: 1024, 'order-p': 2, method: 'both', seed: 7};
const PRESETS = {
  ar2: {process: 'ar2', length: 1024, 'order-p': 2, method: 'both', seed: 7},
  ar4: {process: 'ar4', length: 1024, 'order-p': 4, method: 'both', seed: 7},
  under: {process: 'ar4', length: 1024, 'order-p': 2, method: 'ls', seed: 7},
  short: {process: 'ar2', length: 64, 'order-p': 12, method: 'both', seed: 7},
  ma1: {process: 'ma1', length: 1024, 'order-p': 8, method: 'both', seed: 7},
  white: {process: 'white', length: 256, 'order-p': 4, method: 'both', seed: 7},
};
const LABEL = {fpe: 'FPE', aic: 'AIC', mdl: 'MDL'};
let practice = null, practiceN = 1, lastSeed = DEFAULTS.seed, lastSel = null, lastPlots = null;

const minus = s => s.replace(/^-/, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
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
function axes(svg, xr, yr, xlabel, ylabel, xticks, W = 520, H = 280) {
  clear(svg);
  const nar = narrow();
  if (nar) { W = screenW(svg); H = Math.min(H, 280); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const l = 54, r = 14, t = nar ? 26 : 14, b = 40;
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
const path = (pts, {px, py}) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('');

// ---- Inputs ----
function setValues(values) {
  for (const [k, v] of Object.entries(values)) { const node = $(k); if (node) node.value = String(v); }
  $('order-p-value').textContent = $('order-p').value;
}
function readSeed() {
  const v = Number($('seed').value), ok = Number.isInteger(v) && v >= 0 && v <= 4294967295 && $('seed').value.trim() !== '';
  $('seed').setAttribute('aria-invalid', String(!ok));
  if (ok) lastSeed = v;
  return ok;
}

function update() {
  $('order-p-value').textContent = $('order-p').value;
  const okSeed = readSeed();
  $('error').textContent = okSeed ? '' : `Seed must be a whole number from 0 to 4294967295; still using ${lastSeed}.`;
  const name = $('process').value, N = Number($('length').value), p = Number($('order-p').value), show = $('method').value;
  let A;
  try { A = analyze({name, N, p, seed: lastSeed}); } catch (e) { $('error').textContent = e.message; return; }
  const {yw, ls} = A.fits;
  $('out-sigma').textContent = `${fmt(yw.sigma2, 3)} / ${fmt(ls.sigma2, 3)}`;
  $('out-err').textContent = `${fmt(yw.errorDb, 2)} / ${fmt(ls.errorDb, 2)} dB`;
  $('out-pole').textContent = `${fmt(yw.poles[0], 3)} / ${fmt(ls.poles[0], 3)}`;
  $('out-kappa').textContent = A.kappa < 1e4 ? fmt(A.kappa, 1) : minus(A.kappa.toExponential(2));
  const proc = PROCESSES[name], notes = [];
  if (proc.order == null) notes.push('MA(1) has no finite AR order; every fit is an approximation.');
  else if (p < proc.order) notes.push(`p = ${p} is below the true order ${proc.order}: the model cannot reproduce every peak.`);
  else if (p > proc.order) notes.push(`p = ${p} exceeds the true order ${proc.order}: the extra coefficients estimate zeros and add noise.`);
  else notes.push(`p equals the true order ${proc.order}.`);
  if (!ls.stable) notes.push('The least-squares model is unstable (a pole outside the unit circle).');
  notes.push(yw.errorDb > 2 * ls.errorDb ? 'Yule–Walker is much further from the truth here.' : ls.errorDb > 2 * yw.errorDb ? 'Least squares is much further from the truth here.' : 'The two fits are about equally close.');
  $('verdict').textContent = notes.join(' ');
  drawPsd(A, name, show); drawPoles(A, proc, show); fillCoefficients(A, proc, p); drawCriteria(A, proc);
  lastPlots = {A, name, show, proc};
  $('plot-sel-d').textContent = 'Run the simulation to fill this plot.';
  clear($('plot-sel')); lastSel = null; $('sim-status').textContent = '';
}

function drawPsd(A, name, show) {
  const G = 400, f = Array.from({length: G + 1}, (_, j) => j / (2 * G)), dB = v => 10 * Math.log10(v);
  const tru = f.map(v => [v, dB(truePsd(name, v))]), yw = f.map(v => [v, dB(arSpectrum(A.fits.yw, v))]), ls = f.map(v => [v, dB(arSpectrum(A.fits.ls, v))]);
  const pg = A.periodogram.filter(q => q.value > 0).map(q => [q.f, dB(q.value)]);
  const curves = [tru, ...(show !== 'ls' ? [yw] : []), ...(show !== 'yw' ? [ls] : [])].flat().map(q => q[1]);
  const hi = Math.max(...curves) + 5, lo = Math.min(Math.min(...curves) - 5, hi - 30);
  const F = axes($('plot-psd'), [0, 0.5], [lo, hi], 'f (cycles/sample)', 'dB', [0, 0.1, 0.2, 0.3, 0.4, 0.5], 1040, 300);
  F.body.append(el('path', {d: path(pg.map(([x, y]) => [x, Math.max(y, lo)]), F), fill: 'none', stroke: css('--faint') || '#777', 'stroke-width': 0.8, opacity: 0.7}));
  F.body.append(el('path', {d: path(tru, F), fill: 'none', stroke: css('--ink'), 'stroke-width': 2.4}));
  if (show !== 'ls') F.body.append(el('path', {d: path(yw, F), fill: 'none', stroke: css('--warm'), 'stroke-width': 2.2, 'stroke-dasharray': '9 5'}));
  if (show !== 'yw') F.body.append(el('path', {d: path(ls, F), fill: 'none', stroke: css('--mint'), 'stroke-width': 2.4, 'stroke-dasharray': '2 4'}));
  $('plot-psd-d').textContent = `True spectrum from ${fmt(Math.min(...tru.map(q => q[1])), 1)} to ${fmt(Math.max(...tru.map(q => q[1])), 1)} dB; mean errors ${fmt(A.fits.yw.errorDb, 2)} dB (Yule–Walker) and ${fmt(A.fits.ls.errorDb, 2)} dB (least squares).`;
}

function drawPoles(A, proc, show) {
  const svg = $('plot-poles'); clear(svg);
  const cx = 260, cy = 140, R = 105, ink = css('--muted'), g = el('g', {'aria-hidden': 'true'});
  const X = z => cx + R * z.re, Y = z => cy - R * z.im;
  g.append(el('circle', {cx, cy, r: R, fill: 'none', stroke: ink, 'stroke-width': 1.2}));
  g.append(el('line', {x1: cx - R - 20, x2: cx + R + 20, y1: cy, y2: cy, stroke: css('--line')}), el('line', {x1: cx, x2: cx, y1: cy - R - 20, y2: cy + R + 20, stroke: css('--line')}));
  const clip = z => { const m = Math.hypot(z.re, z.im), s = m > 1.25 ? 1.25 / m : 1; return {re: z.re * s, im: z.im * s}; };
  if (proc.kind === 'ar' && proc.a.length) for (const z of poles([...proc.a]).map(clip)) {
    g.append(el('path', {d: `M${X(z) - 6},${Y(z) - 6}L${X(z) + 6},${Y(z) + 6}M${X(z) - 6},${Y(z) + 6}L${X(z) + 6},${Y(z) - 6}`, stroke: css('--ink'), 'stroke-width': 2}));
  }
  if (show !== 'ls') for (const z of poles(A.fits.yw.a).map(clip)) g.append(el('circle', {cx: X(z), cy: Y(z), r: 6, fill: 'none', stroke: css('--warm'), 'stroke-width': 2}));
  if (show !== 'yw') for (const z of poles(A.fits.ls.a).map(clip)) g.append(el('path', {d: `M${X(z) - 7},${Y(z)}L${X(z) + 7},${Y(z)}M${X(z)},${Y(z) - 7}L${X(z)},${Y(z) + 7}`, stroke: css('--mint'), 'stroke-width': 2}));
  svg.append(g);
  $('plot-poles-d').textContent = `Largest pole modulus ${fmt(A.fits.yw.poles[0], 3)} (Yule–Walker), ${fmt(A.fits.ls.poles[0], 3)} (least squares); poles beyond 1.25 are drawn at 1.25.`;
}

function fillCoefficients(A, proc, p) {
  const body = $('coef-body'); body.replaceChildren();
  for (let k = 1; k <= p; k++) {
    // The engine stores the plus-sign coefficients; the page shows A(z) = 1 + Σ a_k z^{−k}, i.e. their negatives.
    const tr = html('tr'), truth = proc.kind === 'ar' ? -(proc.a[k - 1] ?? 0) : null;
    [String(k), truth == null ? 'n/a' : fmt(truth), fmt(-A.fits.yw.a[k - 1]), fmt(-A.fits.ls.a[k - 1])].forEach((t, i) => tr.append(html(i ? 'td' : 'th', i ? {} : {scope: 'row'}, t)));
    body.append(tr);
  }
}

function drawCriteria(A, proc) {
  const {rows, best} = A.criteria, N = A.x.length;
  const fpeMin = Math.min(...rows.map(r => r.fpe)), aicMin = Math.min(...rows.map(r => r.aic)), mdlMin = Math.min(...rows.map(r => r.mdl));
  const series = {fpe: rows.map(r => [r.p, N * Math.log(r.fpe / fpeMin)]), aic: rows.map(r => [r.p, r.aic - aicMin]), mdl: rows.map(r => [r.p, r.mdl - mdlMin])};
  const top = Math.max(10, ...Object.values(series).flat().map(q => Math.min(q[1], 200)));
  const F = axes($('plot-crit'), [1, MAX_ORDER], [0, top * 1.05], 'order p', 'criterion − minimum', Array.from({length: MAX_ORDER}, (_, i) => i + 1));
  const color = {fpe: css('--violet') || '#a9f', aic: css('--warm'), mdl: css('--mint')};
  for (const c of CRITERIA) {
    F.body.append(el('path', {d: path(series[c].map(([x, y]) => [x, Math.min(y, top * 1.05)]), F), fill: 'none', stroke: color[c], 'stroke-width': 2}));
    F.body.append(el('circle', {cx: F.px(best[c]), cy: F.py(0), r: 5, fill: color[c]}));
  }
  for (const c of CRITERIA) $(`pick-${c}`).textContent = `p = ${best[c]}`;
  $('pick-true').textContent = proc.order == null ? 'none (not AR)' : `p = ${proc.order}`;
  $('plot-crit-d').textContent = `FPE picks ${best.fpe}, AIC picks ${best.aic}, MDL picks ${best.mdl}.`;
}

function runSimulation() {
  const name = $('process').value, N = Number($('length').value), trials = Number($('trials').value);
  $('sim-status').textContent = 'Running…';
  setTimeout(() => {
    const S = selectionFrequencies({name, N, trials, seed: lastSeed});
    lastSel = S;
    drawSel(S);
    const proc = PROCESSES[name], mode = c => S.counts[c].indexOf(Math.max(...S.counts[c]));
    const hit = c => (proc.order ? `${S.counts[c][proc.order] ?? 0}/${trials} at the true order` : `most often p = ${mode(c)}`);
    const text = CRITERIA.map(c => `${LABEL[c]}: ${hit(c)}`).join('; ');
    $('sim-status').textContent = `${trials} seeded records of ${proc.label}, N = ${N}. ${text}. Colours: FPE violet, AIC orange, MDL green.`;
    $('plot-sel-d').textContent = text;
  }, 20);
}

/** Bars of how often each criterion chose each order, from one simulation result. */
function drawSel(S) {
  const top = Math.max(...CRITERIA.flatMap(c => S.counts[c]));
  const F = axes($('plot-sel'), [0.5, MAX_ORDER + 0.5], [0, top * 1.1], 'chosen order p', 'records', Array.from({length: MAX_ORDER}, (_, i) => i + 1));
  const color = {fpe: css('--violet') || '#a9f', aic: css('--warm'), mdl: css('--mint')}, w = 0.26;
  CRITERIA.forEach((c, j) => S.counts[c].forEach((n, p) => {
    if (p < 1 || !n) return;
    const x0 = F.px(p - 0.39 + j * w), x1 = F.px(p - 0.39 + (j + 1) * w);
    F.body.append(el('rect', {x: x0, y: F.py(n), width: Math.max(1, x1 - x0 - 1), height: F.py(0) - F.py(n), fill: color[c]}));
  }));
}

// ---- Practice ----
function newPractice() {
  practice = practiceProblem((Date.now() + practiceN * 7919) >>> 0);
  $('practice-id').textContent = `#${practiceN++}`;
  $('practice-r').textContent = problemText(practice);
  for (const {id} of PRACTICE_FIELDS) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}
function checkPractice(ev) {
  ev.preventDefault();
  const ok = grade(practice.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
  PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', String(!ok[i])));
  const right = ok.filter(Boolean).length;
  $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct. Hint: a₁ = −r₁(r₀ − r₂)/(r₀² − r₁²) and a₂ = (r₁² − r₀r₂)/(r₀² − r₁²).`;
}
function showSolution() {
  const box = $('practice-solution');
  box.replaceChildren(...solutionText(practice).map(t => html('p', {class: 'lab-formula'}, t)));
  box.hidden = false;
}

// ---- Wiring ----
function init() {
  setValues(DEFAULTS);
  for (const id of ['process', 'length', 'method']) $(id).addEventListener('change', update);
  $('order-p').addEventListener('input', update);
  $('seed').addEventListener('input', update);
  $('reset').addEventListener('click', () => { setValues(DEFAULTS); update(); });
  $('resample').addEventListener('click', () => { $('seed').value = String((lastSeed + 1) % 4294967296); update(); });
  document.querySelectorAll('[data-preset],[data-load]').forEach(b => b.addEventListener('click', () => {
    setValues(PRESETS[b.dataset.preset ?? b.dataset.load]); update();
    if (b.dataset.load) $('experiment').scrollIntoView({behavior: 'smooth'});
  }));
  $('run-sim').addEventListener('click', runSimulation);
  $('practice-form').addEventListener('submit', checkPractice);
  $('practice-show').addEventListener('click', showSolution);
  $('practice-new').addEventListener('click', newPractice);
  new MutationObserver(update).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  // Narrow screens draw at the on-screen width, so redraw when that changes; a finished simulation is redrawn, not rerun.
  const redraw = () => {
    if (lastPlots) { const {A, name, show, proc} = lastPlots; drawPsd(A, name, show); drawPoles(A, proc, show); drawCriteria(A, proc); }
    if (lastSel) drawSel(lastSel);
  };
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redraw);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redraw, 150); });
  newPractice(); update();
}
init();
