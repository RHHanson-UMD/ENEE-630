import {
  LIMITS, TAPER_LABELS, rawTaper, taper, truePsd, expectedTapered, exactVariance, kernelGrid, windowMetrics, frequencyGrid,
  biasSummary, classifyBias, ensemble, derivationSteps, practiceProblem,
  PRACTICE_FIELDS, problemText, solutionText, grade,
} from './taper-engine.js';

const $ = id => document.getElementById(id);
const DEFAULTS = {process: 'ar4', taper: 'rectangular', N: 128, probe: 0.4, trials: 100, seed: 630};
const PRESETS = {
  leak: {process: 'ar4', taper: 'rectangular', N: 128, probe: 0.4},
  fix: {process: 'ar4', taper: 'hann', N: 128, probe: 0.4},
  local: {process: 'ar4', taper: 'parzen', N: 64, probe: 0.11},
  noshrink: {process: 'white', taper: 'rectangular', N: 512, probe: 0.25},
};
const FIELDS = ['process', 'taper', 'N', 'probe', 'trials', 'seed'];
const NS = 'http://www.w3.org/2000/svg';
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** On narrow screens each figure is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const screenW = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
let step = 0, current = null;
const dB = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} dB`;
const sig = v => (v >= 100 ? v.toFixed(1) : v >= 1 ? v.toFixed(3) : v.toPrecision(3));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }

function num(id, {min, max}) {
  const raw = $(id).value.trim(), v = Number(raw);
  const ok = raw !== '' && Number.isInteger(v) && v >= min && v <= max;
  $(id).setAttribute('aria-invalid', ok ? 'false' : 'true');
  if (!ok) throw new RangeError(`${$(id).closest('label').firstChild.textContent.trim()} must be a whole number from ${min} to ${max}.`);
  return v;
}

function readInputs() {
  return {
    process: $('process').value, taperName: $('taper').value, N: Number($('N').value), probe: Number($('probe').value),
    trials: num('trials', {min: 2, max: LIMITS.maxTrials}), seed: num('seed', {min: 0, max: 4294967295}),
  };
}

function axes(svg, xr, yr, xlabel, ylabel) {
  [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); });
  const nar = narrow(), W = nar ? screenW(svg) : 520, H = nar ? 250 : 280, l = 54, r = 14, t = nar ? 26 : 14, b = 40;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const px = v => l + (v - xr[0]) / (xr[1] - xr[0] || 1) * (W - l - r);
  const py = v => t + (yr[1] - Math.min(Math.max(v, yr[0] - 0.05 * (yr[1] - yr[0])), yr[1] + 0.05 * (yr[1] - yr[0]))) / (yr[1] - yr[0] || 1) * (H - t - b);
  const ink = css('--muted') || '#aab', line = css('--line') || '#333';
  const g = el('g', {'aria-hidden': 'true'});
  for (const yv of niceTicks(yr)) {
    g.append(el('line', {x1: l, x2: W - r, y1: py(yv), y2: py(yv), stroke: line, 'stroke-width': 0.8}));
    g.append(el('text', {x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11, fill: ink}, +yv.toPrecision(4)));
  }
  for (const xv of niceTicks(xr, nar ? 3 : 5)) g.append(el('text', {x: px(xv), y: H - b + (nar ? 17 : 15), 'text-anchor': 'middle', 'font-size': 11, fill: ink}, +xv.toPrecision(4)));
  g.append(el('text', {x: (l + W - r) / 2, y: H - (nar ? 4 : 6), 'text-anchor': 'middle', 'font-size': 12, fill: ink}, xlabel));
  // Narrow screens: the y-axis title sits above the plot, clear of the tick labels.
  g.append(nar ? el('text', {x: l, y: 15, 'font-size': 12, fill: ink}, ylabel)
    : el('text', {x: 13, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: ink, transform: `rotate(-90 13 ${H / 2})`}, ylabel));
  const clipId = `clip-${svg.id}`, defs = el('defs'), cp = el('clipPath', {id: clipId});
  cp.append(el('rect', {x: l, y: t, width: W - l - r, height: H - t - b})); defs.append(cp); g.append(defs);
  svg.append(g);
  const body = el('g', {'aria-hidden': 'true', 'clip-path': `url(#${clipId})`});
  svg.append(body);
  return {px, py, body, t, H, b};
}
function niceTicks([lo, hi], n = 5) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const st = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9 * st; v += st) out.push(Math.abs(v) < 1e-12 * st ? 0 : v);
  return out;
}
const path = (pts, px, py) => pts.map((p, i) => `${i ? 'L' : 'M'}${px(p[0]).toFixed(1)},${py(p[1]).toFixed(1)}`).join('');
const db10 = v => 10 * Math.log10(Math.max(v, 1e-30));

