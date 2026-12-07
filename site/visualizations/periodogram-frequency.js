// Controller for sections 05–10 of periodogram.html. All mathematics lives in periodogram-frequency-engine.js.
import {theoryCurves, ensemble, kernelMetrics, biasSummary, taperConstants, sinusoidReadout, exactMoments, taper,
  derivationSteps, practiceProblem, PRACTICE_FIELDS, problemText, solutionText, grade} from './periodogram-frequency-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
function el(name, attrs = {}, text) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = text;
  return e;
}
const fmt = (v, d = 4) => (!Number.isFinite(v) ? '—' : (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d));
const sig = v => (!Number.isFinite(v) ? '—' : Math.abs(v) >= 1000 || (v !== 0 && Math.abs(v) < 0.01) ? v.toExponential(3) : v.toPrecision(4));
const db = v => 10 * Math.log10(Math.max(v, 1e-300));
const pathOf = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const figWidth = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
function clear(svg) { for (const n of [...svg.childNodes]) if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }

const DEFAULTS = {'pf-process': 'ar2', 'pf-taper': 'rectangular', 'pf-n': '64', 'pf-norm': 'energy', 'pf-trials': '600', 'pf-seed': '630', 'pf-denom': 'mean', 'pf-f': '0.2'};
const PRESETS = {
  white: {'pf-process': 'white', 'pf-taper': 'rectangular', 'pf-n': '64', 'pf-f': '0'},
  ar4rect: {'pf-process': 'ar4', 'pf-taper': 'rectangular', 'pf-n': '64', 'pf-f': '0.8'},
  ar4hann: {'pf-process': 'ar4', 'pf-taper': 'hann', 'pf-n': '64', 'pf-f': '0.8'},
  ar2short: {'pf-process': 'ar2', 'pf-taper': 'rectangular', 'pf-n': '16', 'pf-f': '0.44'},
  laplace: {'pf-process': 'laplace', 'pf-taper': 'rectangular', 'pf-n': '16', 'pf-f': '0', 'pf-trials': '2000'},
};
const ids = Object.keys(DEFAULTS);
let state = null; // cached computation for the current settings (the probe slider only re-reads it)
let cacheKey = '';
let stepIndex = 0;

