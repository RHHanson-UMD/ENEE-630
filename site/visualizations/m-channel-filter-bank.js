// Controller for the M-channel filter-bank lesson. All mathematics lives in mchannel-engine.js.
import { PRESETS, makeBank, aliasSummary, runBank, reconstruction, randomInput, analysisPolyphase, synthesisPolyphase, matMulP, prError, prototype, dtftC, dftBankPolyphase, dftCounts, allpass, practiceProblem } from './mchannel-engine.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { btheta: 25, dM: 5, dN: 30, aa: 0.5 };
export const SELECTS = { bpreset: 'pu4' };
export const RUN_LENGTH = 240, RUN_SEED = 630;

const minus = s => String(s).replace(/-/g, '−');
export const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sci = v => (v === 0 ? '0' : Math.abs(v) < 1e-3 ? minus(v.toExponential(1)) : fmt(v, 4));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const K = () => ({ ink: css('--muted') || '#aab', line: css('--line') || '#333', a: css('--mint') || '#8be6d9', b: css('--warm') || '#f2c18c', fg: css('--mcf0') || '#eef3fb' });
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
const fs = () => (narrow() ? 1.4 : 1);
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const pathOf = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
function frame(svg, W, H, { x0, x1, y0, y1, xlabel = '', ylabel = '', xticks, yticks, xfmt, yfmt, l = 50 }) {
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const r = 12, t = 12, b = 34, c = K(), px = x => l + (x - x0) / (x1 - x0) * (W - l - r), py = y => t + (y1 - y) / (y1 - y0) * (H - t - b), g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: H - b, y2: H - b, stroke: c.line, 'stroke-width': 1.2 })); g.append(el('line', { x1: l, x2: l, y1: t, y2: H - b, stroke: c.line, 'stroke-width': 1.2 }));
  const lab = v => fmt(v, Number.isInteger(v) ? 0 : 1);
  for (const v of xticks ?? [x0, x1]) g.append(el('text', { x: px(v), y: H - b + 16 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: c.ink }, (xfmt ?? lab)(v)));
  for (const v of yticks ?? [y0, y1]) g.append(el('text', { x: l - 6, y: py(v) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: c.ink }, (yfmt ?? lab)(v)));
  if (xlabel) g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: c.ink }, xlabel));
  if (ylabel) g.append(el('text', { x: l + 6, y: t + 12 * fs(), 'font-size': 12 * fs(), fill: c.ink }, ylabel));
  svg.append(g); return { g, px, py, c };
}
const piTicks = top => (top > 4 ? [0, Math.PI, 2 * Math.PI] : [0, Math.PI / 2, Math.PI]);
const piFmt = v => (v === 0 ? '0' : Math.abs(v - Math.PI) < 1e-9 ? 'π' : Math.abs(v - 2 * Math.PI) < 1e-9 ? '2π' : 'π/2');
const hue = (k, M) => `hsl(${Math.round((360 * k) / M + 170)} 65% 62%)`;

// ---------------------------------------------------------------- 1–2. the bank and the polyphase route