function compute(inp) {
  const h = taper(inp.taperName, inp.N), hRect = taper('rectangular', inp.N), grid = frequencyGrid(513);
  const bias = biasSummary(inp.process, h, grid);
  const rectE = inp.taperName === 'rectangular' ? null : expectedTapered(inp.process, hRect, grid);
  const metrics = windowMetrics(h);
  const ens = ensemble(inp.process, inp.taperName, inp.N, inp.trials, inp.seed, [inp.probe]);
  // Exact curve on the same grid k/(2N) as the ensemble dots: Var/E² can oscillate quickly in f.
  const every = Math.max(1, Math.round(ens.freqs.length / 130));
  const vIdx = ens.freqs.map((_, k) => k).filter(k => k % every === 0 || k === ens.freqs.length - 1);
  const vGrid = vIdx.map(k => ens.freqs[k]);
  const vExact = exactVariance(inp.process, h, vGrid);
  const [probeE] = expectedTapered(inp.process, h, [inp.probe]);
  const [probeV] = exactVariance(inp.process, h, [inp.probe]);
  const ensProbe = ens.extra[0].variance / probeE ** 2;
  const Eens = vIdx.map(k => expectedTapered(inp.process, h, [ens.freqs[k]])[0]);
  return {inp, h, grid, bias, rectE, metrics, ens, Eens, vIdx, vGrid, vExact, probeE, probeP: truePsd(inp.process, inp.probe), probeV, ensProbe};
}