function settings() {
  const seedText = $('pf-seed').value.trim(), seed = Number(seedText);
  if (seedText === '' || !Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a whole number from 0 to 4294967295.');
  return {process: $('pf-process').value, taperKind: $('pf-taper').value, N: Number($('pf-n').value), norm: $('pf-norm').value,
    trials: Number($('pf-trials').value), seed, denom: $('pf-denom').value};
}

function compute(s) {
  const key = JSON.stringify([s.process, s.taperKind, s.N, s.norm, s.trials, s.seed]);
  if (key === cacheKey) return state;
  const curves = theoryCurves(s.process, s.taperKind, s.N, s.norm);
  const sim = ensemble(s.process, s.taperKind, s.N, s.trials, s.seed, s.norm);
  const kern = kernelMetrics(s.taperKind, s.N);
  const bias = biasSummary(s.process, s.taperKind, s.N, s.norm === 'energy' ? curves : theoryCurves(s.process, s.taperKind, s.N));
  cacheKey = key;
  state = {s, curves, sim, kern, bias};
  return state;
}

function probeIndex(N) { return Math.round(Number($('pf-f').value) * 2 * N); }

function update() {
  const status = $('pf-status'); status.textContent = ''; status.classList.remove('error');
  let s;
  try { s = settings(); } catch (err) { status.textContent = err.message; status.classList.add('error'); return; }
  const t0 = performance.now(), st = compute({...s});
  st.s.denom = s.denom;
  render(st, performance.now() - t0);
}

function render(st, ms) {
  const {s, curves, sim, kern, bias} = st, j = probeIndex(s.N), f = curves.freqs[j];
  $('pf-f-value').textContent = fmt(f);
  const P = curves.psd[j], E = curves.mean[j], V = curves.variance[j], A = curves.asymVar[j];
  const edge = j === 0 || j === curves.freqs.length - 1;
  $('pf-psd').textContent = sig(P); $('pf-psd-db').textContent = `${fmt(db(P), 2)} dB`;
  $('pf-mean').textContent = sig(E); $('pf-sim-mean').textContent = sig(sim.mean[j]);
  $('pf-var').textContent = sig(V); $('pf-sim-var').textContent = sig(sim.variance[j]);
  $('pf-asym').textContent = sig(A);
  $('pf-asym-note').textContent = `${edge ? '2P²(f): f is 0 or ½' : 'P²(f): 0 < f < ½'}; exact ÷ approx = ${sig(V / A)}`;
  const notes = [];
  if (s.norm === 'coherent' && s.taperKind !== 'rectangular') notes.push(`Coherent-gain scaling multiplies every PSD level by the ENBW (${fmt(taperConstants(s.taperKind, s.N).enbwBins, 3)}); the mean no longer approaches P(f).`);
  if (['uniform', 'laplace'].includes(s.process)) notes.push(`Non-Gaussian i.i.d. data: the exact variance differs from the Gaussian value by ${fmt(exactMoments(s.process, taper(s.taperKind, s.N, s.norm), f).kurtTerm, 4)}, which vanishes as N grows.`);
  if (edge) notes.push(`At f = ${f === 0 ? '0' : '½'} the transform X(f) is real, so the variance ratio is 2 (${s.process === 'white' || s.process.startsWith('ar') ? 'exactly, for Gaussian data' : 'plus a small non-Gaussian term'}).`);
  notes.push(`Computed in ${Math.round(ms)} ms.`);
  $('pf-status').textContent = notes.join(' ');
  drawMean(st, j); drawVar(st, j);
  renderEffects(st); renderNorm(); renderSteps(f);
}

function axes(svg, box, xr, yr, yTicks, yLabel) {
  const {L, R, T, B} = box, sx = v => L + (v - xr[0]) / (xr[1] - xr[0]) * (R - L), sy = v => B - (v - yr[0]) / (yr[1] - yr[0]) * (B - T);
  // Narrow screens: x tick labels drop 5 px so the lowest y tick label and the first x tick label do not touch.
  const xt = narrow() ? 22 : 17, xl = narrow() ? 40 : 36;
  for (let i = 0; i <= 5; i++) {
    const v = i * 0.1; svg.append(el('line', {x1: sx(v), y1: T, x2: sx(v), y2: B, stroke: 'var(--line)'}));
    svg.append(el('text', {x: sx(v), y: B + xt, 'text-anchor': 'middle', fill: 'var(--faint)', 'font-size': 12}, v.toFixed(1)));
  }
  for (const v of yTicks) {
    svg.append(el('line', {x1: L, y1: sy(v), x2: R, y2: sy(v), stroke: 'var(--line)'}));
    svg.append(el('text', {x: L - 7, y: sy(v) + 4, 'text-anchor': 'end', fill: 'var(--faint)', 'font-size': 12}, String(+v.toFixed(2))));
  }
  svg.append(el('text', {x: (L + R) / 2, y: B + xl, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 12}, 'Frequency f (cycles/sample)'));
  svg.append(el('text', {x: 14, y: (T + B) / 2, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 12, transform: `rotate(-90 14 ${(T + B) / 2})`}, yLabel));
  const id = `${svg.id}-clip`, cp = el('clipPath', {id}), defs = el('defs');
  cp.append(el('rect', {x: L, y: T, width: R - L, height: B - T})); defs.append(cp); svg.append(defs);
  const g = el('g', {'clip-path': `url(#${id})`}); svg.append(g);
  return {sx, sy, g};
}
function ticks(lo, hi, n = 5) {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(m => m * mag).find(v => v >= raw);
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v); return out;
}

