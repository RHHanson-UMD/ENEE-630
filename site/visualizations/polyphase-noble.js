// Controller for the polyphase lesson. All mathematics lives in polyphase-engine.js.
import {
  parseTaps, expandTaps, maxAbsDiff, nobleDecimation, nobleInterpolation, typeI, typeII, recombineTypeI, recombineTypeII,
  iirTaps, iirComponentForm, IIR, decimateDirect, decimatePolyphase, interpolateDirect, interpolatePolyphase, opCounts,
  gcd, bezout, rationalDirect, rationalByBranches, rationalCounts, randomInput, practiceProblem, solutionText, grade, PRACTICE_FIELDS,
} from './polyphase-engine.js';

export { solutionText };

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
export const DEFAULTS = { nkind: 'dec', nf: 3, gtaps: '0.6, 1, -0.4', nseed: 11, broken: false, ssrc: 'fir', sm: 3, stype: 'I', emode: 'dec', ef: 4, fl: 3, fm: 4 };
export const NOBLE_PRESETS = { d3: { nkind: 'dec', nf: 3, broken: false }, i4: { nkind: 'int', nf: 4, broken: false }, break: { nkind: 'dec', nf: 3, broken: true } };
export const FRAC_PRESETS = { '3/4': [3, 4], '4/5': [4, 5], '5/3': [5, 3] };
const IIR_SHOWN = 24, OPS_INPUT = 6000;

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const sci = v => (!Number.isFinite(v) ? '—' : v === 0 ? '0' : v.toExponential(1).replace('-', '−'));
const num = v => (Number.isInteger(v) ? minus(String(v)) : minus(String(+v.toFixed(4))));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const phaseColor = l => css(`--pn${l % 6}`) || ['#8be6d9', '#f2c18c', '#b6a5fa', '#f59ab5', '#9cc9ff', '#d7e37c'][l % 6];
const NARROW = '(max-width: 650px)';
const narrow = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
/** Label scale. On narrow screens each chart is drawn at its on-screen width (one SVG unit per CSS pixel), so labels keep their nominal size. */
const fs = () => 1;
/** Rendered width of a figure in CSS pixels, used as its drawing width on narrow screens. */
const onScreen = svg => Math.max(260, Math.round(svg.getBoundingClientRect().width) || 320);
/** Drawing size: W × H on wide screens; on narrow screens the on-screen width, with H scaled as on a 520-unit figure (at least 200). */
const fit = (svg, W, H) => { if (!narrow()) return [W, H]; const w = onScreen(svg); return [w, Math.max(200, Math.round(H * w / 520))]; };
function el(name, attrs = {}, text) { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; }
function clear(svg) { [...svg.childNodes].forEach(n => { if (n.nodeName !== 'title' && n.nodeName !== 'desc') n.remove(); }); }
const ink = () => css('--muted') || '#aab', line = () => css('--line') || '#333', text = () => css('--ink') || '#eef', bg = () => css('--bg') || '#0d141f';

/** Stem plot. series: [{ xs, ys, color, hollow }]. Returns nothing; draws into svg. */
function stems(svg, series, { W: W0, H: H0, xlabel = 'n', rowLabel } = {}) {
  const [W, H] = fit(svg, W0, H0);
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const l = 50, r = 12, top = 14, bottom = 34, all = series.flatMap(s => s.ys), xs = series.flatMap(s => s.xs);
  const yMax = Math.max(1e-9, ...all.map(Math.abs)), x1 = Math.max(1, ...xs);
  const px = x => l + (x + 0.5) / (x1 + 1) * (W - l - r), py = y => top + (1 - y / yMax) / 2 * (H - top - bottom);
  const g = el('g', { 'aria-hidden': 'true' });
  g.append(el('line', { x1: l, x2: W - r, y1: py(0), y2: py(0), stroke: line(), 'stroke-width': 1.2 }));
  for (const yv of [-yMax, yMax]) g.append(el('text', { x: l - 6, y: py(yv) + 4, 'text-anchor': 'end', 'font-size': 11 * fs(), fill: ink() }, fmt(yv, 2)));
  const step = Math.max(1, Math.ceil((x1 + 1) / (narrow() ? 8 : 16)));
  for (let x = 0; x <= x1; x += step) g.append(el('text', { x: px(x), y: H - bottom + 15 * fs(), 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: ink() }, String(x)));
  g.append(el('text', { x: W - r, y: H - 4, 'text-anchor': 'end', 'font-size': 12 * fs(), fill: ink() }, xlabel));
  if (rowLabel) g.append(el('text', { x: l + 4, y: top + 12 * fs(), 'font-size': 12 * fs(), fill: text() }, rowLabel));
  for (const s of series) s.xs.forEach((x, i) => {
    const y = s.ys[i], c = typeof s.color === 'function' ? s.color(x, i) : s.color;
    g.append(el('line', { x1: px(x), x2: px(x), y1: py(0), y2: py(y), stroke: c, 'stroke-width': s.hollow ? 1.2 : 2 }));
    g.append(el('circle', { cx: px(x), cy: py(y), r: (s.hollow ? 6 : 4) * Math.min(fs(), 1.2), fill: s.hollow ? 'none' : c, stroke: c, 'stroke-width': 1.8 }));
  });
  svg.append(g);
}