const cache = new Map();
export function bankState(key, deg) {
  const id = `${key}|${PRESETS[key].kind === 'pu' ? deg : ''}`;
  if (!cache.has(id)) {
    const bank = makeBank(key, deg), A = aliasSummary(bank, 384), x = randomInput(RUN_LENGTH, RUN_SEED), run = runBank(bank, x), R = reconstruction(x, run.y);
    let poly = null;
    if (!bank.complex) { const re = f => f.map(([v]) => v); poly = matMulP(synthesisPolyphase(bank.F.map(re), bank.M), analysisPolyphase(bank.H.map(re), bank.M)); }
    cache.set(id, { bank, A, R, poly, pr: poly ? prError(poly) : null });
  }
  return cache.get(id);
}
function updateBank() {
  const key = $('bpreset').value, deg = +$('btheta').value, pu = PRESETS[key].kind === 'pu'; $('btheta-value').textContent = String(deg); $('btheta').disabled = !pu;
  const S = bankState(key, deg), { bank, A, R } = S, M = bank.M;
  $('b-size').textContent = `M = ${M}, ${bank.H[0].length} taps`; $('b-alias').textContent = sci(A.energy); $('b-T').textContent = `${fmt(A.tMin, 4)} to ${fmt(A.tMax, 4)}`;
  $('b-run').textContent = `c = ${fmt(R.c, 4)}, d = ${R.d}, max error ${sci(R.err)}`;
  $('b-verdict').textContent = A.energy < 1e-10 && A.tMax - A.tMin < 1e-9 ? `Perfect reconstruction: no aliasing, and T(z) is a scaled delay, so y[n] = ${fmt(R.c, 2)}·x[n − ${R.d}].`
    : A.energy < 1e-10 ? 'Alias-free, but T(z) is not a pure delay.' : 'Not alias-free: the copies X(zW^l), l ≥ 1, reach the output.';
  const ws = A.A[0].map((_, i) => (2 * Math.PI * i) / A.A[0].length), mags = bank.H.map(h => ws.map(w => Math.hypot(...dtftC(h, w)))), top = Math.max(1.05, ...mags.flat()) * 1.05;
  const F = frame($('plot-H'), 520, 320, { x0: 0, x1: 2 * Math.PI, y0: 0, y1: top, xlabel: 'ω', xticks: piTicks(7), xfmt: piFmt, yticks: [0, +top.toFixed(1)] });
  mags.forEach((m, k) => F.g.append(el('path', { d: pathOf(m.map((v, i) => [F.px(ws[i]), F.py(v)])), fill: 'none', stroke: hue(k, M), 'stroke-width': 1.8 })));
  const lg = v => Math.log10(Math.max(v, 1e-12)), G = frame($('plot-A'), 520, 320, { x0: 0, x1: 2 * Math.PI, y0: -12, y1: 1, xlabel: 'ω', xticks: piTicks(7), xfmt: piFmt, yticks: [-12, -6, 0], yfmt: v => `10^${minus(v)}` });
  A.A.forEach((row, l) => G.g.append(el('path', { d: pathOf(row.map(([a, b], i) => [G.px(ws[i]), G.py(lg(Math.hypot(a, b)))])), fill: 'none', stroke: l ? G.c.b : G.c.a, 'stroke-width': l ? 1.3 : 2.4, opacity: l ? 0.75 : 1 })));
  updatePoly(S);
}
function updatePoly(S) {
  const svg = $('plot-RE');
  if (!S.poly) { $('p-m0').textContent = '—'; $('p-err').textContent = 'complex bank: not shown'; $('p-delay').textContent = '—'; const F = frame(svg, 880, 420, { x0: 0, x1: 1, y0: 0, y1: 1, xticks: [], yticks: [] }); F.g.append(el('text', { x: 440, y: 210, 'text-anchor': 'middle', 'font-size': 13 * fs(), fill: F.c.ink }, 'The DFT bank has complex filters and is not PR; choose a paraunitary bank.')); return; }
  const P = S.poly, M = P.length, { c, m, err } = S.pr;
  $('p-m0').textContent = `m₀ = ${m}, c = ${fmt(c, 4)}`; $('p-err').textContent = sci(err); $('p-delay').textContent = `${M * m + M - 1} samples`;
  clear(svg); svg.setAttribute('viewBox', '0 0 880 420'); const g = el('g', { 'aria-hidden': 'true' }), col = K(), pad = 8, cw = (880 - 2 * pad) / M, ch = (420 - 2 * pad) / M, top = Math.max(...P.flat(2).map(Math.abs), 1e-9);
  P.forEach((row, i) => row.forEach((p, j) => {
    const x = pad + j * cw, y = pad + i * ch, base = y + ch / 2, bw = (cw - 12) / Math.max(1, p.length);
    g.append(el('rect', { x: x + 2, y: y + 2, width: cw - 4, height: ch - 4, fill: 'none', stroke: col.line }));
    g.append(el('line', { x1: x + 6, x2: x + cw - 6, y1: base, y2: base, stroke: col.line }));
    p.forEach((v, n) => { const h = (v / top) * (ch / 2 - 8); g.append(el('rect', { x: x + 6 + n * bw + bw * 0.15, y: Math.min(base, base - h), width: bw * 0.7, height: Math.max(0.5, Math.abs(h)), fill: i === j ? col.a : col.b })); });
  }));
  svg.append(g);
}

