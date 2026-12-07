import {
  validateModel, trueAcf, truePsd, generate, ensembleStats, expectedEstimate, analyze,
  parseSequence, derivationSteps, practiceProblem, LIMITS,
  PRACTICE_FIELDS, practiceSums, problemText, solutionText, grade,
} from './acf-engine.js';

const $ = id => document.getElementById(id);
const DEFAULTS = {model: 'ar1', N: 32, a: 0.8, sigma2: 1, amp: 2, f0: 0.12, M: 16, trials: 200, seed: 630, custom: '1, 0, 1'};
const PRESETS = {
  counter: {model: 'custom', custom: '1, 0, 1', M: 3},
  strong: {model: 'ar1', N: 12, a: 0.95, sigma2: 1, M: 12, trials: 200},
  harm: {model: 'harmonic', N: 12, amp: 2, f0: 0.21, sigma2: 0.05, M: 12, trials: 200, seed: 4},
  white: {model: 'white', N: 200, sigma2: 1, M: 32, trials: 100},
};
const FIELDS = ['model', 'N', 'a', 'sigma2', 'amp', 'f0', 'M', 'trials', 'seed', 'custom'];
const NS = 'http://www.w3.org/2000/svg';
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const screenW = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
let step = 0, current = null;
const fmt = (v, d = 4) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }

function num(id, {integer = false, min, max}) {
  const raw = $(id).value.trim(), v = Number(raw);
  const ok = raw !== '' && Number.isFinite(v) && (!integer || Number.isInteger(v)) && v >= min && v <= max;
  $(id).setAttribute('aria-invalid', ok ? 'false' : 'true');
  if (!ok) throw new RangeError(`${$(id).closest('label').firstChild.textContent.trim()} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}.`);
  return v;
}

function readInputs() {
  for (const f of FIELDS) $(f).removeAttribute('aria-invalid');
  const kind = $('model').value;
  if (kind === 'custom') {
    let x;
    try { x = parseSequence($('custom').value); } catch (e) { $('custom').setAttribute('aria-invalid', 'true'); throw e; }
    return {kind, x, M: Math.min(num('M', {integer: true, min: 1, max: LIMITS.maxToeplitz}), x.length)};
  }
  const N = num('N', {integer: true, min: 4, max: LIMITS.maxN});
  const sigma2 = num('sigma2', {min: kind === 'harmonic' ? 0 : 0.01, max: 100});
  const model = kind === 'ar1' ? {kind, a: num('a', {min: -0.98, max: 0.98}), sigma2}
    : kind === 'white' ? {kind, sigma2}
    : {kind, amp: num('amp', {min: 0, max: 10}), f0: num('f0', {min: 0, max: 0.5}), sigma2};
  validateModel(model);
  const M = num('M', {integer: true, min: 1, max: LIMITS.maxToeplitz});
  const trials = num('trials', {integer: true, min: 2, max: LIMITS.maxTrials});
  const seed = num('seed', {integer: true, min: 0, max: 4294967295});
  return {kind, model, N, M: Math.min(M, N), trials, seed, x: generate(model, N, seed)};
}

function syncVisibility() {
  const kind = $('model').value;
  document.querySelectorAll('[data-for-models]').forEach(l => { l.hidden = !l.dataset.forModels.split(' ').includes(kind); });
  $('resample').disabled = kind === 'custom';
}