function drawMean({s, curves, sim}, j) {
  const svg = $('pf-mean-plot'); clear(svg);
  const W = narrow() ? figWidth(svg) : 720; svg.setAttribute('viewBox', `0 0 ${W} 300`);
  const box = {L: 60, R: W - 12, T: 12, B: 252};
  const all = [...curves.psd, ...curves.mean].map(db), first = Array.from(sim.first, db);
  let hi = Math.max(...all) + 5, lo = Math.min(Math.min(...all) - 5, Math.max(hi - 70, Math.min(...first)));
  lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10;
  const {sx, sy, g} = axes(svg, box, [0, 0.5], [lo, hi], ticks(lo, hi), '10·log₁₀ of power (dB)');
  const line = (arr, attrs) => g.append(el('path', {d: pathOf(Array.from(arr, (v, i) => [sx(curves.freqs[i]), sy(Math.max(lo - 20, db(v)))])), fill: 'none', ...attrs}));
  line(sim.first, {stroke: 'var(--violet)', 'stroke-width': 1, opacity: 0.7});
  line(curves.psd, {stroke: 'var(--ink)', 'stroke-width': 2});
  line(curves.mean, {stroke: 'var(--warm)', 'stroke-width': 2.5});
  line(sim.mean, {stroke: 'var(--mint)', 'stroke-width': 1.8, 'stroke-dasharray': '6 4'});
  g.append(el('line', {x1: sx(curves.freqs[j]), y1: box.T, x2: sx(curves.freqs[j]), y2: box.B, stroke: 'var(--mint)', 'stroke-width': 1.5, 'stroke-dasharray': '2 4'}));
  $('pf-mean-d').textContent = `True PSD, exact expected periodogram and ensemble mean of ${sim.trials} records for N = ${s.N}. At f = ${fmt(curves.freqs[j])} the exact mean is ${fmt(db(curves.mean[j]), 2)} dB against a true ${fmt(db(curves.psd[j]), 2)} dB.`;
}

function drawVar({s, curves, sim}, j) {
  const svg = $('pf-var-plot'); clear(svg);
  const W = narrow() ? figWidth(svg) : 720; svg.setAttribute('viewBox', `0 0 ${W} 260`);
  const box = {L: 60, R: W - 12, T: 12, B: 212};
  const den = i => (s.denom === 'psd' ? curves.psd[i] ** 2 : curves.mean[i] ** 2);
  const ex = Array.from(curves.freqs, (_, i) => curves.variance[i] / den(i)), si = Array.from(curves.freqs, (_, i) => sim.variance[i] / den(i)), as = Array.from(curves.freqs, (_, i) => curves.asymVar[i] / den(i));
  const top = Math.min(12, Math.max(3, Math.ceil(Math.max(...ex, ...as) * 1.25)));
  const label = s.denom === 'psd' ? 'Var P̂ / P(f)²' : 'Var P̂ / (E P̂)²';
  const {sx, sy, g} = axes(svg, box, [0, 0.5], [0, top], ticks(0, top, 4), label);
  const line = (arr, attrs) => g.append(el('path', {d: pathOf(arr.map((v, i) => [sx(curves.freqs[i]), sy(Math.min(top * 1.5, v))])), fill: 'none', ...attrs}));
  line(si, {stroke: 'var(--mint)', 'stroke-width': 1.4, opacity: 0.85});
  line(ex, {stroke: 'var(--warm)', 'stroke-width': 2.5});
  // asymptotic: P² inside, 2P² at the two ends (drawn as a line plus end markers)
  g.append(el('path', {d: pathOf(as.slice(1, -1).map((v, i) => [sx(curves.freqs[i + 1]), sy(Math.min(top * 1.5, v))])), fill: 'none', stroke: 'var(--muted)', 'stroke-width': 2, 'stroke-dasharray': '7 5'}));
  for (const i of [0, as.length - 1]) g.append(el('circle', {cx: sx(curves.freqs[i]), cy: sy(Math.min(top, as[i])), r: 5, fill: 'none', stroke: 'var(--muted)', 'stroke-width': 2}));
  g.append(el('line', {x1: sx(curves.freqs[j]), y1: box.T, x2: sx(curves.freqs[j]), y2: box.B, stroke: 'var(--mint)', 'stroke-width': 1.5, 'stroke-dasharray': '2 4'}));
  $('pf-var-d').textContent = `${label} across frequency: exact ${fmt(ex[0], 3)} at f = 0, ${fmt(ex[j], 3)} at f = ${fmt(curves.freqs[j])}, ${fmt(ex[ex.length - 1], 3)} at f = ½; simulated ${fmt(si[j], 3)} at the probe.`;
}