function draw(c) {
  const mint = css('--mint') || '#8be6d9', warm = css('--warm') || '#f2c18c', ink = css('--ink') || '#fff', violet = css('--violet') || '#b6a5fa', muted = css('--muted') || '#aab';
  const {inp, grid, bias} = c;
  // Spectrum
  {
    const truthDb = bias.truth.map(db10), eDb = bias.expected.map(db10), rec = c.ens.first.map(db10);
    const all = [...truthDb, ...eDb, ...(c.rectE ? c.rectE.map(db10) : [])];
    const hi = Math.ceil((Math.max(...all) + 6) / 10) * 10, lo = Math.floor((Math.min(...all) - 12) / 10) * 10;
    const {px, py, body} = axes($('plot-psd'), [0, 0.5], [lo, hi], 'f (cycles/sample)', 'dB');
    body.append(el('path', {d: path(c.ens.freqs.map((f, i) => [f, rec[i]]), px, py), fill: 'none', stroke: muted, 'stroke-width': 0.8, opacity: 0.55}));
    if (c.rectE) body.append(el('path', {d: path(grid.map((f, i) => [f, db10(c.rectE[i])]), px, py), fill: 'none', stroke: warm, 'stroke-width': 1.8, 'stroke-dasharray': '6 4'}));
    body.append(el('path', {d: path(grid.map((f, i) => [f, eDb[i]]), px, py), fill: 'none', stroke: mint, 'stroke-width': 2.6}));
    body.append(el('path', {d: path(grid.map((f, i) => [f, truthDb[i]]), px, py), fill: 'none', stroke: ink, 'stroke-width': 1.6}));
    body.append(el('line', {x1: px(inp.probe), x2: px(inp.probe), y1: py(hi), y2: py(lo), stroke: violet, 'stroke-width': 1.5, 'stroke-dasharray': '3 3'}));
  }
  // Kernel
  {
    const M = Math.max(2048, 8 * inp.N), Kt = kernelGrid(c.h, M), Kr = kernelGrid(taper('rectangular', inp.N), M);
    const line = K => path(K.map((v, k) => [k / (2 * (K.length - 1)), db10(v / K[0])]), px, py);
    const {px, py, body} = axes($('plot-kernel'), [0, 0.5], [-100, 5], 'f (cycles/sample)', 'dB');
    if (inp.taperName !== 'rectangular') body.append(el('path', {d: line(Kr), fill: 'none', stroke: warm, 'stroke-width': 1, 'stroke-dasharray': '5 4', opacity: 0.5}));
    body.append(el('path', {d: line(Kt), fill: 'none', stroke: mint, 'stroke-width': 1.4}));
    body.append(el('line', {x1: px(0), x2: px(0.5), y1: py(c.metrics.sidelobeDb), y2: py(c.metrics.sidelobeDb), stroke: violet, 'stroke-width': 1.2, 'stroke-dasharray': '3 3'}));
  }
  // Variance ratio
  {
    const ensR = c.vIdx.map((k, i) => [c.ens.freqs[k], c.ens.variance[k] / c.Eens[i] ** 2]);
    const top = Math.max(3, Math.min(6, Math.ceil(Math.max(...c.vExact.map(v => v.ratio)) + 0.5)));
    const {px, py, body} = axes($('plot-var'), [0, 0.5], [0, top], 'f (cycles/sample)', 'Var P̂ / (E P̂)²');
    body.append(el('line', {x1: px(0), x2: px(0.5), y1: py(1), y2: py(1), stroke: muted, 'stroke-width': 1, 'stroke-dasharray': '4 4'}));
    ensR.forEach(([f, v]) => body.append(el('circle', {cx: px(f), cy: py(v), r: 2.2, fill: violet, opacity: 0.7})));
    body.append(el('path', {d: path(c.vGrid.map((f, i) => [f, c.vExact[i].ratio]), px, py), fill: 'none', stroke: mint, 'stroke-width': 2.4}));
  }
  // Taper
  {
    const raw = rawTaper(inp.taperName, inp.N);
    const {px, py, body} = axes($('plot-taper'), [0, inp.N - 1], [0, 1.08], 'n', 'h[n] (peak 1)');
    body.append(el('path', {d: path(Array.from(raw, (v, n) => [n, v]), px, py), fill: 'none', stroke: mint, 'stroke-width': 2.2}));
  }
  $('plot-psd-d').textContent = `${inp.process.toUpperCase()} with ${TAPER_LABELS[inp.taperName]} taper, N = ${inp.N}. Worst bias ${dB(bias.worstDb)} at f = ${bias.worstAt.toFixed(3)}.`;
  $('plot-kernel-d').textContent = `Highest side lobe ${c.metrics.sidelobeDb.toFixed(1)} dB.`;
  $('plot-var-d').textContent = `Exact ratio at the probe ${c.probeV.ratio.toFixed(2)}; ensemble ${c.ensProbe.toFixed(2)} from ${inp.trials} records.`;
  $('plot-taper-d').textContent = `${TAPER_LABELS[inp.taperName]} taper, ${inp.N} samples.`;
}

function update() {
  $('probe-value').textContent = Number($('probe').value).toFixed(3);
  let inp;
  try { inp = readInputs(); $('error').textContent = ''; } catch (e) { $('error').textContent = e.message; return; }
  const c = compute(inp);
  current = c;
  $('out-side').textContent = `${c.metrics.sidelobeDb.toFixed(1).replace('-', '−')} dB`;
  $('out-width').textContent = c.metrics.halfPowerBins.toFixed(2);
  $('out-enbw').textContent = c.metrics.enbwBins.toFixed(3);
  $('out-worst').textContent = `${dB(c.bias.worstDb)} at f = ${c.bias.worstAt.toFixed(3)}`;
  $('out-p').textContent = sig(c.probeP);
  const errDb = db10(c.probeE / c.probeP);
  $('out-e').textContent = `${sig(c.probeE)} (${dB(errDb)})`;
  $('out-vr').textContent = c.probeV.ratio.toFixed(3);
  $('out-vs').textContent = c.ensProbe.toFixed(2);
  const msgs = [];
  const kind = classifyBias(c.bias, c.h), where = `${dB(c.bias.worstDb)} near f = ${c.bias.worstAt.toFixed(3)}`;
  if (kind === 'leakage') msgs.push(`Leakage (global bias): the expected estimate is ${where}, far from any spectral peak. Averaging records cannot fix this; a lower-side-lobe taper can.`);
  else if (kind === 'local') msgs.push(`Local bias: the worst error, ${where}, sits beside a spectral peak, where the main lobe smooths the shape. A longer record or a narrower main lobe helps.`);
  else msgs.push('The expected estimate is within 2 dB of the truth everywhere: bias is small for this choice.');
  msgs.push(`Spread is still large: at the probe, Var P̂ ≈ ${c.probeV.ratio.toFixed(2)} × (E P̂)², whatever N.`);
  $('verdict').textContent = msgs.join(' ');
  draw(c);
  renderStep();
}