// ---------------------------------------------------------------- 1. noble identities

function updateNoble() {
  const kind = $('nkind').value, M = Number($('nf').value), broken = $('broken').checked, seed = Number($('nseed').value);
  let g;
  try {
    g = parseTaps($('gtaps').value);
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('The seed must be a whole number from 0 to 4294967295.');
    $('gtaps').setAttribute('aria-invalid', 'false'); $('nerror').textContent = '';
  } catch (e) { $('gtaps').setAttribute('aria-invalid', 'true'); $('nerror').textContent = e.message; return; }
  const x = randomInput(30, seed), R = kind === 'dec' ? nobleDecimation(g, x, M, broken) : nobleInterpolation(g, x, M, broken);
  const d = maxAbsDiff(R.left, R.right), n = Math.max(R.left.length, R.right.length);
  $('ndiff').textContent = d === 0 ? '0' : sci(d); $('nlen').textContent = String(n); $('ntaps').textContent = String(expandTaps(g, M).length);
  const holds = d <= 1e-12;
  const which = kind === 'dec' ? `G(z${broken ? '' : `^${M}`}) then ↓${M}, against ↓${M} then G(z)` : `G(z) then ↑${M}, against ↑${M} then G(z${broken ? '' : `^${M}`})`;
  $('nstatus').innerHTML = '';
  const span = document.createElement('span'); span.className = holds ? 'ok' : 'bad'; span.textContent = holds ? 'The two paths agree. ' : 'The two paths differ. ';
  $('nstatus').append(span, document.createTextNode(`${which}: ${holds ? 'every output sample matches.' : `largest difference ${fmt(d, 4)}. With G(z) on the high-rate side the filter combines neighbouring samples, not samples ${M} apart.`}`));
  if (g.length === 1 && broken) $('nstatus').append(document.createTextNode(' (A one-tap G is just a gain, so breaking it changes nothing; add a second tap.)'));
  const W = narrow() ? 360 : 520;
  stems($('plot-g'), [{ xs: expandTaps(g, M).map((_, i) => i), ys: expandTaps(g, M), color: css('--warm') || '#f2c18c', hollow: true }, { xs: g.map((_, i) => i), ys: g, color: css('--mint') || '#8be6d9' }], { W, H: 300, xlabel: 'tap index' });
  const L = R.left.slice(0, 40), Rr = R.right.slice(0, 40);
  stems($('plot-paths'), [{ xs: L.map((_, i) => i), ys: L, color: css('--mint') || '#8be6d9' }, { xs: Rr.map((_, i) => i), ys: Rr, color: css('--warm') || '#f2c18c', hollow: true }], { W, H: 300, xlabel: kind === 'dec' ? 'n (low rate)' : 'n (high rate)' });
}

// ---------------------------------------------------------------- 2. polyphase components

