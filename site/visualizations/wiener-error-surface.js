// Controller for the FIR Wiener lesson. All mathematics lives in wiener-engine.js.
import {model, cost, orthogonality, outputPower, contour, monteCarlo, practiceProblem, solutionText, grade, PRACTICE_FIELDS} from './wiener-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = {alpha: 0.6, beta: -0.4, noise: 0.2, tap0: 0, tap1: 0, seed: 5};
export const PRESETS = {
  base: {alpha: 0.6, beta: -0.4, noise: 0.2},
  clean: {alpha: 0.6, beta: -0.4, noise: 0},
  noisy: {alpha: 0.6, beta: -0.4, noise: 1.2},
  valley: {alpha: 0.85, beta: 0.6, noise: 0.2},
  white: {alpha: 0, beta: 0.6, noise: 0.2},
};
const MC_N = 20000;
let M = null, lastSeed = DEFAULTS.seed, practice = null, practiceN = 1, dragging = false, view = null;

const minus = s => s.replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function html(tag, attrs = {}, text) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const width = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
/** Narrow screens: the coarsest step from 0.5, 1, 2, 5 that leaves at most `max` ticks; multiples of it keep 0. */
const thinStep = ([lo, hi], max) => [0.5, 1, 2, 5].find(s => Math.floor(hi / s) - Math.ceil(lo / s) + 1 <= max) ?? 5;
const clampTap = v => Math.max(-3, Math.min(3, Math.round(v * 100) / 100));

function setValues(v) {
  for (const [k, val] of Object.entries(v)) { const node = $(k); if (node) node.value = String(val); }
}
function readSeed() {
  const s = $('seed').value.trim(), v = Number(s), ok = s !== '' && Number.isInteger(v) && v >= 0 && v <= 4294967295;
  $('seed').setAttribute('aria-invalid', String(!ok)); if (ok) lastSeed = v; return ok;
}
const taps = () => [Number($('tap0').value), Number($('tap1').value)];

function rebuild() {
  try { M = model({alpha: Number($('alpha').value), beta: Number($('beta').value), noise: Number($('noise').value)}); }
  catch (e) { $('error').textContent = e.message; return false; }
  // A square window around the optimum; it changes only with the model, never while dragging.
  const half = Math.max(1.2, 1.15 * Math.sqrt(Math.max(...[1, 4].map(c => (c * M.sd2) / M.eig.values[1]))) / 1.6);
  view = {x: [M.aOpt[0] - half, M.aOpt[0] + half], y: [M.aOpt[1] - half, M.aOpt[1] + half]};
  return true;
}

function update(model_changed = true) {
  for (const id of ['alpha', 'beta', 'noise', 'tap0', 'tap1']) $(`${id}-value`).textContent = fmt(Number($(id).value), 2);
  const okSeed = readSeed();
  $('error').textContent = okSeed ? '' : `Seed must be a whole number from 0 to 4294967295; still using ${lastSeed}.`;
  if (model_changed && !rebuild()) return;
  const a = taps(), J = cost(M, a), o = orthogonality(M, a), mc = monteCarlo(M, a, {N: MC_N, seed: lastSeed});
  $('out-j').textContent = fmt(J);
  $('out-opt').textContent = `(${fmt(M.aOpt[0])}, ${fmt(M.aOpt[1])})`;
  $('out-jmin').textContent = fmt(Math.max(0, M.Jmin));
  $('out-sd2').textContent = fmt(M.sd2);
  const dist = Math.hypot(a[0] - M.aOpt[0], a[1] - M.aOpt[1]), excess = J - M.Jmin;
  $('verdict').textContent = dist < 0.006
    ? `At the optimum (to slider precision): E{e x[n]} = ${fmt(o[0])}, E{e x[n−1]} = ${fmt(o[1])}, and J = J_min = ${fmt(Math.max(0, M.Jmin))}.`
    : `J exceeds J_min by ${fmt(excess)} = (a − a_o)ᵀR(a − a_o). The error is still correlated with the inputs: E{e x[n]} = ${fmt(o[0])}, E{e x[n−1]} = ${fmt(o[1])}.`;
  drawBowl(a, o); drawOrth(o, mc); drawPower(a, J); fillStats();
}