/** Generic SVG axes. xs: [min,max], ys: [min,max]. Returns mapping functions and a group to draw into. */
function axes(svg, xr, yr, xlabel, ylabel) {
  [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title') n.remove(); });
  const nar = narrow(), W = nar ? screenW(svg) : 520, H = nar ? 240 : 260, l = 54, r = 14, t = nar ? 26 : 14, b = 40;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const px = v => l + (v - xr[0]) / (xr[1] - xr[0] || 1) * (W - l - r);
  const py = v => t + (yr[1] - v) / (yr[1] - yr[0] || 1) * (H - t - b);
  const ink = css('--muted') || '#aab', line = css('--line') || '#333';
  const g = el('g', {'aria-hidden': 'true'});
  for (const yv of niceTicks(yr)) {
    g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: line, 'stroke-width': 0.8}));
    g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, +yv.toPrecision(4)));
  }
  for (const xv of niceTicks(xr, nar ? 3 : 5)) g.append(el('text', {x: px(xv), y: H - b + (nar ? 17 : 15), 'text-anchor': 'middle', 'font-size': 11, fill: ink}, +xv.toPrecision(4)));
  if (yr[0] < 0 && yr[1] > 0) g.append(el('line', {x1: l, x2: W - r, y1: py(0), y2: py(0), stroke: ink, 'stroke-width': 1.4}));
  g.append(el('text', {x: (l + W - r) / 2, y: H - (nar ? 4 : 6), 'text-anchor': 'middle', 'font-size': 12, fill: ink}, xlabel));
  // Narrow screens: the y-axis title sits above the plot, clear of the tick labels.
  g.append(nar ? el('text', {x: l, y: 15, 'font-size': 12, fill: ink}, ylabel)
    : el('text', {x: 13, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: ink, transform: `rotate(-90 13 ${H / 2})`}, ylabel));
  svg.append(g);
  const body = el('g', {'aria-hidden': 'true'});
  svg.append(body);
  return {px, py, body};
}
/** Tick values at multiples of 1, 2 or 5 × 10^n, about five across the range. */
function niceTicks([lo, hi], n = 5) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step; v += step) out.push(Math.abs(v) < 1e-12 * step ? 0 : v);
  return out;
}
const range = (vals, pad = 0.08) => { let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals); if (hi - lo < 1e-9) { hi += 1; lo -= 1; } const p = (hi - lo) * pad; return [lo - p, hi + p]; };
const path = (pts, px, py) => pts.map((p, i) => `${i ? 'L' : 'M'}${px(p[0]).toFixed(1)},${py(p[1]).toFixed(1)}`).join('');

function draw(inp, a, ens) {
  const mint = css('--mint') || '#8be6d9', warm = css('--warm') || '#f2c18c', ink = css('--ink') || '#fff', violet = css('--violet') || '#b6a5fa';
  const N = a.N;
  // Record
  { const {px, py, body} = axes($('plot-x'), [0, N - 1], range(inp.x), 'n', 'x[n]');
    for (let n = 0; n < N; n++) { body.append(el('line', {x1: px(n), x2: px(n), y1: py(0), y2: py(inp.x[n]), stroke: violet, 'stroke-width': 1.4})); body.append(el('circle', {cx: px(n), cy: py(inp.x[n]), r: N > 80 ? 1.6 : 3, fill: violet})); } }
  // ACF
  const L = Math.min(N - 1, 64);
  const lags = Array.from({length: L + 1}, (_, k) => k);
  const vals = [...a.biased.slice(0, L + 1), ...a.unbiased.slice(0, L + 1)];
  if (ens) for (const key of ['biased', 'unbiased']) lags.forEach(k => vals.push(ens[key].mean[k] + ens[key].sd[k], ens[key].mean[k] - ens[key].sd[k]));
  { const {px, py, body} = axes($('plot-acf'), [0, L], range(vals), 'lag k', 'autocorrelation');
    if (ens) for (const [key, color] of [['unbiased', warm], ['biased', mint]]) {
      const up = lags.map(k => [k, ens[key].mean[k] + ens[key].sd[k]]), dn = lags.map(k => [k, ens[key].mean[k] - ens[key].sd[k]]).reverse();
      body.append(el('path', {d: path(up, px, py) + path(dn, px, py).replace('M', 'L') + 'Z', fill: color, opacity: 0.22}));
    }
    if (inp.model) {
      body.append(el('path', {d: path(lags.map(k => [k, trueAcf(inp.model, k)]), px, py), fill: 'none', stroke: ink, 'stroke-width': 2}));
      body.append(el('path', {d: path(lags.map(k => [k, expectedEstimate(inp.model, N, 'biased', k)]), px, py), fill: 'none', stroke: mint, 'stroke-width': 2, 'stroke-dasharray': '6 4'}));
    }
    const s = L > 40 ? 2 : 3.2;
    lags.forEach(k => {
      body.append(el('rect', {x: px(k) - s, y: py(a.unbiased[k]) - s, width: 2 * s, height: 2 * s, fill: 'none', stroke: warm, 'stroke-width': 1.5}));
      body.append(el('circle', {cx: px(k), cy: py(a.biased[k]), r: s, fill: mint}));
    }); }
  // PSD
  { const truth = inp.model ? a.freqs.map(f => truePsd(inp.model, f)) : null;
    const lines = truth ? truth[0].lines.filter(l => l.f >= 0) : [];
    const pv = [...a.corrB, ...a.corrU, ...(truth ? truth.map(t => t.density) : []), ...lines.map(l => l.power)];
    const {px, py, body} = axes($('plot-psd'), [0, 0.5], range(pv), 'frequency f (cycles/sample)', 'power');
    if (truth) {
      body.append(el('path', {d: path(a.freqs.map((f, i) => [f, truth[i].density]), px, py), fill: 'none', stroke: ink, 'stroke-width': 2}));
      for (const ln of lines) { body.append(el('line', {x1: px(ln.f), x2: px(ln.f), y1: py(0), y2: py(ln.power), stroke: ink, 'stroke-width': 2})); body.append(el('path', {d: `M${px(ln.f) - 5},${py(ln.power) + 8}L${px(ln.f)},${py(ln.power)}L${px(ln.f) + 5},${py(ln.power) + 8}`, fill: 'none', stroke: ink, 'stroke-width': 2})); }
    }
    body.append(el('path', {d: path(a.freqs.map((f, i) => [f, a.corrB[i]]), px, py), fill: 'none', stroke: mint, 'stroke-width': 2}));
    body.append(el('path', {d: path(a.freqs.map((f, i) => [f, a.corrU[i]]), px, py), fill: 'none', stroke: warm, 'stroke-width': 2, 'stroke-dasharray': '5 4'})); }
  // Eigenvalues
  { const M = a.M, idx = Array.from({length: M}, (_, i) => i + 1);
    const {px, py, body} = axes($('plot-eig'), [0.5, M + 0.5], range([...a.eigB, ...a.eigU]), 'index (sorted ascending)', 'eigenvalue');
    idx.forEach((i, j) => {
      body.append(el('rect', {x: px(i) - 3.5, y: py(a.eigU[j]) - 3.5, width: 7, height: 7, fill: 'none', stroke: warm, 'stroke-width': 1.6}));
      body.append(el('circle', {cx: px(i), cy: py(a.eigB[j]), r: 3.2, fill: mint}));
    }); }
}