/** The filter of section 2, shared by sections 3 and 4. */
export function currentFilter() {
  if ($('ssrc').value === 'iir') return { h: iirTaps(IIR_SHOWN), iir: true };
  return { h: parseTaps($('htaps').value), iir: false };
}
function updateSplit() {
  let F;
  try { F = currentFilter(); $('htaps').setAttribute('aria-invalid', 'false'); $('serror').textContent = ''; } catch (e) { $('htaps').setAttribute('aria-invalid', 'true'); $('serror').textContent = e.message; return false; }
  const { h } = F, M = Number($('sm').value), type = $('stype').value, E = typeI(h, M), C = type === 'I' ? E : typeII(h, M);
  const back = type === 'I' ? recombineTypeI(E, M) : recombineTypeII(C, M);
  $('serr').textContent = fmt(maxAbsDiff(back, h), 4).replace(/^0\.0000$/, '0');
  $('slens').textContent = C.map(c => c.length).join(', ');
  $('sshown').textContent = F.iir ? `${h.length} (IIR, truncated)` : String(h.length);
  $('sformula').textContent = type === 'I'
    ? `H(z) = ${E.map((_, l) => `${l ? `z^−${l}·` : ''}E${l}(z^${M})`).join(' + ')},   e_l[n] = h[${M}n + l]`
    : `H(z) = ${C.map((_, k) => `${M - 1 - k ? `z^−${M - 1 - k}·` : ''}R${k}(z^${M})`).join(' + ')},   R_l = E_(${M - 1}−l)`;
  $('hkey').replaceChildren(...E.map((_, l) => { const s = document.createElement('span'); const i = document.createElement('i'); i.style.background = phaseColor(l); s.append(i, document.createTextNode(`phase ${l}`)); return s; }));
  const W = narrow() ? 520 : 1040;
  stems($('plot-h'), [{ xs: h.map((_, i) => i), ys: h, color: n => phaseColor(n % M) }], { W, H: 240, xlabel: 'n' });
  // components, one band per row
  const svg = $('plot-comp'), rowH = 60, H = Math.max(160, C.length * rowH + 40), Wc = narrow() ? onScreen(svg) : W;
  clear(svg); svg.setAttribute('viewBox', `0 0 ${Wc} ${H}`);
  const maxLen = Math.max(...C.map(c => c.length)), yMax = Math.max(1e-9, ...h.map(Math.abs)), l0 = 92, r0 = 12, px = n => l0 + (n + 0.5) / maxLen * (Wc - l0 - r0);
  const g = el('g', { 'aria-hidden': 'true' });
  C.forEach((c, row) => {
    const phase = type === 'I' ? row : M - 1 - row, y0 = 20 + row * rowH + rowH / 2, py = v => y0 - v / yMax * (rowH / 2 - 6);
    g.append(el('text', { x: 8, y: y0 + 4, 'font-size': 12 * fs(), fill: text() }, type === 'I' ? `e${row}[n]` : `r${row} = e${phase}`));
    g.append(el('line', { x1: l0, x2: Wc - r0, y1: y0, y2: y0, stroke: line(), 'stroke-width': 1 }));
    c.forEach((v, n) => { const col = phaseColor(phase); g.append(el('line', { x1: px(n), x2: px(n), y1: y0, y2: py(v), stroke: col, 'stroke-width': 2 })); g.append(el('circle', { cx: px(n), cy: py(v), r: 4, fill: col })); });
  });
  for (let n = 0; n < maxLen; n += Math.max(1, Math.ceil(maxLen / (narrow() ? 8 : 12)))) g.append(el('text', { x: px(n), y: H - 6, 'text-anchor': 'middle', 'font-size': 11 * fs(), fill: ink() }, String(n)));
  svg.append(g);
  if (F.iir) {
    const P = iirComponentForm(M);
    $('siir').textContent = `IIR example, original: H(z) = (1 + ${IIR.b}z^−1)/(1 − ${IIR.a}z^−1), drawn for its first ${IIR_SHOWN} taps. Every component has the single pole ${IIR.a}^${M} = ${fmt(P.pole, 4)}: E_0(z) = (1 + ${fmt(P.numerators[0][1], 4)}z^−1)/(1 − ${fmt(P.pole, 4)}z^−1), and E_l(z) = c_l/(1 − ${fmt(P.pole, 4)}z^−1) with c_l = ${IIR.a}^l + ${IIR.b}·${IIR.a}^(l−1) for l ≥ 1. Sections 3 and 4 use the ${IIR_SHOWN} truncated taps.`;
  } else $('siir').textContent = '';
  return true;
}

// ---------------------------------------------------------------- 3. efficient structures

