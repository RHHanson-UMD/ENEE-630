// Controller for the sparse-recovery lesson. All mathematics lives in sparse-engine.js.
import {
  matVec, norm1, norm2, sub, soft, shrinkDemo, noiseCloud, basisPursuit, explore, parseMatrix, MATRIX_PRESETS,
  randomUnitColumns, spikesAndHadamard, coherence, recoveryCurve, sparseVector, practiceProblem, solutionText, grade, PRACTICE_FIELDS,
} from './sparse-engine.js';

export { solutionText };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { sk: 4, ssig: 0.35, slam: 1.2, sseed: 8, nd: -1.5, nlam: 0.2, ga: 48, gy: 1.1, gr: 0.6, gv: 35, rn: 16, rl: 32, rseed: 3 };
/** The 3-D example: an original 2 × 3 system with a 1-sparse θ₀. */
export const X3 = [[1, 0.35, -0.6], [0.25, 1, 0.8]], THETA3 = [0, 1.3, 0];
export const RECOVERY_TRIALS = 8;

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const vec = (v, d = 2) => `(${v.map(x => fmt(x, d)).join(', ')})`;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** Label scale. On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const fs = () => 1;
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', text: css('--ink') || '#eef', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', c: css('--sp3') || '#b6a5fa', band: css('--line') || '#333' });
/** Drawing width: 1040 units on wide screens; on narrow screens the figure's rendered width in CSS pixels. */
const width = id => (narrow() ? Math.max(260, Math.round($(id).getBoundingClientRect().width) || 320) : 1040);
/** Drawing height: H on wide screens; on narrow screens H scaled to the drawing width as on a 520-unit figure, at least 200. */
const height = (W, H) => (narrow() ? Math.max(200, Math.round(H * W / 520)) : H);
function marker(g, kind, x, y, color, r = 5) {
  const s = r * Math.min(fs(), 1.2);
  if (kind === 'ring') g.append(el('circle', { cx: x, cy: y, r: s + 1, fill: 'none', stroke: color, 'stroke-width': 2 }));
  else if (kind === 'square') g.append(el('rect', { x: x - s, y: y - s, width: 2 * s, height: 2 * s, fill: 'none', stroke: color, 'stroke-width': 2 }));
  else if (kind === 'diamond') g.append(el('path', { d: `M${x},${y - s - 2}L${x + s + 2},${y}L${x},${y + s + 2}L${x - s - 2},${y}Z`, fill: color, stroke: color }));
  else if (kind === 'cross') g.append(el('path', { d: `M${x - s},${y - s}L${x + s},${y + s}M${x - s},${y + s}L${x + s},${y - s}`, stroke: color, 'stroke-width': 2.5 }));
  else g.append(el('circle', { cx: x, cy: y, r: s * 0.8, fill: color }));
}
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, l = 54 }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  // The x tick labels sit 4 units lower than the axis needs, clear of the lowest y tick label at the corner. On desktop the
  // margin is 2 units taller, so the last x tick label also stays clear of the right-aligned x title.
  const r = 14, t = 14, b = narrow() ? 40 : 42, xt = 20, px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), c = C(), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: py(Math.max(y0, Math.min(0, y1))), y2: py(Math.max(y0, Math.min(0, y1))), stroke: c.line, 'stroke-width': 1.2 }));
  if (x0 <= 0 && x1 >= 0) g.append(el('line', { x1: px(0), x2: px(0), y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  for (const v of xticks ?? [x0, (x0 + x1) / 2, x1]) g.append(el('text', { x: px(v), y: H - b + xt * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, fmt(v, Number.isInteger(v) ? 0 : 1)));
  for (const v of yticks ?? [y0, (y0 + y1) / 2, y1]) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, fmt(v, Number.isInteger(v) ? 0 : 1)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g);
  return { g, px, py, c };
}

// ---------------------------------------------------------------- 1. shrink against threshold

export function shrinkModel() {
  const k = Number($('sk').value), sigma = Number($('ssig').value), lambda = Number($('slam').value), seed = Number($('sseed').value);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('The seed must be a whole number from 0 to 4294967295.');
  const theta0 = sparseVector(16, k, seed);
  return { theta0, lambda, ...shrinkDemo({ N: 24, l: 16, theta0, sigma, lambda, seed: seed + 17 }) };
}
function updateShrink() {
  for (const id of ['sk', 'ssig', 'slam']) $(`${id}-value`).textContent = $(id).value;
  let M; try { M = shrinkModel(); $('serror').textContent = ''; } catch (e) { $('serror').textContent = e.message; return; }
  const err = v => norm2(sub(v, M.theta0)), nnz = v => v.filter(x => x !== 0).length, tau = M.lambda / 2;
  $('serr').textContent = `${fmt(err(M.ls))}, ${fmt(err(M.ridge))}, ${fmt(err(M.lasso))}`;
  $('snnz').textContent = `${nnz(M.ls)}, ${nnz(M.ridge)}, ${nnz(M.lasso)}`;
  $('stau').textContent = fmt(tau, 3);
  const all = [...M.theta0, ...M.ls].map(Math.abs), top = Math.max(1, tau, ...all) * 1.1, W = width('plot-est');
  const { g, px, py, c } = frame($('plot-est'), W, height(W, 300), { x0: -0.5, x1: 15.5, y0: -top, y1: top, xlabel: 'j', xticks: [0, 5, 10, 15] });
  g.append(el('rect', { x: px(-0.5), y: py(tau), width: px(15.5) - px(-0.5), height: py(-tau) - py(tau), fill: c.band, opacity: 0.35 }));
  M.theta0.forEach((v, j) => { g.append(el('line', { x1: px(j), x2: px(j), y1: py(0), y2: py(v), stroke: c.text, 'stroke-width': 2 })); marker(g, 'dot', px(j), py(v), c.text); });
  M.ls.forEach((v, j) => marker(g, 'ring', px(j - 0.22), py(v), c.ink));
  M.ridge.forEach((v, j) => marker(g, 'square', px(j + 0.0), py(v), c.b, 4));
  M.lasso.forEach((v, j) => marker(g, 'diamond', px(j + 0.22), py(v), c.a, 3));
  // scalar maps
  const zr = 3, W2 = width('plot-maps'), F = frame($('plot-maps'), W2, height(W2, 300), { x0: -zr, x1: zr, y0: -zr, y1: zr, xlabel: 'z', ylabel: 'θ̂', xticks: [-3, -tau, 0, tau, 3].filter((v, i, a) => a.indexOf(v) === i).filter(v => !narrow() || v === 0 || Math.abs(v) === 3 || (Math.abs(v) * (W2 - 68) / 6 >= 24 && (3 - Math.abs(v)) * (W2 - 68) / 6 >= 26)) });
  const zs = Array.from({ length: 241 }, (_, i) => -zr + i / 40), path = f => zs.map((z, i) => `${i ? 'L' : 'M'}${F.px(z).toFixed(1)},${F.py(f(z)).toFixed(1)}`).join('');
  F.g.append(el('path', { d: path(z => z), fill: 'none', stroke: F.c.ink, 'stroke-width': 1.2 }));
  F.g.append(el('path', { d: path(z => z / (1 + M.lambda)), fill: 'none', stroke: F.c.b, 'stroke-width': 2.2, 'stroke-dasharray': '7 5' }));
  F.g.append(el('path', { d: path(z => soft(z, tau)), fill: 'none', stroke: F.c.a, 'stroke-width': 2.6 }));
}

// ---------------------------------------------------------------- 2. noise amplification

function updateNoise() {
  const delta = 10 ** Number($('nd').value), lambda = Number($('nlam').value);
  $('nd-value').textContent = fmt(delta, 3); $('nlam-value').textContent = fmt(lambda, 2);
  const R = noiseCloud({ delta, lambda, draws: 200 });
  $('ngain-ls').textContent = fmt(R.lsGain, 1); $('ngain-r').textContent = fmt(R.ridgeGain, 2); $('nbias').textContent = fmt(norm2(sub(R.ridgeMean, R.theta0)), 3);
  const pts = [...R.ls, ...R.ridge, R.theta0], span = Math.min(30, Math.max(2, ...pts.map(p => Math.max(Math.abs(p[0] - 1), Math.abs(p[1] - 0.6))))) * 1.05;
  const W = width('plot-cloud'), H = height(W, 360), x0 = 1 - span * (W / H) * 0.55, x1 = 1 + span * (W / H) * 0.55;
  const { g, px, py, c } = frame($('plot-cloud'), W, H, { x0, x1, y0: 0.6 - span, y1: 0.6 + span, xlabel: 'θ₁', ylabel: 'θ₂' });
  const inside = p => p[0] >= x0 && p[0] <= x1 && Math.abs(p[1] - 0.6) <= span;
  R.ls.filter(inside).forEach(p => g.append(el('circle', { cx: px(p[0]), cy: py(p[1]), r: 3.5, fill: 'none', stroke: c.ink, 'stroke-width': 1.2 })));
  R.ridge.filter(inside).forEach(p => g.append(el('circle', { cx: px(p[0]), cy: py(p[1]), r: 2.6, fill: c.a })));
  marker(g, 'cross', px(R.theta0[0]), py(R.theta0[1]), c.b, 7);
}

// ---------------------------------------------------------------- 3. geometry

/** Slider position 0–71 to the row direction in degrees: 5–40 and 50–85. */
export const angleFromIndex = i => (i < 36 ? 5 + i : 14 + i);
export function geometry2d(angleDeg, y) {
  const a = (angleDeg * Math.PI) / 180, x = [Math.cos(a), Math.sin(a)], bp = basisPursuit([x], [y]);
  return { x, p1: bp.theta, r1: norm1(bp.theta) };
}
const gaDeg = () => angleFromIndex(Number($('ga').value));
function updateGeo2() {
  for (const id of ['gy', 'gr']) $(`${id}-value`).textContent = $(id).value;
  $('ga-value').textContent = String(gaDeg());
  const G = geometry2d(gaDeg(), Number($('gy').value)), r = Number($('gr').value);
  $('g-p1').textContent = vec(G.p1); $('g-r').textContent = fmt(G.r1);
  const W = width('plot-2d'), H = height(W, 380), half = 2.6, ar = W / H;
  const { g, px, py, c } = frame($('plot-2d'), W, H, { x0: -half * ar * 0.6, x1: half * ar * 0.6, y0: -half * 0.85, y1: half * 0.85, xlabel: 'θ₁', ylabel: 'θ₂', xticks: [-2, -1, 0, 1, 2], yticks: [-2, -1, 0, 1, 2] });
  // solution line x·θ = y through its θ₁-axis point (y/x₁, 0), direction (−x₂, x₁)
  const yv = Number($('gy').value), P = t => [yv / G.x[0] - t * G.x[1], t * G.x[0]], A = P(-8), B = P(8);
  g.append(el('line', { x1: px(A[0]), y1: py(A[1]), x2: px(B[0]), y2: py(B[1]), stroke: c.text, 'stroke-width': 2 }));
  g.append(el('path', { d: `M${px(r)},${py(0)}L${px(0)},${py(r)}L${px(-r)},${py(0)}L${px(0)},${py(-r)}Z`, fill: 'none', stroke: c.a, 'stroke-width': 2.2, 'stroke-opacity': r >= G.r1 - 1e-9 ? 1 : 0.6 }));
  marker(g, 'diamond', px(G.p1[0]), py(G.p1[1]), c.a, 5);
}
export function geometry3d() {
  const y = matVec(X3, THETA3), bp = basisPursuit(X3, y);
  return { y, p1: bp.theta, r1: bp.l1 };
}
function updateGeo3() {
  $('gv-value').textContent = $('gv').value;
  const G = geometry3d(), phi = (Number($('gv').value) * Math.PI) / 180, el2 = 0.38, W = width('plot-3d'), H = height(W, 400), c = C(), svg = $('plot-3d');
  $('g3-t0').textContent = vec(THETA3); $('g3-p1').textContent = vec(G.p1);
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const s = Math.min(W, H) * 0.24, cx = W / 2, cy = H / 2 + 10;
  const proj = ([a, b, z]) => { const xr = a * Math.cos(phi) - b * Math.sin(phi), d = a * Math.sin(phi) + b * Math.cos(phi); return [cx + s * xr, cy - s * (z * Math.cos(el2) + d * Math.sin(el2))]; };
  const g = el('g', { 'aria-hidden': 'true' }), seg = (p, q, attrs) => { const [x1, y1] = proj(p), [x2, y2] = proj(q); g.append(el('line', { x1, y1, x2, y2, ...attrs })); };
  for (let i = 0; i < 3; i++) { const e = [0, 0, 0]; e[i] = 1.8; const m = e.map(v => -v); seg(m, e, { stroke: c.line, 'stroke-width': 1 }); const [tx, ty] = proj(e); g.append(el('text', { x: tx + 4, y: ty, 'font-size': 12 * fs(), fill: c.ink }, `θ${'₁₂₃'[i]}`)); }
  // octahedron of ℓ1 radius r1
  const r1 = G.r1, V = [[r1, 0, 0], [-r1, 0, 0], [0, r1, 0], [0, -r1, 0], [0, 0, r1], [0, 0, -r1]];
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) if (Math.floor(i / 2) !== Math.floor(j / 2)) seg(V[i], V[j], { stroke: c.a, 'stroke-width': 1.6, 'stroke-opacity': 0.85 });
  // solution line θ = θ₀ + t·n with n spanning null(X3)
  const n = [X3[0][1] * X3[1][2] - X3[0][2] * X3[1][1], X3[0][2] * X3[1][0] - X3[0][0] * X3[1][2], X3[0][0] * X3[1][1] - X3[0][1] * X3[1][0]], nn = norm2(n), u = n.map(v => v / nn);
  seg(THETA3.map((v, i) => v - 2.4 * u[i]), THETA3.map((v, i) => v + 2.4 * u[i]), { stroke: c.text, 'stroke-width': 2.2 });
  const [a1, b1] = proj(G.p1);
  svg.append(g);
  const g2 = el('g', { 'aria-hidden': 'true' }); marker(g2, 'diamond', a1, b1, c.a, 5); svg.append(g2);
}

// ---------------------------------------------------------------- 4. spark explorer

function updateSpark() {
  let X; try { X = parseMatrix($('mx').value); $('mxerror').textContent = ''; $('mx').setAttribute('aria-invalid', 'false'); }
  catch (e) { $('mxerror').textContent = e.message; $('mx').setAttribute('aria-invalid', 'true'); return; }
  const E = explore(X), dep = new Set(E.columns ?? []);
  $('mx-rank').textContent = String(E.rank);
  $('mx-spark').textContent = E.spark === Infinity ? '∞ (columns independent)' : `${E.spark}: columns ${E.columns.map(j => j + 1).join(', ')}`;
  $('mx-mu').textContent = Number.isNaN(E.mu) ? 'undefined (a zero column)' : X[0].length < 2 ? 'needs two columns' : E.pair ? `${fmt(E.mu, 4)}: columns ${E.pair.map(j => j + 1).join(' and ')}` : '0 (columns orthogonal)';
  $('mx-bound').textContent = Number.isNaN(E.mu) ? '—' : `${E.mu === 0 ? '∞' : fmt(E.sparkBound, 3)}, ${E.mu === 0 ? '∞' : fmt(E.sparsityLimit, 3)}`;
  $('mx-table').replaceChildren(...X.map(row => { const tr = document.createElement('tr'); row.forEach((v, j) => { const td = document.createElement('td'); td.textContent = minus(String(v)); if (dep.has(j)) td.dataset.dep = 'true'; tr.append(td); }); return tr; }));
  const sMax = Number.isNaN(E.mu) || E.mu === 0 ? null : Math.ceil(E.sparsityLimit) - 1;
  $('mxstatus').textContent = (E.spark === Infinity ? 'Every set of columns is independent, so any solution is the unique sparsest one. ' : `Spark ${E.spark} ${E.spark >= E.sparkBound - 1e-12 ? '≥' : '<'} 1 + 1/μ = ${fmt(E.sparkBound, 3)}, as the bound requires. ${Math.ceil(E.spark / 2) - 1 >= 1 ? `Any solution with at most ${Math.ceil(E.spark / 2) - 1} nonzero${Math.ceil(E.spark / 2) - 1 > 1 ? 's' : ''} is the unique sparsest one.` : 'That guarantees uniqueness for no nonzero solution.'} `)
    + (sMax == null ? '' : sMax >= 1 ? `The coherence condition guarantees recovery for s ≤ ${sMax}.` : 'The coherence condition here guarantees nothing: ½(1 + 1/μ) ≤ 1.');
}

// ---------------------------------------------------------------- 5. recovery

export function recoveryMatrix() {
  if ($('rtype').value === 'hadamard') return spikesAndHadamard(16);
  const N = Number($('rn').value), l = Number($('rl').value), seed = Number($('rseed').value);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('The seed must be a whole number from 0 to 4294967295.');
  if (l <= N) throw new RangeError('Choose more columns than rows, so the system is underdetermined.');
  return randomUnitColumns(N, l, seed);
}
function updateRecovery() {
  for (const id of ['rn', 'rl']) $(`${id}-value`).textContent = $(id).value;
  const hadamard = $('rtype').value === 'hadamard'; $('rn').disabled = hadamard; $('rl').disabled = hadamard;
  let X; try { X = recoveryMatrix(); $('rerror').textContent = ''; } catch (e) { $('rerror').textContent = e.message; return; }
  const N = X.length, sMax = Math.min(Math.floor(N / 2) + 2, 12), { mu } = coherence(X), lim = (1 + 1 / mu) / 2;
  const curve = recoveryCurve(X, sMax, RECOVERY_TRIALS, Number($('rseed').value) || 0);
  let best = 0; for (const p of curve) { if (p.rate === 1) best = p.s; else break; }
  $('r-mu').textContent = fmt(mu, 4); $('r-lim').textContent = fmt(lim, 3); $('r-best').textContent = String(best);
  const W = width('plot-rec'), { g, px, py, c } = frame($('plot-rec'), W, height(W, 300), { x0: 0.5, x1: sMax + 0.5, y0: 0, y1: 1, xlabel: 's', ylabel: 'exact', xticks: curve.map(p => p.s).filter(s => sMax <= 12 || s % 2 === 0), yticks: [0, 0.5, 1] });
  g.append(el('line', { x1: px(Math.min(lim, sMax + 0.5)), x2: px(Math.min(lim, sMax + 0.5)), y1: py(0), y2: py(1), stroke: c.b, 'stroke-width': 2, 'stroke-dasharray': '7 5' }));
  const bw = (px(1.4) - px(1)) * 1.5;
  curve.forEach(p => g.append(el('rect', { x: px(p.s) - bw / 2, y: py(p.rate), width: bw, height: Math.max(0, py(0) - py(p.rate)), fill: c.a, opacity: 0.85 })));
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-z').textContent = vec(practice.z, 1); $('practice-lam').textContent = String(practice.lambda); $('practice-k').textContent = String(practice.k + 1);
  for (const id of ['ans-ridge', 'ans-lasso', 'ans-nnz']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function redrawAll() { updateShrink(); updateNoise(); updateGeo2(); updateGeo3(); updateSpark(); updateRecovery(); }
function init() {
  for (const id of ['sk', 'ssig', 'slam', 'sseed']) $(id).addEventListener('input', updateShrink);
  for (const id of ['nd', 'nlam']) $(id).addEventListener('input', updateNoise);
  for (const id of ['ga', 'gy', 'gr']) $(id).addEventListener('input', updateGeo2);
  $('g-l1').addEventListener('click', () => { $('gr').value = String(geometry2d(gaDeg(), Number($('gy').value)).r1); updateGeo2(); });
  $('gv').addEventListener('input', updateGeo3);
  $('mx').addEventListener('input', updateSpark);
  document.querySelectorAll('[data-matrix]').forEach(b => b.addEventListener('click', () => { $('mx').value = MATRIX_PRESETS[b.dataset.matrix].text; updateSpark(); }));
  $('rtype').addEventListener('change', updateRecovery);
  for (const id of ['rn', 'rl']) $(id).addEventListener('input', () => { $(`${id}-value`).textContent = $(id).value; });
  $('rrun').addEventListener('click', updateRecovery);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ok = grade(practice.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
    PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length;
    $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redrawAll, 150); });
  redrawAll();
}
if (typeof document !== 'undefined') init();