function renderStep() {
  if (!current) return;
  const {inp} = current, steps = derivationSteps(inp.process, inp.taperName, inp.N, inp.probe);
  step = Math.min(Math.max(step, 0), steps.length - 1);
  const s = steps[step];
  $('step-count').textContent = `Step ${step + 1} of ${steps.length}`;
  $('step-title').textContent = s.title; $('step-formula').textContent = s.formula; $('step-detail').textContent = s.detail;
  $('step-prev').disabled = step === 0; $('step-next').disabled = step === steps.length - 1;
}

function applyValues(values) {
  for (const [k, v] of Object.entries(values)) if ($(k)) $(k).value = v;
  document.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  update();
}

// ---- Practice ----
let problemSeed = 1, hintsShown = 0, problem = null;
function showProblem() {
  const p = practiceProblem(problemSeed);
  $('practice-id').textContent = `#${problemSeed}`;
  $('practice-text').textContent = problemText(p);
  for (const {id} of PRACTICE_FIELDS) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-hints').replaceChildren(); $('practice-solution').hidden = true; hintsShown = 0;
  return p;
}
function hintsFor(p) {
  return [
    'For white noise r[τ] = σ²δ[τ], so only the τ = 0 term of E P̂(f) = (1/N)Σ r[τ]c_h(τ)e^(−j2πfτ) survives.',
    'c_h(0) = Σ h[n]². Multiplying h by c multiplies Σh² by c².',
    'ENBW compares the noise power passed, Σh², with the squared gain at f = 0, (Σh)², in units of 1/N.',
  ];
}

function init() {
  for (const f of FIELDS) $(f).addEventListener(f === 'probe' ? 'input' : 'change', update);
  $('trials').addEventListener('input', update); $('seed').addEventListener('input', update);
  $('reset').addEventListener('click', () => { step = 0; applyValues(DEFAULTS); });
  $('resample').addEventListener('click', () => { const s = Number($('seed').value); $('seed').value = Number.isInteger(s) && s >= 0 ? (s + 1) % 4294967296 : DEFAULTS.seed; update(); });
  document.querySelectorAll('[data-preset]').forEach(b => {
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      applyValues(PRESETS[b.dataset.preset]);
      if (b.classList.contains('tbv-load')) { $('experiment').scrollIntoView({block: 'start'}); $('process').focus({preventScroll: true}); }
      else b.setAttribute('aria-pressed', 'true');
    });
  });
  $('step-prev').addEventListener('click', () => { step--; renderStep(); });
  $('step-next').addEventListener('click', () => { step++; renderStep(); });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(() => current && draw(current)));
  const redraw = () => current && draw(current);
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redraw);
  let resizeTimer = null, lastW = innerWidth;
  addEventListener('resize', () => { if (!narrow() || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redraw, 150); });

  problem = showProblem();
  $('practice-new').addEventListener('click', () => { problemSeed = (problemSeed + 1) % 4294967296; problem = showProblem(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ok = grade(problem.answers, PRACTICE_FIELDS.map(f => $(f.id).value));
    PRACTICE_FIELDS.forEach((f, i) => $(f.id).setAttribute('aria-invalid', ok[i] ? 'false' : 'true'));
    const right = ok.filter(Boolean).length, wrong = ['Σh²', 'E P̂', 'c', 'ENBW'].filter((_, i) => !ok[i]);
    $('practice-feedback').textContent = right === 4 ? 'All four correct.' : `${right} of 4 correct. Check: ${wrong.join(', ')}${hintsShown < 3 ? '. Try a hint' : ''}.`;
  });
  $('practice-hint').addEventListener('click', () => {
    const hints = hintsFor(problem);
    if (hintsShown < hints.length) { const li = document.createElement('li'); li.textContent = hints[hintsShown++]; $('practice-hints').append(li); }
    if (hintsShown >= hints.length) $('practice-feedback').textContent = 'All hints shown.';
  });
  $('practice-show').addEventListener('click', () => {
    const sol = $('practice-solution');
    sol.replaceChildren(...solutionText(problem).map(t => { const p = document.createElement('p'); p.textContent = t; return p; }));
    sol.hidden = false;
  });
  update();
}
init();