function update() {
  syncVisibility();
  let inp;
  try { inp = readInputs(); } catch (e) { $('error').textContent = e.message + ' Showing the last valid result.'; return; }
  $('error').textContent = '';
  const a = analyze(inp.x, {toeplitzSize: inp.M, freqCount: 257});
  const ens = inp.model ? ensembleStats(inp.model, inp.N, inp.trials, inp.seed, Math.min(inp.N - 1, 64)) : null;
  current = {inp, a};
  $('out-r0').textContent = fmt(a.biased[0]);
  $('out-eigb').textContent = fmt(a.eigB[0]);
  $('out-eigu').textContent = fmt(a.eigU[0]);
  $('out-corru').textContent = fmt(a.minCorrU);
  $('out-ratio').textContent = a.biased[0] === 0 ? 'undefined (all zeros)' : fmt(a.worstUnbiasedRatio, 3);
  const badEig = a.eigU[0] < -a.tolEigU, badSpectrum = a.minCorrU < -a.tolCorrU || a.worstUnbiasedRatio > 1 + 1e-12;
  $('verdict').textContent = badEig
    ? `⚠ Invalid: the ${a.M}×${a.M} Toeplitz matrix built from 1/(N−k) has a negative eigenvalue (${fmt(a.eigU[0])}), so it cannot be the covariance of any random vector. The 1/N matrix stays positive semidefinite (smallest eigenvalue ${fmt(a.eigB[0])}).`
    : badSpectrum
      ? `⚠ The ${a.M}×${a.M} block happens to be positive semidefinite, but the full 1/(N−k) sequence is not a valid autocorrelation: its correlogram dips to ${fmt(a.minCorrU)}${a.worstUnbiasedRatio > 1 ? ` and |r̃[k]| reaches ${fmt(a.worstUnbiasedRatio, 2)}·r̃[0]` : ''}. Increase M toward N to expose a negative eigenvalue. The 1/N sequence is valid at every size.`
      : `✓ No violation found for 1/(N−k) on this record: the ${a.M}×${a.M} block's computed eigenvalues and the correlogram at ${a.freqs.length} frequencies are nonnegative up to round-off. A finite frequency grid cannot prove nonnegativity between grid points. The 1/N sequence is valid by theorem, for every record; the 1/(N−k) one is not guaranteed. Try “New realization” or the presets.`;
  draw(inp, a, ens);
  renderStep();
}