function renderEffects({s, curves, kern, bias}) {
  const mid = Array.from(curves.freqs, (f, i) => [f, curves.variance[i] / curves.mean[i] ** 2]).filter(([f]) => f > 0.05 && f < 0.45).map(p => p[1]);
  const avgMid = mid.reduce((a, b) => a + b, 0) / mid.length, n = curves.freqs.length - 1;
  const fmtBias = b => (b.f == null ? 'none here' : `${b.db > 0 ? '+' : ''}${fmt(b.db, 1)} dB at f = ${fmt(b.f, 3)}`);
  $('fx-leak').textContent = bias.peaks.length ? fmtBias(bias.leakage) : 'flat PSD: none';
  $('fx-sidelobe').textContent = `${fmt(kern.highestSidelobeDb, 1)} dB`;
  $('fx-width').textContent = `${fmt(kern.halfPowerWidthBins, 2)} bins = ${fmt(kern.halfPowerWidth, 4)}`;
  $('fx-null').textContent = fmt(kern.firstNullBins, 2);
  $('fx-local').textContent = bias.peaks.length ? fmtBias(bias.local) : 'no peaks: none';
  $('fx-var').textContent = `${fmt(avgMid, 2)} inside; ${fmt(curves.variance[0] / curves.mean[0] ** 2, 2)} and ${fmt(curves.variance[n] / curves.mean[n] ** 2, 2)} at the ends`;
  $('fx-res').textContent = `Δf ≈ ${fmt(kern.halfPowerWidth, 4)} cycles/sample (N = ${s.N})`;
}

function renderNorm() {
  if (!state) return;
  const {s} = state, kmax = s.N / 2 - 2;
  const k = $('norm-k'); k.max = String(kmax); if (Number(k.value) > kmax) k.value = String(kmax);
  const A = Number($('norm-a').value), sigma2 = Number($('norm-s').value), off = Number($('norm-bin').value), kb = Number(k.value);
  $('norm-a-value').textContent = A.toFixed(2); $('norm-s-value').textContent = sigma2.toFixed(2); $('norm-k-value').textContent = String(kb);
  const f0 = (kb + off) / s.N, r = sinusoidReadout({taperKind: s.taperKind, N: s.N, amplitude: A, f0, sigma2}), c = taperConstants(s.taperKind, s.N);
  const rows = [
    ['Noise floor E P̂ (white part)', r.energy.floor, r.coherent.floor],
    [`Expected peak at f₀ = ${fmt(f0)}`, r.energy.peak, r.coherent.peak],
    [`Expected value at the nearest bin ${fmt(r.binFrequency)}`, r.energy.peakAtBin, r.coherent.peakAtBin],
    ['Amplitude read as 2√((peak − floor)/N), at f₀', r.energy.amplitudeAtPeak, r.coherent.amplitudeAtPeak],
    ['Same, read at the nearest bin', r.energy.amplitudeAtBin, r.coherent.amplitudeAtBin],
  ];
  $('norm-rows').replaceChildren(...rows.map(([label, a, b]) => {
    const tr = document.createElement('tr');
    for (const t of [label, sig(a), sig(b)]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); }
    return tr;
  }));
  $('norm-caption').textContent = `Expected values for the ${s.taperKind} taper, N = ${s.N}, A = ${A.toFixed(2)}, σ² = ${sigma2.toFixed(2)} (true amplitude ${A.toFixed(2)}).`;
  $('norm-note').textContent = `Taper constants: coherent gain Σw/N = ${fmt(c.coherentGain)}, ENBW = NΣw²/(Σw)² = ${fmt(c.enbwBins)} bins. ${off ? `Halfway between bins the reading at the nearest bin is low (scalloping loss ${fmt(kernelMetrics(s.taperKind, s.N).scallopLossDb, 2)} dB); a taper with a wider main lobe loses less.` : 'On a bin, coherent-gain scaling recovers A (up to the small image term from −f₀).'}`;
}