// ---------------------------------------------------------------- 3. DFT bank

export function dftState(M, N) {
  const p = prototype(M, N), x = randomInput(160, M * 100 + N), H = Array.from({ length: M }, (_, k) => p.map((v, n) => [v * Math.cos((2 * Math.PI * k * n) / M), v * Math.sin((2 * Math.PI * k * n) / M)]));
  const direct = runBank({ M, H, F: H }, x).subbands, poly = dftBankPolyphase(p, M, x, direct[0].length); let diff = 0;
  direct.forEach((row, k) => row.forEach(([a, b], m) => { diff = Math.max(diff, Math.abs(a - poly[k][m][0]), Math.abs(b - poly[k][m][1])); }));
  return { p, H, diff, counts: dftCounts(M, N) };
}
function updateDft() {
  const M = +$('dM').value, N = +$('dN').value; $('dM-value').textContent = String(M); $('dN-value').textContent = String(N);
  const S = dftState(M, N); $('d-diff').textContent = sci(S.diff); $('d-full').textContent = String(S.counts.fullRate); $('d-kept').textContent = String(S.counts.kept); $('d-poly').textContent = String(S.counts.polyphase);
  const ws = Array.from({ length: 721 }, (_, i) => (2 * Math.PI * i) / 720), db = v => 20 * Math.log10(Math.max(v, 1e-5));
  const F = frame($('plot-dft'), 880, 320, { x0: 0, x1: 2 * Math.PI, y0: -80, y1: 5, xlabel: 'ω', ylabel: 'dB', xticks: piTicks(7), xfmt: piFmt, yticks: [-80, -40, 0] });
  for (let k = 0; k < M; k++) { const c = (2 * Math.PI * k) / M; F.g.append(el('line', { x1: F.px(c), x2: F.px(c), y1: F.py(5), y2: F.py(-80), stroke: F.c.line, 'stroke-dasharray': '4 5' })); }
  S.H.forEach((h, k) => F.g.append(el('path', { d: pathOf(ws.map(w => [F.px(w), F.py(Math.max(-80, db(Math.hypot(...dtftC(h, w)))))])), fill: 'none', stroke: k ? hue(k, M) : F.c.a, 'stroke-width': k ? 1.5 : 2.6 })));
}

// ---------------------------------------------------------------- 4. all-pass