function renderStep() {
  if (!current) return;
  const steps = derivationSteps(current.inp.x, current.a.M);
  step = Math.max(0, Math.min(step, steps.length - 1));
  $('step-count').textContent = `Step ${step + 1} of ${steps.length}`;
  $('step-title').textContent = steps[step].title;
  $('step-formula').textContent = steps[step].formula;
  $('step-detail').textContent = steps[step].detail;
  $('step-prev').disabled = step === 0;
  $('step-next').disabled = step === steps.length - 1;
}

function setFields(values) { for (const [k, v] of Object.entries(values)) if ($(k)) $(k).value = v; }
function applyPreset(name) {
  setFields({...DEFAULTS, ...PRESETS[name]});
  document.querySelectorAll('.lab-actions [data-preset]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.preset === name)));
  update();
}

// Practice
let prSeed = 1, problem = null, hints = 0;
function newProblem() {
  problem = practiceProblem(prSeed);
  $('pr-id').textContent = `#${prSeed}`;
  $('pr-data').textContent = problemText(problem);
  for (const {id} of PRACTICE_FIELDS) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('pr-feedback').textContent = ''; $('pr-hints').replaceChildren(); $('pr-solution').hidden = true; hints = 0;
}

function init() {
  for (const f of FIELDS) $(f).addEventListener(f === 'model' ? 'change' : 'input', () => { document.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', 'false')); update(); });
  $('reset').addEventListener('click', () => { setFields(DEFAULTS); step = 0; document.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', 'false')); update(); });
  $('resample').addEventListener('click', () => { const s = Number($('seed').value); $('seed').value = Number.isInteger(s) && s >= 0 && s < 4294967295 ? s + 1 : DEFAULTS.seed; update(); });
  document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => { applyPreset(b.dataset.preset); if (b.classList.contains('acf-load')) { $('experiment').scrollIntoView({block: 'start'}); $('model').focus({preventScroll: true}); } }));
  $('step-prev').addEventListener('click', () => { step--; renderStep(); });
  $('step-next').addEventListener('click', () => { step++; renderStep(); });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(update));
  newProblem();
  $('pr-new').addEventListener('click', () => { prSeed = (prSeed + 1) % 4294967296; newProblem(); });
  $('pr-form').addEventListener('submit', e => {
    e.preventDefault();
    const ok = grade(problem.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
    PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', ok[i] ? 'false' : 'true'));
    const wrong = ['r̂[0]', 'r̂[1]', 'r̃[1]', 'r̂[2]'].filter((_, i) => !ok[i]);
    $('pr-feedback').textContent = wrong.length ? `${4 - wrong.length} of 4 correct. Recheck: ${wrong.join(', ')}.` : 'All four correct.';
  });
  $('pr-hint').addEventListener('click', () => {
    const N = problem.x.length, list = [
      `Lag k uses the N − k = ${N}, ${N - 1}, ${N - 2} products x[n+k]·x[n] for k = 0, 1, 2.`,
      `Lag 1 products: ${practiceSums(problem.x)[1].terms.join(' + ')}.`,
      `Divide each sum by N = ${N} for r̂, or by N − k for r̃.`];
    if (hints < list.length) { const li = document.createElement('li'); li.textContent = list[hints++]; $('pr-hints').append(li); }
  });
  $('pr-show').addEventListener('click', () => {
    $('pr-solution').replaceChildren(...solutionText(problem).map(t => { const p = document.createElement('p'); p.textContent = t; return p; }));
    $('pr-solution').hidden = false;
  });
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', update);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(update, 150); });
  update();
}
init();