let stage = 0, playTimer = null;
function boxRow(spec, factor) {
  // spec rows use the placeholders {i} (branch index) and {d} (Type II delay L−1−l)
  const rows = factor <= 4 ? [...Array(factor).keys()] : [0, 1, null, factor - 1];
  return rows.map(i => (i == null ? null : spec.map(([lab, rate]) => [lab.replaceAll('{i}', String(i)).replaceAll('{d}', String(factor - 1 - i)), rate])));
}
function structSpec(mode, f, st) {
  if (mode === 'dec') {
    if (st === 0) return { title: 'Direct form: filter at rate F, then keep one output in ' + f, inRate: 'F', head: [['H(z)', 'F'], [`↓${f}`, `F/${f}`]] };
    if (st === 1) return { title: 'Type I split: H(z) = Σ z^−l E_l(z^' + f + '), still filtering at rate F', inRate: 'F', rows: boxRow([['z^−{i}', 'F'], [`E{i}(z^${f})`, 'F']], f), tail: [[`↓${f}`, `F/${f}`]] };
    return { title: `Noble I on every branch: ↓${f} first, then E_l(z) at rate F/${f}`, inRate: 'F', rows: boxRow([['z^−{i}', 'F'], [`↓${f}`, `F/${f}`], ['E{i}(z)', `F/${f}`]], f) };
  }
  if (st === 0) return { title: `Direct form: insert zeros, then filter at rate ${f}F`, inRate: 'F', head: [[`↑${f}`, `${f}F`], ['H(z)', `${f}F`]] };
  if (st === 1) return { title: `Type II split: H(z) = Σ z^−(${f}−1−l) R_l(z^${f}), still filtering at rate ${f}F`, inRate: 'F', pre: [[`↑${f}`, `${f}F`]], rows: boxRow([[`R{i}(z^${f})`, `${f}F`], ['z^−{d}', `${f}F`]], f) };
  return { title: `Noble II on every branch: R_l(z) at rate F, then ↑${f}`, inRate: 'F', rows: boxRow([['R{i}(z)', 'F'], [`↑${f}`, `${f}F`], ['z^−{d}', `${f}F`]], f) };
}
function drawStruct() {
  const mode = $('emode').value, f = Number($('ef').value), S = structSpec(mode, f, stage), svg = $('plot-struct');
  // On narrow screens the diagram keeps a 620-unit drawing (one unit per CSS pixel) inside a sideways-scroll region.
  const W = narrow() ? 620 : 1040, s = fs(), bw = 104 * Math.min(s, 1.15), bh = 34 * s, gap = 44, C = { ink: ink(), line: line(), text: text(), bg: bg(), mint: css('--mint') || '#8be6d9' };
  $('struct-title').textContent = S.title;
  const rows = S.rows ?? [null], H = Math.max(140, 40 + rows.length * (bh + 26) + 20);
  clear(svg); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const g = el('g', { 'aria-hidden': 'true' }), font = 13 * s, small = 11 * s;
  const box = (x, y, lab) => { g.append(el('rect', { x, y: y - bh / 2, width: bw, height: bh, rx: 7, fill: C.bg, stroke: C.text, 'stroke-width': 1.3 })); g.append(el('text', { x: x + bw / 2, y: y + font / 3, 'text-anchor': 'middle', 'font-size': font, fill: C.text }, lab)); };
  const wire = (x1, y1, x2, y2, rate) => { g.append(el('line', { x1, y1, x2, y2, stroke: C.ink, 'stroke-width': 1.4 })); if (rate) g.append(el('text', { x: (x1 + x2) / 2, y: y1 - 6, 'text-anchor': 'middle', 'font-size': small, fill: C.mint }, rate)); };
  const midY = H / 2; let x = 14;
  g.append(el('text', { x, y: midY + 5, 'font-size': font, fill: C.text }, mode === 'dec' ? 'x' : 'x')); x += 18;
  const chain = (items, y, startRate, x0) => { let cx = x0, rate = startRate; for (const [lab, r] of items) { wire(cx, y, cx + gap, y, rate); cx += gap; box(cx, y, lab); cx += bw; rate = r; } return [cx, rate]; };
  if (S.head) { const [cx, rate] = chain(S.head, midY, S.inRate, x); wire(cx, midY, cx + gap, midY, rate); g.append(el('text', { x: cx + gap + 6, y: midY + 5, 'font-size': font, fill: C.text }, 'y')); svg.append(g); return; }
  let rate = S.inRate;
  if (S.pre) [x, rate] = chain(S.pre, midY, rate, x);
  const splitX = x + gap / 2, ys = rows.map((_, i) => 34 + i * (bh + 26) + bh / 2);
  wire(x, midY, splitX, midY, rate);
  g.append(el('line', { x1: splitX, x2: splitX, y1: ys[0], y2: ys[ys.length - 1], stroke: C.ink, 'stroke-width': 1.4 }));
  let endX = splitX, endRate = rate;
  rows.forEach((row, i) => {
    if (!row) { g.append(el('text', { x: splitX + gap + bw / 2, y: ys[i] + 5, 'text-anchor': 'middle', 'font-size': font, fill: C.ink }, '⋮')); return; }
    const [cx, r] = chain(row, ys[i], rate, splitX); endX = Math.max(endX, cx); endRate = r;
  });
  const sumX = endX + gap;
  rows.forEach((row, i) => { if (row) wire(endX, ys[i], sumX, ys[i], endRate); });
  g.append(el('line', { x1: sumX, x2: sumX, y1: ys[0], y2: ys[ys.length - 1], stroke: C.ink, 'stroke-width': 1.4 }));
  g.append(el('circle', { cx: sumX, cy: midY, r: 11 * s, fill: C.bg, stroke: C.text, 'stroke-width': 1.3 }));
  g.append(el('text', { x: sumX, y: midY + 5 * s, 'text-anchor': 'middle', 'font-size': font, fill: C.text }, 'Σ'));
  let tx = sumX + 11 * s, trate = endRate;
  if (S.tail) [tx, trate] = chain(S.tail, midY, trate, tx);
  wire(tx, midY, tx + gap * 0.8, midY, trate);
  g.append(el('text', { x: tx + gap * 0.8 + 6, y: midY + 5, 'font-size': font, fill: C.text }, 'y'));
  svg.append(g);
}
function drawCommutator() {
  const mode = $('emode').value, f = Number($('ef').value), n = Number($('cstep').value), svg = $('plot-comm'), s = fs();
  $('cstep-value').textContent = String(n);
  clear(svg);
  const W = narrow() ? onScreen(svg) : 520, H = 320, cx = narrow() ? (mode === 'dec' ? (W - 234) / 2 + 58 : (W - 234) / 2 + 176) : mode === 'dec' ? 150 : 370, cy = 160, R = 120, g = el('g', { 'aria-hidden': 'true' }), mint = css('--mint') || '#8be6d9';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  // branch angles: right arc for the decimator's input commutator, left arc for the interpolator's output commutator
  const ang = i => (mode === 'dec' ? (60 - i * (120 / Math.max(1, f - 1))) : (120 + i * (120 / Math.max(1, f - 1)))) * Math.PI / 180;
  const pos = i => [cx + R * Math.cos(ang(i)), cy - R * Math.sin(ang(i))];
  const active = mode === 'dec' ? ((-n % f) + f) % f : f - 1 - (n % f);
  for (let i = 0; i < f; i++) {
    const [bx, by] = pos(i), on = i === active, col = on ? mint : ink();
    g.append(el('circle', { cx: bx, cy: by, r: 7, fill: on ? mint : 'none', stroke: col, 'stroke-width': 2 }));
    const label = mode === 'dec' ? `E${i}(z)` : `R${i}(z)`;
    g.append(el('text', { x: mode === 'dec' ? bx + 14 : bx - 14, y: by + 5, 'text-anchor': mode === 'dec' ? 'start' : 'end', 'font-size': 14 * s, fill: on ? text() : ink() }, label));
  }
  const [ax, ay] = pos(active);
  g.append(el('line', { x1: cx, y1: cy, x2: cx + (ax - cx) * 0.9, y2: cy + (ay - cy) * 0.9, stroke: mint, 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
  g.append(el('circle', { cx, cy, r: 6, fill: text() }));
  g.append(el('text', { x: mode === 'dec' ? cx - 20 : cx + 20, y: cy + 5, 'text-anchor': mode === 'dec' ? 'end' : 'start', 'font-size': 14 * s, fill: text() }, mode === 'dec' ? `x[${n}]` : `y[${n}]`));
  svg.append(g);
  $('comm-note').textContent = mode === 'dec'
    ? 'Decimator: input samples are dealt to the branches; the arm turns counter-clockwise.'
    : 'Interpolator (Type II): branch outputs are collected in turn; the arm turns clockwise.';
  $('comm-readout').textContent = mode === 'dec'
    ? `n = ${n}: x[${n}] goes to branch l = ${active}, because branch l receives x[${f}m − l] and ${n} = ${f}·${(n + active) / f} − ${active}.`
    : `n = ${n}: y[${n}] comes from branch l = ${active}, because R_l feeds y[${f}m + ${f - 1} − l] and ${n} = ${f}·${Math.floor(n / f)} + ${n % f}.`;
}
function updateEfficient() {
  let h;
  try { h = currentFilter().h; $('eerror').textContent = ''; } catch (e) { $('eerror').textContent = 'Fix the taps in section 2 first.'; return; }
  const mode = $('emode').value, f = Number($('ef').value), N = h.length;
  document.querySelectorAll('[data-stage]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.stage) === stage)));
  drawStruct(); drawCommutator();
  const ids = ['op-d-m', 'op-d-a', 'op-p-m', 'op-p-a', 'ms-d-m', 'ms-d-a', 'ms-p-m', 'ms-p-a'];
  if (N < f) { ids.forEach(id => { $(id).textContent = '—'; }); $('estatus').textContent = `The filter has ${N} taps, fewer than the factor ${f}; some branches would be empty. Add taps or lower the factor.`; return; }
  const kind = mode === 'dec' ? 'decimator' : 'interpolator', C = opCounts(N, f, kind), x = randomInput(OPS_INPUT, 7);
  const D = mode === 'dec' ? decimateDirect(h, x, f) : interpolateDirect(h, x, f), P = mode === 'dec' ? decimatePolyphase(h, x, f) : interpolatePolyphase(h, x, f);
  const frac = (a, b) => (Number.isInteger(a / b) ? String(a / b) : `${a}/${b} = ${fmt(a / b, 3)}`);
  if (mode === 'dec') {
    $('op-d-m').textContent = `N = ${N}`; $('op-d-a').textContent = `N − 1 = ${N - 1}`;
    $('op-p-m').textContent = `N/M = ${frac(N, f)}`; $('op-p-a').textContent = `(N − 1)/M = ${frac(N - 1, f)}`;
  } else {
    $('op-d-m').textContent = `N·L = ${N * f}`; $('op-d-a').textContent = `L(N − 1) = ${f * (N - 1)}`;
    $('op-p-m').textContent = `N = ${N}`; $('op-p-a').textContent = `N − L = ${N - f}`;
  }
  $('ms-d-m').textContent = fmt(D.mults / OPS_INPUT, 3); $('ms-d-a').textContent = fmt(D.adds / OPS_INPUT, 3);
  $('ms-p-m').textContent = fmt(P.mults / OPS_INPUT, 3); $('ms-p-a').textContent = fmt(P.adds / OPS_INPUT, 3);
  const d = maxAbsDiff(D.y, P.y);
  $('estatus').textContent = `Both structures produce the same ${D.y.length} output samples (largest difference ${d === 0 ? '0' : sci(d)}). The polyphase form saves a factor of ${f} in multiplications: ${fmt(C.direct.mults, 2)} against ${fmt(C.polyphase.mults, 2)} per input sample.`;
}
function setPlaying(on) {
  if (playTimer) { clearInterval(playTimer); playTimer = null; }
  $('cplay').setAttribute('aria-pressed', String(on)); $('cplay').textContent = on ? 'Pause' : 'Play';
  if (on) playTimer = setInterval(() => { $('cstep').value = String((Number($('cstep').value) + 1) % 24); drawCommutator(); }, 700);
}

// ---------------------------------------------------------------- 4. fractional rate

function updateFractional() {
  const L = Number($('fl').value), M = Number($('fm').value);
  let h;
  try { h = currentFilter().h; } catch { $('ferror').textContent = 'Fix the taps in section 2 first.'; return; }
  const cells = ['fbez', 'fsplit', 'fdiff', 'fr-direct', 'fr-t1', 'fr-t2', 'fr-full'];
  if (gcd(L, M) !== 1) {
    cells.forEach(id => { $(id).textContent = '—'; }); $('fbranches').replaceChildren();
    $('ferror').textContent = `L = ${L} and M = ${M} share the factor ${gcd(L, M)}. Reduce the ratio first: ${L}/${M} = ${L / gcd(L, M)}/${M / gcd(L, M)}.`;
    $('fstatus').textContent = ''; return;
  }
  $('ferror').textContent = '';
  const { n0, n1 } = bezout(L, M), N = h.length, C = rationalCounts(N, L, M), x = randomInput(L * M * 20, 5);
  $('fbez').textContent = `n₀ = ${n0}, n₁ = ${n1}: ${n0}·${L} − ${n1}·${M} = 1`;
  $('fsplit').textContent = `z^−1 = z^−${n0 * L} · z^${n1 * M}`.replace('z^0', '1');
  const run = rationalByBranches(h, x, L, M), d = maxAbsDiff(run.y, rationalDirect(h, x, L, M));
  $('fdiff').textContent = d === 0 ? '0' : sci(d);
  $('fr-direct').textContent = num(C.direct); $('fr-t1').textContent = num(C.typeIOnly); $('fr-t2').textContent = num(C.typeIIOnly); $('fr-full').textContent = num(C.full);
  $('fstatus').textContent = `The ${L * M} branches reproduce ↑${L}, H(z), ↓${M} exactly on a seeded input (largest difference ${d === 0 ? '0' : sci(d)}). Counted on that run: ${fmt(run.mults / x.length, 3)} multiplications per input sample, against N/M = ${num(C.full)}.`;
  const shown = run.branches.slice(0, 24), rows = shown.map(b => {
    const ks = []; for (let p = 0; L * (M * p + b.s) + b.r < N; p++) ks.push(L * (M * p + b.s) + b.r);
    const tr = document.createElement('tr');
    const off = b.offset === 0 ? '' : b.offset > 0 ? ` + ${b.offset}` : ` − ${-b.offset}`;
    for (const t of [`(${b.j}, ${b.s})`, `x[${M}q${off}]`, ks.length ? ks.map(k => `h[${k}]`).join(', ') : '(no taps)', `↑${L}, then z^−${b.j}: y[${L}q + ${b.j}], rate ${L}F/${M}`]) { const td = document.createElement('td'); td.className = 'vec'; td.textContent = t; tr.append(td); }
    return tr;
  });
  if (run.branches.length > shown.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 4; td.className = 'vec'; td.textContent = `… ${run.branches.length - shown.length} more branches, the same pattern.`; tr.append(td); rows.push(tr); }
  $('fbranches').replaceChildren(...rows);
}

// ---------------------------------------------------------------- practice

let practice = null, practiceN = 1;
function showPractice() {
  practice = practiceProblem(practiceN);
  $('practice-id').textContent = `#${practiceN}`; $('practice-h').textContent = `[${practice.h.map(num).join(', ')}]`;
  $('practice-m').textContent = String(practice.M); $('practice-l').textContent = String(practice.l); $('practice-k').textContent = String(practice.k);
  for (const id of ['ans-tap', 'ans-len', 'ans-mults']) { $(id).value = ''; $(id).removeAttribute('aria-invalid'); }
  $('practice-feedback').textContent = ''; $('practice-solution').hidden = true;
}

// ---------------------------------------------------------------- wiring

function redrawAll() { updateNoble(); if (updateSplit()) { updateEfficient(); updateFractional(); } }
function init() {
  for (const id of ['nkind', 'nf', 'broken']) $(id).addEventListener('change', updateNoble);
  for (const id of ['gtaps', 'nseed']) $(id).addEventListener('input', updateNoble);
  document.querySelectorAll('[data-noble]').forEach(b => b.addEventListener('click', () => {
    const p = NOBLE_PRESETS[b.dataset.noble]; $('nkind').value = p.nkind; $('nf').value = String(p.nf); $('broken').checked = p.broken; updateNoble();
  }));
  for (const id of ['ssrc', 'sm', 'stype']) $(id).addEventListener('change', () => { if (updateSplit()) { updateEfficient(); updateFractional(); } });
  $('htaps').addEventListener('input', () => { if (updateSplit()) { updateEfficient(); updateFractional(); } });
  for (const id of ['emode', 'ef']) $(id).addEventListener('change', updateEfficient);
  document.querySelectorAll('[data-stage]').forEach(b => b.addEventListener('click', () => { stage = Number(b.dataset.stage); updateEfficient(); }));
  $('cstep').addEventListener('input', drawCommutator);
  $('cplay').addEventListener('click', () => setPlaying(!playTimer));
  for (const id of ['fl', 'fm']) $(id).addEventListener('change', updateFractional);
  document.querySelectorAll('[data-frac]').forEach(b => b.addEventListener('click', () => { const [L, M] = FRAC_PRESETS[b.dataset.frac]; $('fl').value = String(L); $('fm').value = String(M); updateFractional(); }));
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