function drawBowl(a, o) {
  const svg = $('plot-bowl'); clear(svg);
  const nw = narrow(), l = 54, r = 14, t = 14, b = 44, W = nw ? width(svg) : 520, H = nw ? W - l - r + t + b : 480;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const px = v => l + (v - view.x[0]) / (view.x[1] - view.x[0]) * (W - l - r);
  const py = v => t + (view.y[1] - v) / (view.y[1] - view.y[0]) * (H - t - b);
  const ink = css('--muted'), line = css('--line'), g = el('g', {'aria-hidden': 'true'});
  const ticks = ([lo, hi]) => { const out = []; for (let v = Math.ceil(lo * 2) / 2; v <= hi + 1e-9; v += 0.5) out.push(v); return out; };
  const nticks = ([lo, hi], max) => { const s = thinStep([lo, hi], max), out = []; for (let k = Math.ceil(lo / s); k * s <= hi + 1e-9; k++) out.push(k * s); return out; };
  for (const xv of nw ? nticks(view.x, Math.floor((W - l - r) / 44)) : ticks(view.x)) { g.append(el('line', {x1: px(xv), x2: px(xv), y1: t, y2: H - b, stroke: line, 'stroke-width': xv === 0 ? 1.4 : 0.6})); g.append(el('text', {x: px(xv), y: H - b + 16, 'text-anchor': 'middle', 'font-size': 11, fill: ink}, fmt(xv, 1))); }
  for (const yv of nw ? nticks(view.y, Math.floor((H - t - b) / 22)) : ticks(view.y)) { g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: line, 'stroke-width': yv === 0 ? 1.4 : 0.6})); g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, fmt(yv, 1))); }
  g.append(el('text', {x: W - r, y: H - 6, 'text-anchor': 'end', 'font-size': 12, fill: ink}, 'a₀'));
  g.append(el('text', {x: nw ? l + 6 : 14, y: nw ? t + 12 : t + 10, 'font-size': 12, fill: ink}, 'a₁'));
  const levels = [0.02, 0.08, 0.2, 0.4, 0.7, 1.1, 1.6, 2.4].map(c => M.Jmin + c * M.sd2);
  levels.forEach((lv, i) => {
    const pts = contour(M, lv, 160);
    if (pts.length) g.append(el('path', {d: pts.map(([x, y], j) => `${j ? 'L' : 'M'}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('') + 'Z', fill: 'none', stroke: css('--violet'), 'stroke-width': 1.2, opacity: 0.35 + 0.6 * (1 - i / levels.length)}));
  });
  const ox = px(M.aOpt[0]), oy = py(M.aOpt[1]);
  g.append(el('path', {d: `M${ox - 7},${oy - 7}L${ox + 7},${oy + 7}M${ox - 7},${oy + 7}L${ox + 7},${oy - 7}`, stroke: css('--ink'), 'stroke-width': 2.2}));
  const cx = Math.max(l, Math.min(W - r, px(a[0]))), cy = Math.max(t, Math.min(H - b, py(a[1])));
  // Steepest-descent direction p − Ra, drawn with a fixed length so it stays readable.
  const n = Math.hypot(o[0], o[1]);
  if (n > 1e-6) {
    const sx = o[0] / (view.x[1] - view.x[0]), sy = o[1] / (view.y[1] - view.y[0]), sn = Math.hypot(sx, sy), L = 46;
    const ex = cx + L * sx / sn, ey = cy - L * sy / sn, ang = Math.atan2(ey - cy, ex - cx);
    g.append(el('line', {x1: cx, y1: cy, x2: ex, y2: ey, stroke: css('--mint'), 'stroke-width': 2.2}));
    g.append(el('path', {d: `M${ex},${ey}L${ex - 8 * Math.cos(ang - 0.4)},${ey - 8 * Math.sin(ang - 0.4)}L${ex - 8 * Math.cos(ang + 0.4)},${ey - 8 * Math.sin(ang + 0.4)}Z`, fill: css('--mint')}));
  }
  g.append(el('circle', {cx, cy, r: 7, fill: css('--warm'), stroke: css('--bg'), 'stroke-width': 2}));
  svg.append(g);
  $('plot-bowl-d').textContent = `Elliptical contours centred on a_o = (${fmt(M.aOpt[0], 3)}, ${fmt(M.aOpt[1], 3)}); eigenvalues of R ${fmt(M.eig.values[0], 3)} and ${fmt(M.eig.values[1], 3)}. Your filter is at (${fmt(a[0], 2)}, ${fmt(a[1], 2)}).`;
  bowlMap = {px, py, l, r, t, b, W, H};
}
let bowlMap = null;

function drawOrth(o, mc) {
  const svg = $('plot-orth'); clear(svg);
  const nw = narrow(), W = nw ? width(svg) : 520, H = 210, l = 54, r = 14, t = 14, b = 34, bw = nw ? 25 : 40, off = nw ? 40 : 60;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const vals = [...o, ...mc.orth.map((m, k) => Math.abs(m) + 2 * mc.se[k])];
  const lim = Math.max(0.05, ...vals.map(Math.abs)) * 1.15;
  const py = v => t + (lim - v) / (2 * lim) * (H - t - b), ink = css('--muted'), g = el('g', {'aria-hidden': 'true'});
  for (const yv of [-lim / 1.15, 0, lim / 1.15]) { g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: css('--line'), 'stroke-width': yv === 0 ? 1.4 : 0.6})); g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, fmt(yv, 2))); }
  [0, 1].forEach(k => {
    const x = l + (k + 0.5) * (W - l - r) / 2;
    g.append(el('rect', {x: x - bw, y: Math.min(py(0), py(o[k])), width: 2 * bw, height: Math.max(1, Math.abs(py(o[k]) - py(0))), fill: css('--violet'), opacity: 0.55}));
    g.append(el('line', {x1: x + off, x2: x + off, y1: py(mc.orth[k] - 2 * mc.se[k]), y2: py(mc.orth[k] + 2 * mc.se[k]), stroke: css('--warm'), 'stroke-width': 1.6}));
    g.append(el('circle', {cx: x + off, cy: py(mc.orth[k]), r: 5, fill: css('--warm')}));
    g.append(el('text', {x, y: H - 10, 'text-anchor': 'middle', 'font-size': 12, fill: ink}, k ? 'E{e[n] x[n−1]}' : 'E{e[n] x[n]}'));
  });
  svg.append(g);
  $('plot-orth-d').textContent = `Exact ${fmt(o[0])} and ${fmt(o[1])}; Monte Carlo ${fmt(mc.orth[0])} ± ${fmt(2 * mc.se[0])} and ${fmt(mc.orth[1])} ± ${fmt(2 * mc.se[1])} (seed ${lastSeed}).`;
}

function drawPower(a, J) {
  const svg = $('plot-power'); clear(svg);
  const nw = narrow(), W = nw ? width(svg) : 520, l = nw ? 80 : 120, r = 20, ink = css('--muted'), g = el('g', {'aria-hidden': 'true'});
  svg.setAttribute('viewBox', `0 0 ${W} 170`);
  const jmin = Math.max(0, M.Jmin), vopt = outputPower(M, M.aOpt), extra = J - jmin;
  const top = Math.max(M.sd2, J) * 1.05, sx = v => (W - l - r) * v / top;
  const bar = (y, parts, label) => {
    let x = l;
    g.append(el('text', {x: l - 8, y: y + 20, 'text-anchor': 'end', 'font-size': 12, fill: ink}, label));
    for (const [v, color, text] of parts) {
      const w = Math.max(0, sx(v));
      g.append(el('rect', {x, y, width: w, height: 30, fill: color, opacity: 0.8}));
      if (w > (nw ? 72 : 58)) g.append(el('text', {x: x + w / 2, y: y + 20, 'text-anchor': 'middle', 'font-size': 11, fill: css('--bg')}, text));
      x += w;
    }
  };
  bar(18, [[jmin, css('--warm'), `J_min ${fmt(jmin, 3)}`], [vopt, css('--mint'), `Var d̂ ${fmt(vopt, 3)}`]], 'optimum');
  g.append(el('line', {x1: l + sx(M.sd2), x2: l + sx(M.sd2), y1: 10, y2: 58, stroke: css('--ink'), 'stroke-width': 1.5, 'stroke-dasharray': '4 3'}));
  g.append(el('text', {x: nw ? Math.min(l + sx(M.sd2), W - 44) : l + sx(M.sd2), y: 66, 'text-anchor': 'middle', 'font-size': 11, fill: ink}, `σ_d² = ${fmt(M.sd2, 3)}`));
  bar(96, [[jmin, css('--warm'), `J_min ${fmt(jmin, 3)}`], [extra, css('--violet'), `excess ${fmt(extra, 3)}`]], 'your taps');
  g.append(el('text', {x: nw ? 8 : l, y: 150, 'font-size': 11, fill: ink}, `J(a) = ${fmt(J, 4)};  J(a) + Var(d̂) = ${fmt(J + outputPower(M, a), 4)}`));
  svg.append(g);
  $('plot-power-d').textContent = `σ_d² = ${fmt(M.sd2)} = J_min ${fmt(jmin)} + Var(d̂_opt) ${fmt(vopt)}. At your taps J = ${fmt(J)}, an excess of ${fmt(extra)}.`;
}

function fillStats() {
  const rows = [
    ['r_x(0) = r_u(0) + σ²', fmt(M.R[0][0])], ['r_x(1) = r_u(1)', fmt(M.R[0][1])],
    ['p₀ = E{x[n]d[n]}', fmt(M.p[0])], ['p₁ = E{x[n−1]d[n]}', fmt(M.p[1])],
    ['eigenvalues of R', `${fmt(M.eig.values[0])}, ${fmt(M.eig.values[1])}`], ['J_min / σ_d²', fmt(Math.max(0, M.Jmin) / M.sd2)],
  ];
  $('stats-body').replaceChildren(...rows.map(([k, v]) => { const tr = html('tr'); tr.append(html('th', {scope: 'row'}, k), html('td', {}, v)); return tr; }));
}

// ---- Dragging ----
function pointerTo(ev) {
  if (!bowlMap || !Number.isFinite(ev.clientX) || !Number.isFinite(ev.clientY)) return;
  const svg = $('plot-bowl'), box = svg.getBoundingClientRect();
  const sx = (ev.clientX - box.left) * bowlMap.W / box.width, sy = (ev.clientY - box.top) * bowlMap.H / box.height;
  const a0 = view.x[0] + (sx - bowlMap.l) / (bowlMap.W - bowlMap.l - bowlMap.r) * (view.x[1] - view.x[0]);
  const a1 = view.y[1] - (sy - bowlMap.t) / (bowlMap.H - bowlMap.t - bowlMap.b) * (view.y[1] - view.y[0]);
  $('tap0').value = String(clampTap(a0)); $('tap1').value = String(clampTap(a1));
  update(false);
}

// ---- Practice ----
function newPractice() {
  practice = practiceProblem((Date.now() + practiceN * 7919) >>> 0);
  $('practice-id').textContent = `#${practiceN++}`;
  const [[r0, r1]] = practice.R;
  $('practice-r').textContent = minus(`[[${r0}, ${r1}], [${r1}, ${r0}]]`);
  $('practice-p').textContent = minus(`[${practice.p.join(', ')}]`);
  $('practice-s').textContent = String(practice.sd2);
  for (const id of ['ans-a0', 'ans-a1', 'ans-j']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}
function checkPractice(ev) {
  ev.preventDefault();
  const ok = grade(practice.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
  PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', String(!ok[i])));
  const right = ok.filter(Boolean).length;
  $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct. Hint: for R = [[r₀, r₁], [r₁, r₀]], R⁻¹ = [[r₀, −r₁], [−r₁, r₀]]/(r₀² − r₁²).`;
}
function showSolution() {
  $('practice-solution').replaceChildren(...solutionText(practice).map(t => html('p', {class: 'lab-formula'}, t)));
  $('practice-solution').hidden = false;
}

// ---- Wiring ----
function init() {
  setValues(DEFAULTS);
  for (const id of ['alpha', 'beta', 'noise']) $(id).addEventListener('input', () => update(true));
  for (const id of ['tap0', 'tap1']) $(id).addEventListener('input', () => update(false));
  $('seed').addEventListener('input', () => update(false));
  $('reset').addEventListener('click', () => { setValues(DEFAULTS); update(true); });
  $('snap').addEventListener('click', () => { $('tap0').value = String(clampTap(M.aOpt[0])); $('tap1').value = String(clampTap(M.aOpt[1])); update(false); });
  document.querySelectorAll('[data-preset],[data-load]').forEach(b => b.addEventListener('click', () => {
    setValues({...PRESETS[b.dataset.preset ?? b.dataset.load], tap0: 0, tap1: 0}); update(true);
    if (b.dataset.load) $('experiment').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }));
  const svg = $('plot-bowl');
  svg.addEventListener('pointerdown', ev => { dragging = true; svg.setPointerCapture?.(ev.pointerId); pointerTo(ev); });
  svg.addEventListener('pointermove', ev => { if (dragging) pointerTo(ev); });
  for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => { dragging = false; });
  $('practice-form').addEventListener('submit', checkPractice);
  $('practice-show').addEventListener('click', showSolution);
  $('practice-new').addEventListener('click', newPractice);
  new MutationObserver(() => update(false)).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', () => update(false));
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(() => update(false), 150); });
  newPractice(); update(true);
}
if (typeof document !== 'undefined') init();
