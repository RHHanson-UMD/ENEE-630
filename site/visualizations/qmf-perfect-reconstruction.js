// Controller for the two-channel filter bank lesson. All mathematics lives in qmf-engine.js.
import {
  parseTaps, maxAbs, maxAbsDiff, mag, response, distortionAlias, qmfPartner, wAndT, makeBank, requirements, bankDirect, bankPolyphase,
  polyphasePR, det, detRoots, randomE, tAtHalfPi, rippleDb, PRESETS, CUSTOM_H1, FACTOR_PRESETS, FACTOR_LIMIT, SUBBAND, allpass,
  practiceProblem, randomInput,
} from './qmf-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { preset: 'wl8', h1mode: 'qmf', h1taps: CUSTOM_H1.join(', '), synth: 'cancel', view: 'mag', fcoef: '0.35, -0.6', rseed: 4, apa: 0.5 };
export const FACTOR_KEYS = Object.keys(FACTOR_PRESETS);

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sci = v => (!Number.isFinite(v) ? '—' : v === 0 ? '0' : minus(v.toExponential(1)));
const num = v => (Number.isInteger(v) ? minus(String(v)) : minus(String(+v.toFixed(4))));
const db = v => (v === Infinity ? '∞ (|T| reaches 0)' : `${fmt(v, 3)} dB`);
/** A polynomial in z⁻¹ as text, e.g. "0.35 − 0.6z⁻¹". */
export function polyText(p, d = 3) {
  const sup = n => String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  const terms = p.map((v, k) => [+v.toFixed(d), k]).filter(([v]) => v !== 0);
  if (!terms.length) return '0';
  return terms.map(([v, k], i) => {
    const a = Math.abs(v), coef = k && a === 1 ? '' : String(a), z = k === 0 ? '' : k === 1 ? 'z⁻¹' : `z⁻${sup(k)}`;
    return `${i === 0 ? (v < 0 ? '−' : '') : v < 0 ? ' − ' : ' + '}${coef}${z}`;
  }).join('');
}
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
const fs = () => (narrow() ? 1.4 : 1);
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const C = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', text: css('--ink') || '#eef', mint: css('--mint') || '#8be6d9', warm: css('--warm') || '#f2c18c', band: css('--line') || '#333' });