function renderSteps(f) {
  if (!state) return;
  const steps = derivationSteps(state.s.process, state.s.taperKind, state.s.N, f);
  stepIndex = Math.max(0, Math.min(stepIndex, steps.length - 1));
  const st = steps[stepIndex];
  $('pfs-count').textContent = `STEP ${stepIndex + 1} OF ${steps.length}`;
  $('pfs-step-title').textContent = st.title; $('pfs-formula').textContent = st.formula; $('pfs-detail').textContent = st.detail;
  $('pfs-prev').disabled = stepIndex === 0; $('pfs-next').disabled = stepIndex === steps.length - 1;
}

// ------------------------------------------------------------------ practice
let pSeed = 1, problem = null, hints = 0;
const HINTS = [
  'Use the sums Σw and Σw². ENBW = NΣw²/(Σw)², and the coherent-gain floor is σ² times the ENBW.',
];
function newProblem() {
  problem = practiceProblem(pSeed); hints = 0;
  $('pfp-id').textContent = `#${pSeed}`;
  $('pfp-text').textContent = problemText(problem);
  for (const {id} of PRACTICE_FIELDS) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('pfp-feedback').textContent = ''; $('pfp-hints').replaceChildren(); $('pfp-solution').hidden = true; $('pfp-solution').replaceChildren();
}
function checkPractice() {
  const res = grade(problem.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
  PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', res[i] ? 'false' : 'true'));
  const right = res.filter(Boolean).length;
  $('pfp-feedback').textContent = right === 2 ? 'Both correct.' : `${right} of 2 correct. Fields marked invalid need another look.`;
}
function showSolution() {
  $('pfp-solution').replaceChildren(...solutionText(problem).map(t => { const p = document.createElement('p'); p.textContent = t; return p; }));
  $('pfp-solution').hidden = false;
}

// ------------------------------------------------------------------ wiring
function setPressed(name) { for (const b of document.querySelectorAll('[data-pf-preset]')) b.setAttribute('aria-pressed', String(b.dataset.pfPreset === name)); }
function apply(values) { for (const [k, v] of Object.entries(values)) $(k).value = v; }
for (const id of ids) {
  const node = $(id);
  if (id === 'pf-f') node.addEventListener('input', () => { if (state) render(state, 0); });
  else if (id === 'pf-denom') node.addEventListener('change', () => { if (state) { state.s.denom = node.value; render(state, 0); } });
  else node.addEventListener(id === 'pf-seed' ? 'input' : 'change', () => { setPressed(''); update(); });
}
const redraw = () => { if (state) { const j = probeIndex(state.s.N); drawMean(state, j); drawVar(state, j); } };
if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redraw);
{ let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redraw, 150); }); }
for (const b of document.querySelectorAll('[data-pf-preset]')) b.addEventListener('click', () => { apply({...DEFAULTS, ...PRESETS[b.dataset.pfPreset]}); setPressed(b.dataset.pfPreset); update(); });
$('pf-reset').addEventListener('click', () => { apply(DEFAULTS); setPressed(''); stepIndex = 0; update(); });
$('pf-form').addEventListener('submit', e => e.preventDefault());
for (const id of ['norm-a', 'norm-s', 'norm-bin', 'norm-k']) $(id).addEventListener('input', renderNorm);
$('norm-form').addEventListener('submit', e => e.preventDefault());
$('pfs-prev').addEventListener('click', () => { stepIndex--; renderSteps(state.curves.freqs[probeIndex(state.s.N)]); });
$('pfs-next').addEventListener('click', () => { stepIndex++; renderSteps(state.curves.freqs[probeIndex(state.s.N)]); });
$('pfp-new').addEventListener('click', () => { pSeed++; newProblem(); });
$('pfp-check').addEventListener('click', checkPractice);
$('pfp-form').addEventListener('submit', e => { e.preventDefault(); checkPractice(); });
$('pfp-hint').addEventListener('click', () => { if (hints < HINTS.length) { const li = document.createElement('li'); li.textContent = HINTS[hints++]; $('pfp-hints').append(li); } });
$('pfp-show').addEventListener('click', showSolution);

update();
newProblem();