function updateAllpass() {
  const a = +$('aa').value; $('aa-value').textContent = fmt(a, 2);
  const ws = Array.from({ length: 401 }, (_, i) => (Math.PI * i) / 400), A = ws.map(w => allpass(a, w));
  $('a-mag').textContent = sci(Math.max(...A.map(v => Math.abs(v.mag - 1)))); $('a-delay').textContent = `${fmt(A[0].delay, 3)} and ${fmt(A.at(-1).delay, 3)}`;
  let off = 0; const unwrapped = A.map((v, i) => { if (i && v.phase - A[i - 1].phase > Math.PI) off -= 2 * Math.PI; return v.phase + off; });
  const F = frame($('plot-ph'), 520, 300, { x0: 0, x1: Math.PI, y0: -Math.PI, y1: 0.2, xlabel: 'ω', xticks: piTicks(3), xfmt: piFmt, yticks: [-Math.PI, 0], yfmt: v => (v ? '−π' : '0') });
  F.g.append(el('path', { d: pathOf(unwrapped.map((v, i) => [F.px(ws[i]), F.py(Math.max(-Math.PI, v))])), fill: 'none', stroke: F.c.a, 'stroke-width': 2.4 }));
  const top = Math.max(2, ...A.map(v => v.delay)) * 1.1, G = frame($('plot-gd'), 520, 300, { x0: 0, x1: Math.PI, y0: 0, y1: top, xlabel: 'ω', xticks: piTicks(3), xfmt: piFmt, yticks: [0, 1, +top.toFixed(0)].filter((v, i, s) => s.indexOf(v) === i) });
  G.g.append(el('line', { x1: G.px(0), x2: G.px(Math.PI), y1: G.py(1), y2: G.py(1), stroke: G.c.b, 'stroke-dasharray': '6 5' }));
  G.g.append(el('path', { d: pathOf(A.map((v, i) => [G.px(ws[i]), G.py(v.delay)])), fill: 'none', stroke: G.c.a, 'stroke-width': 2.4 }));
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
export const problemText = P => `A uniform DFT bank has M = ${P.M} channels and a ${P.N}-tap real prototype. Counting real multiplies per block of M input samples (a complex tap on a real sample costs 2), give the cost of direct filtering that computes only the kept outputs, the cost of polyphase filtering plus a direct M-point DFT, and the centre frequency of channel k = ${P.k} in units of π.`;
export function solutionText(P) {
  return [`Direct: each of the M complex filters needs N taps × 2 real multiplies for each kept output, one per block: 2MN = 2·${P.M}·${P.N} = ${P.answers.kept}.`,
    `Polyphase: the M components of the real prototype have N taps in total, on real samples: N = ${P.N}. The DFT of M real values to M complex outputs costs 2M² = ${2 * P.M * P.M}. Total ${P.answers.polyphase}.`,
    `H_k(z) = P(zW^k) is centred at 2πk/M = ${fmt(P.answers.centre, 4)}π.`];
}
export function grade(answers, raw) {
  const s = raw.map(v => String(v).trim().replace(/−/g, '-'));
  return [/^\d+$/.test(s[0]) && +s[0] === answers.kept, /^\d+$/.test(s[1]) && +s[1] === answers.polyphase, s[2] !== '' && Number.isFinite(+s[2]) && Math.abs(+s[2] - answers.centre) <= 1e-3];
}
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-text').textContent = problemText(practice);
  for (const id of ['ans-kept', 'ans-poly', 'ans-centre']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

function redrawAll() { updateBank(); updateDft(); updateAllpass(); }
function init() {
  $('bpreset').addEventListener('change', updateBank); $('btheta').addEventListener('input', updateBank);
  for (const id of ['dM', 'dN']) $(id).addEventListener('input', updateDft);
  $('aa').addEventListener('input', updateAllpass);
  showPractice();
  $('practice-new').addEventListener('click', () => { practiceN++; showPractice(); });
  $('practice-form').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['ans-kept', 'ans-poly', 'ans-centre'], ok = grade(practice.answers, ids.map(id => $(id).value));
    ids.forEach((id, i) => $(id).setAttribute('aria-invalid', String(!ok[i])));
    const right = ok.filter(Boolean).length; $('practice-feedback').textContent = right === 3 ? 'All three correct.' : `${right} of 3 correct.`;
  });
  $('practice-show').addEventListener('click', () => { const sol = $('practice-solution'); sol.replaceChildren(...solutionText(practice).map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); sol.hidden = false; });
  $('theme-toggle').addEventListener('click', () => requestAnimationFrame(redrawAll));
  if (typeof matchMedia === 'function') matchMedia(NARROW).addEventListener('change', redrawAll);
  redrawAll();
}
if (typeof document !== 'undefined') init();