/** Line plot over ω. series: [{ ys, dash, color }]; xs shared. Gaps where y is null. */
function lines(svg, xs, series, { W, H, yMin = 0, yMax, xTicks = [['0', 0], ['π/2', Math.PI / 2], ['π', Math.PI]], shade = [], vline = null, ylabel = '' }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const c = C(), l = 54, r = 14, top = 14, bottom = 34, x0 = xs[0], x1 = xs[xs.length - 1];
  const vals = series.flatMap(s => s.ys).filter(v => v != null && Number.isFinite(v));
  const hi = yMax ?? Math.max(1e-9, ...vals) * 1.08, lo = Math.min(yMin, ...vals);
  const px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => top + (1 - (y - lo) / (hi - lo || 1)) * (H - top - bottom);
  const g = el('g', { 'aria-hidden': 'true' });
  for (const [a, b] of shade) g.append(el('rect', { x: px(a), y: top, width: px(b) - px(a), height: H - top - bottom, fill: c.band, opacity: 0.35 }));
  g.append(el('line', { x1: l, x2: W - r, y1: py(lo), y2: py(lo), stroke: c.line, 'stroke-width': 1.2 }));
  g.append(el('line', { x1: l, x2: l, y1: top, y2: H - bottom, stroke: c.line, 'stroke-width': 1.2 }));
  for (const yv of [lo, (lo + hi) / 2, hi]) g.append(el('text', { x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, fmt(yv, 2)));
  for (const [lab, xv] of xTicks) g.append(el('text', { x: px(xv), y: H - bottom + 16 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, lab));
  if (ylabel) g.append(el('text', { x: l + 6, y: top + 12 * fs(), 'font-size': 11 * fs(), fill: c.ink }, ylabel));
  if (vline != null) g.append(el('line', { x1: px(vline), x2: px(vline), y1: top, y2: H - bottom, stroke: c.ink, 'stroke-dasharray': '4 4' }));
  for (const s of series) {
    let d = '', pen = false;
    s.ys.forEach((y, i) => { if (y == null || !Number.isFinite(y)) { pen = false; return; } const yy = Math.min(Math.max(y, lo), hi); d += `${pen ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(yy).toFixed(1)}`; pen = true; });
    g.append(el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2.2, 'stroke-dasharray': s.dash ? '7 5' : 'none' }));
  }
  svg.append(g);
}
/** Stem plot of coefficient arrays. series: [{ ys, color, hollow }]. */
function stems(svg, series, { W, H, xlabel = 'k' }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const c = C(), l = 50, r = 12, top = 14, bottom = 34, n = Math.max(1, ...series.map(s => s.ys.length));
  const yMax = Math.max(1e-9, ...series.flatMap(s => s.ys.map(Math.abs)));
  const px = k => l + (k + 0.5) / n * (W - l - r), py = y => top + (1 - y / yMax) / 2 * (H - top - bottom);
  const g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: py(0), y2: py(0), stroke: c.line, 'stroke-width': 1.2 }));
  for (const yv of [-yMax, yMax]) g.append(el('text', { x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, fmt(yv, 2)));
  const step = Math.max(1, Math.ceil(n / (narrow() ? 8 : 16)));
  for (let k = 0; k < n; k += step) g.append(el('text', { x: px(k), y: H - bottom + 15 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, String(k)));
  g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  for (const s of series) s.ys.forEach((y, k) => {
    if (!s.hollow) g.append(el('line', { x1: px(k), x2: px(k), y1: py(0), y2: py(y), stroke: s.color, 'stroke-width': 2 }));
    g.append(el('circle', { cx: px(k), cy: py(y), r: (s.hollow ? 6 : 4) * Math.min(fs(), 1.2), fill: s.hollow ? 'none' : s.color, stroke: s.color, 'stroke-width': 1.8 }));
  });
  svg.append(g);
}
const width = () => (narrow() ? 520 : 1040);

// ---------------------------------------------------------------- sections 1–3: the bank

let current = null;
export function readBank() {
  const preset = $('preset').value;
  const H0 = preset === 'custom' ? parseTaps($('h0taps').value) : PRESETS[preset].H0;
  const H1 = $('h1mode').value === 'qmf' ? qmfPartner(H0) : parseTaps($('h1taps').value);
  return makeBank(H0, H1, $('synth').value);
}
function setCheck(id, ok) { $(id).checked = ok; $(id).closest('li').dataset.ok = String(ok); }
function updateBank() {
  try { current = readBank(); $('berror').textContent = ''; for (const id of ['h0taps', 'h1taps']) $(id).setAttribute('aria-invalid', 'false'); }
  catch (e) { $('berror').textContent = e.message; $($('preset').value === 'custom' ? 'h0taps' : 'h1taps').setAttribute('aria-invalid', 'true'); return; }
  const bank = current, Rq = requirements(bank), { T, A } = Rq, x = randomInput(80, 3);
  const d = bankDirect(bank, x), p = bankPolyphase(bank, x), n = Math.max(d.length, p.length), pad = a => [...a, ...new Array(n - a.length).fill(0)], pd = maxAbsDiff(pad(d), pad(p));
  $('amax').textContent = maxAbs(A) === 0 ? '0' : sci(maxAbs(A));
  $('tripple').textContent = db(Rq.rippleDb);
  $('pdiff').textContent = pd === 0 ? 'identical' : `largest difference ${sci(pd)}`;
  $('tcoef').textContent = `T(z) = ${polyText(T)}`;
  $('acoef').textContent = `A(z) = ${polyText(A.map(v => (Math.abs(v) < 1e-12 ? 0 : v)))}`;
  $('bstatus').textContent = Rq.pr
    ? `Perfect reconstruction: T(z) = ${num(Rq.prForm.c)}·z^−${Rq.prForm.m} and A(z) = 0, so x̂[n] = ${num(Rq.prForm.c)}·x[n − ${Rq.prForm.m}].`
    : Rq.aliasFree ? `Alias-free, but T(z) is not a pure delay: |T| varies by ${db(Rq.rippleDb)}${Rq.phase ? ', with linear phase' : ' and its phase is not linear'}.`
      : `Aliasing remains: A(z) ≠ 0, so a mirrored copy X(−z) reaches the output.`;
  // plot T (and A)
  const R = response(T, 257), Ra = response(A, 257), W = width();
  if ($('view').value === 'mag') {
    $('ta-title').textContent = '|T(ω)| and |A(ω)|'; $('ta-note').textContent = 'Solid: |T|. Dashed: |A|. The horizontal axis runs from 0 to π.';
    lines($('plot-ta'), R.w, [{ ys: R.mag, color: C().mint }, { ys: Ra.mag, color: C().warm, dash: true }], { W, H: 300 });
  } else {
    $('ta-title').textContent = 'Group delay of T(ω), in samples'; $('ta-note').textContent = 'Gaps mark frequencies where |T| is too small for a phase to be defined.';
    lines($('plot-ta'), R.w, [{ ys: R.gd, color: C().mint }], { W, H: 300, ylabel: 'samples' });
  }
  // section 2
  const cancel = $('synth').value === 'cancel', WT = wAndT(bank.H0, bank.H1);
  $('alias-note').textContent = cancel
    ? `Current bank: W(z) has ${WT.W.length} coefficients; T keeps the ${WT.T.filter((v, k) => k % 2 === 1 && v !== 0).length} nonzero odd-power ones.`
    : 'Current bank uses the naive synthesis, so the relation below does not hold for it. The plots show W and T = ½[W(z) − W(−z)] for its analysis pair, which is what the alias-cancelling synthesis would give.';
  stems($('plot-w'), [{ ys: WT.W, color: C().warm, hollow: true }, { ys: WT.T, color: C().mint }], { W: narrow() ? 360 : 520, H: 300, xlabel: 'power of z⁻¹' });
  const full = response(WT.T, 257, 2 * Math.PI);
  lines($('plot-period'), full.w, [{ ys: full.mag, color: C().mint }], { W: narrow() ? 360 : 520, H: 300, xTicks: [['0', 0], ['π', Math.PI], ['2π', 2 * Math.PI]], vline: Math.PI });
  // section 3
  setCheck('ck-alias', Rq.aliasFree); setCheck('ck-amp', Rq.amplitude); setCheck('ck-phase', Rq.phase); setCheck('ck-sub', Rq.subband); setCheck('ck-eff', Rq.efficient);
  const passed = [Rq.aliasFree, Rq.amplitude, Rq.phase, Rq.subband, Rq.efficient].filter(Boolean).length;
  $('qstatus').textContent = `${passed} of 5 requirements met. Stopband attenuation: H₀ ${fmt(Rq.lpAttenDb, 1)} dB, H₁ ${fmt(Rq.hpAttenDb, 1)} dB (the test needs ${SUBBAND.attenDb} dB).${Rq.pr ? ' The bank is perfectly reconstructing.' : ''}`;
  const h0 = response(bank.H0, 257), h1 = response(bank.H1, 257);
  lines($('plot-h'), h0.w, [{ ys: h0.mag, color: C().mint }, { ys: h1.mag, color: C().warm, dash: true }], { W, H: 280, shade: [[SUBBAND.stop * Math.PI, Math.PI], [0, (1 - SUBBAND.stop) * Math.PI]] });
}

// ---------------------------------------------------------------- section 4: linear phase

function updateLinear() {
  const rows = ['haar', 'short', 'wl8', 'wl9', 'wl12'].map(k => {
    const H0 = PRESETS[k].H0, { T } = distortionAlias(makeBank(H0, qmfPartner(H0))), tr = document.createElement('tr');
    const cells = [PRESETS[k].label, String(H0.length), `${H0.length - 1} (${(H0.length - 1) % 2 ? 'odd' : 'even'})`, fmt(tAtHalfPi(H0), 4), fmt(mag(T, 0), 4), db(rippleDb(T))];
    cells.forEach((t, i) => { const c = document.createElement(i ? 'td' : 'th'); if (!i) c.scope = 'row'; c.textContent = t; tr.append(c); });
    return tr;
  });
  $('lin-rows').replaceChildren(...rows);
  const t8 = distortionAlias(makeBank(PRESETS.wl8.H0, qmfPartner(PRESETS.wl8.H0))).T, t9 = distortionAlias(makeBank(PRESETS.wl9.H0, qmfPartner(PRESETS.wl9.H0))).T;
  const a = response(t8, 257), b = response(t9, 257);
  lines($('plot-lin'), a.w, [{ ys: a.mag, color: C().mint }, { ys: b.mag, color: C().warm, dash: true }], { W: width(), H: 280 });
}

// ---------------------------------------------------------------- section 5: polyphase PR

let factors = FACTOR_PRESETS.lifted.factors.map(f => ({ ...f }));
const factorText = f => (f.type === 'delay' ? 'delay diag(1, z⁻¹)' : f.type === 'butterfly' ? 'butterfly [[1, 1], [1, −1]]' : `${f.type} shear, a(z) = ${polyText(f.c)}`);
function renderFactors() {
  $('flist').replaceChildren(...factors.map((f, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    li.append(document.createTextNode(factorText(f) + ' '));
    b.type = 'button'; b.textContent = 'Remove'; b.setAttribute('aria-label', `Remove factor ${i + 1}`); b.addEventListener('click', () => { factors.splice(i, 1); updatePR(); });
    li.append(b); return li;
  }));
}
function updatePR() {
  renderFactors();
  const ids = ['fdet', 'fp', 'fcheck', 'e-r0', 'e-r1', 'r-r0', 'r-r1', 'h-0', 'h-1'];
  if (!factors.length) { ids.forEach(id => { $(id).textContent = '—'; }); $('ferror').textContent = 'Add at least one factor.'; $('fstatus').textContent = ''; clear($('plot-pr')); return; }
  $('ferror').textContent = '';
  const res = polyphasePR(factors), row = M => M.map(r => `[${r.map(e => polyText(e)).join(',  ')}]`);
  $('fdet').textContent = polyText(res.det);
  [$('e-r0').textContent, $('e-r1').textContent] = row(res.E);
  if (!res.fir) return; // cannot happen with elementary factors; kept as a guard
  [$('r-r0').textContent, $('r-r1').textContent] = row(res.R);
  $('fp').textContent = `${num(res.c)}·z^−${res.m}·I`;
  $('h-0').textContent = `H₀(z) = ${polyText(res.bank.H0)}`; $('h-1').textContent = `H₁(z) = ${polyText(res.bank.H1)}`;
  const x = randomInput(48, 21), y = bankDirect(res.bank, x), n0 = res.delay, shown = 36;
  const want = Array.from({ length: shown }, (_, n) => (n >= n0 ? res.c * x[n - n0] : 0)), got = y.slice(0, shown);
  let err = 0; for (let n = 0; n < x.length + n0; n++) err = Math.max(err, Math.abs((y[n] ?? 0) - (n >= n0 ? res.c * x[n - n0] : 0)));
  $('fcheck').textContent = err === 0 ? '0' : sci(err);
  $('fstatus').textContent = `det E = ${num(res.c)}·z^−${res.m}, so R = adj E is FIR and R(z)E(z) = ${num(res.c)}·z^−${res.m}·I. The bank output is x̂[n] = ${num(res.c)}·x[n − ${n0}], with n₀ = 2m + 1 = ${n0}, checked on a seeded input of ${x.length} samples.`;
  stems($('plot-pr'), [{ ys: want, color: C().mint }, { ys: got, color: C().warm, hollow: true }], { W: width(), H: 280, xlabel: 'n' });
}
function addFactor() {
  const type = $('ftype').value;
  try {
    const c = type === 'lower' || type === 'upper' ? parseTaps($('fcoef').value) : undefined;
    if (c && c.length > 4) throw new RangeError('Use at most 4 coefficients for a(z).');
    if (factors.length >= FACTOR_LIMIT) throw new RangeError(`At most ${FACTOR_LIMIT} factors.`);
    factors.push(c ? { type, c } : { type }); $('fcoef').setAttribute('aria-invalid', 'false'); updatePR();
  } catch (e) { $('fcoef').setAttribute('aria-invalid', 'true'); $('ferror').textContent = e.message; }
}
function updateRandom() {
  const seed = Number($('rseed').value);
  if (!Number.isInteger(seed) || seed < 1 || seed > 4294967295) { $('rstatus').textContent = 'The seed must be a whole number from 1 to 4294967295.'; return; }
  const E = randomE(seed), d = det(E), roots = detRoots(d), mags = roots.map(([re, im]) => Math.hypot(re, im));
  $('rstatus').textContent = `E(z) = [${E.map(r => `[${r.map(e => polyText(e)).join(', ')}]`).join(', ')}]. det E(z) = ${polyText(d)}, which is not of the form c·z^−m. `
    + `E⁻¹ = adj E / det E has ${roots.length} pole${roots.length === 1 ? '' : 's'} at ${roots.map(([re, im]) => `${fmt(re, 3)}${im >= 0 ? ' + ' : ' − '}${fmt(Math.abs(im), 3)}j`).join(', ')} (|z| = ${mags.map(m => fmt(m, 3)).join(', ')}), so a perfect-reconstruction R would be IIR${mags.some(m => m >= 1) ? ', and here even unstable' : ''}.`;
}

// ---------------------------------------------------------------- all-pass

function updateAllpass() {
  const a = Number($('apa').value); $('apa-value').textContent = fmt(a, 2);
  const w = Array.from({ length: 257 }, (_, i) => (Math.PI * i) / 256), v = w.map(x => allpass(a, x));
  lines($('plot-ap'), w, [{ ys: v.map(o => o.gd), color: C().mint }, { ys: v.map(o => o.mag), color: C().warm, dash: true }], { W: width(), H: 260, ylabel: 'samples' });
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-h').textContent = `[${practice.H0.map(num).join(', ')}]`;
  $('practice-k').textContent = String(practice.k); $('practice-t').textContent = String(practice.ti);
  for (const id of ['ans-h1', 'ans-t', 'ans-half']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}
export function solutionText(p) {
  const sq = []; for (let n = 0; n < 2 * p.H0.length - 1; n++) { let s = 0; for (let i = 0; i <= n; i++) s += (p.H0[i] ?? 0) * (p.H0[n - i] ?? 0); sq.push(s); }
  return [`H₁(z) = H₀(−z) flips the sign of every odd-indexed tap, so h₁[${p.k}] = ${p.k % 2 ? '−' : ''}h₀[${p.k}] = ${num(p.answers.h1)}.`,
    `With F₀ = H₀ and F₁ = −H₁, T(z) = ½[H₀²(z) − H₀²(−z)] keeps the odd powers of H₀²(z) = ${polyText(sq)}. The coefficient of z^−${p.ti} is ${num(p.answers.t)}.`,
    `|T(e^{jπ/2})| = |Σ t[k] (−j)^k| over the odd k, which here is ${fmt(p.answers.half, 4)}.`];
}

// ---------------------------------------------------------------- wiring

function fillTaps() { if ($('preset').value !== 'custom') $('h0taps').value = PRESETS[$('preset').value].H0.map(v => +v.toFixed(6)).join(', '); }
function redrawAll() { updateBank(); updateLinear(); updatePR(); updateAllpass(); }
function init() {
  fillTaps();
  $('preset').addEventListener('change', () => { fillTaps(); updateBank(); });
  $('h0taps').addEventListener('input', () => { $('preset').value = 'custom'; updateBank(); });
  for (const id of ['h1mode', 'synth', 'view']) $(id).addEventListener('change', updateBank);
  $('h1taps').addEventListener('input', () => { if ($('h1mode').value === 'custom') updateBank(); });
  $('fadd').addEventListener('click', addFactor);
  $('fclear').addEventListener('click', () => { factors = []; updatePR(); });
  document.querySelectorAll('[data-factors]').forEach(b => b.addEventListener('click', () => { factors = FACTOR_PRESETS[b.dataset.factors].factors.map(f => ({ ...f })); updatePR(); }));
  $('rrun').addEventListener('click', updateRandom);
  $('apa').addEventListener('input', updateAllpass);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const A = practice.answers, checks = [['ans-h1', A.h1, 1e-9], ['ans-t', A.t, 1e-9], ['ans-half', A.half, 0.005]];
    let right = 0;
    for (const [id, want, tol] of checks) { const raw = $(id).value.trim(), v = Number(raw.replace('−', '-')); const ok = raw !== '' && Math.abs(v - want) <= tol; $(id).setAttribute('aria-invalid', String(!ok)); if (ok) right++; }
    $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  redrawAll(); updateRandom();
}
if (typeof document !== 'undefined') init();
