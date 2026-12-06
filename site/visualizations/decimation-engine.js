// Original educational engine for the decimation lesson: the M-fold downsampler y_D[n] = x[Mn],
// its spectrum Y_D(ω) = (1/M) Σ_{k=0}^{M−1} X((ω − 2πk)/M), aliasing and the comb identity.
// Pure functions only; no DOM. Frequencies ω are in radians/sample, X(ω) means X(e^{jω}).
//
// Input spectra are real, piecewise linear and supported in [−ω₀, ω₀] ⊂ [−π, π]; X is extended
// 2π-periodically. Piecewise-linear spectra have closed-form inverse DTFTs, so x[n] is exact up to
// floating-point rounding.

const TAU = 2 * Math.PI;
export const M_MIN = 2, M_MAX = 6;
/** ω₀ is set on a grid of π/60 so that every boundary π/M (M = 2..6) is hit exactly. */
export const GRID = 60, J_MIN = 3, J_MAX = 60;
export const SHAPES = Object.freeze({
  triangle: 'Symmetric triangle (real x[n])',
  skew: 'Asymmetric ramp (complex x[n])',
  twoband: 'Two bands with a gap (real x[n])',
});

function checkM(M) {
  if (!Number.isInteger(M) || M < M_MIN || M > M_MAX) throw new RangeError(`M must be an integer from ${M_MIN} to ${M_MAX}.`);
}
function checkOmega0(w0) {
  if (!Number.isFinite(w0) || w0 <= 0 || w0 > Math.PI + 1e-15) throw new RangeError('The band edge ω₀ must satisfy 0 < ω₀ ≤ π.');
}

/** ω₀ = jπ/60 for an integer j in [3, 60]. */
export function omegaFromGrid(j) {
  if (!Number.isInteger(j) || j < J_MIN || j > J_MAX) throw new RangeError(`The band-edge index must be an integer from ${J_MIN} to ${J_MAX}.`);
  return j * Math.PI / GRID;
}

/** Exact aliasing test for a band [−ω₀, ω₀] filled without gaps, ω₀ = jπ/60: aliasing iff ω₀ > π/M. */
export function lowpassAliases(M, j) {
  checkM(M); omegaFromGrid(j);
  return j * M > GRID;
}

/** The spectrum as linear segments {a, b, va, vb} on [−π, π], plus its support (open intervals). */
export function makeSpectrum(shape, omega0) {
  checkOmega0(omega0);
  const w = omega0;
  let segs;
  if (shape === 'triangle') segs = [[-w, 0, 0, 1], [0, w, 1, 0]];
  else if (shape === 'skew') segs = [[-w, 0.5 * w, 0, 1], [0.5 * w, w, 1, 0]];
  else if (shape === 'twoband') segs = [[-w, -0.6 * w, 0, 1], [-0.6 * w, -0.2 * w, 1, 0], [0.2 * w, 0.6 * w, 0, 1], [0.6 * w, w, 1, 0]];
  else throw new RangeError(`Unknown spectrum shape: ${shape}.`);
  return finish({shape, omega0, filtered: false, segments: segs.map(([a, b, va, vb]) => ({a, b, va, vb}))});
}

function finish(spec) {
  const support = [];
  for (const s of spec.segments) {
    if (s.b <= s.a || (s.va <= 0 && s.vb <= 0)) continue;
    const last = support[support.length - 1];
    if (last && Math.abs(last[1] - s.a) < 1e-15) last[1] = s.b; else support.push([s.a, s.b]);
  }
  return Object.freeze({...spec, support});
}

/** Ideal anti-alias low-pass filter, gain 1, cutoff π/M, applied before ↓M. */
export function antiAlias(spec, M) {
  checkM(M);
  const c = Math.PI / M, segs = [];
  for (const s of spec.segments) {
    const a = Math.max(s.a, -c), b = Math.min(s.b, c);
    if (b <= a) continue;
    const at = w => s.va + (s.vb - s.va) * (w - s.a) / (s.b - s.a);
    segs.push({a, b, va: at(a), vb: at(b)});
  }
  return finish({...spec, filtered: true, cutoff: c, segments: segs});
}

const wrap = w => w - TAU * Math.round(w / TAU);

/** X(ω), 2π-periodic. */
export function X(spec, w) {
  if (!Number.isFinite(w)) throw new RangeError('ω must be finite.');
  const v = wrap(w);
  for (const s of spec.segments) if (v >= s.a && v <= s.b) return s.va + (s.vb - s.va) * (v - s.a) / (s.b - s.a);
  return 0;
}

/** The k-th stretched, shifted term (1/M) X((ω − 2πk)/M). */
export function term(spec, M, k, w) {
  checkM(M);
  return X(spec, (w - TAU * k) / M) / M;
}

/** Y_D(ω) = (1/M) Σ_{k=0}^{M−1} X((ω − 2πk)/M). */
export function decimatedSpectrum(spec, M, w) {
  checkM(M);
  let s = 0;
  for (let k = 0; k < M; k++) s += X(spec, (w - TAU * k) / M);
  return s / M;
}

/** Where on [−π, π] the k-th term is positive: open intervals M(S + 2πm) + 2πk, clipped. */
export function termSupports(spec, M) {
  checkM(M);
  const out = [];
  for (let k = 0; k < M; k++) {
    const list = [];
    for (let m = -M - 1; m <= M + 1; m++) for (const [a, b] of spec.support) {
      const lo = Math.max(M * (a + TAU * m) + TAU * k, -Math.PI), hi = Math.min(M * (b + TAU * m) + TAU * k, Math.PI);
      if (hi - lo > 1e-12) list.push([lo, hi]);
    }
    out.push(list.sort((p, q) => p[0] - q[0]));
  }
  return out;
}

/**
 * Exact overlap of different terms on [−π, π]: the intervals where two or more terms are positive.
 * The copies only touch when an overlap has zero length, so that is not counted as aliasing.
 */
export function overlap(spec, M) {
  const sup = termSupports(spec, M), pieces = [];
  for (let k1 = 0; k1 < M; k1++) for (let k2 = k1 + 1; k2 < M; k2++)
    for (const [a1, b1] of sup[k1]) for (const [a2, b2] of sup[k2]) {
      const lo = Math.max(a1, a2), hi = Math.min(b1, b2);
      if (hi - lo > 1e-12) pieces.push([lo, hi]);
    }
  pieces.sort((p, q) => p[0] - q[0]);
  const merged = [];
  for (const p of pieces) {
    const last = merged[merged.length - 1];
    if (last && p[0] <= last[1]) last[1] = Math.max(last[1], p[1]); else merged.push([...p]);
  }
  const measure = merged.reduce((t, [a, b]) => t + b - a, 0);
  return {intervals: merged, measure, aliased: measure > 1e-12};
}

/** x[n] = (1/2π) ∫_{−π}^{π} X(ω) e^{jωn} dω, in closed form for a piecewise-linear X. Returns {re, im}. */
export function sequence(spec, n) {
  if (!Number.isInteger(n)) throw new RangeError('n must be an integer.');
  let re = 0, im = 0;
  for (const {a, b, va, vb} of spec.segments) {
    if (n === 0) { re += (b - a) * (va + vb) / 2; continue; }
    // ∫ L e^{jωn} dω = [L e^{jωn}/(jn)] − L' [e^{jωn}/(jn)²], with 1/(jn) = −j/n and 1/(jn)² = −1/n².
    const slope = (vb - va) / (b - a);
    const F = (w, L) => {
      const c = Math.cos(w * n), s = Math.sin(w * n);
      // L e^{jωn}·(−j/n) + L' e^{jωn}/n²
      return [L * s / n + slope * c / (n * n), -L * c / n + slope * s / (n * n)];
    };
    const [rb, ib] = F(b, vb), [ra, ia] = F(a, va);
    re += rb - ra; im += ib - ia;
  }
  return {re: re / TAU, im: im / TAU};
}

/** The decimated sequence y_D[n] = x[Mn]. */
export function decimatedSequence(spec, M, n) {
  checkM(M);
  return sequence(spec, M * n);
}

/** Comb: c_M[n] = (1/M) Σ_k e^{j2πkn/M}, with the M phasors. Equals 1 when M divides n, else 0. */
export function comb(M, n) {
  checkM(M);
  if (!Number.isInteger(n)) throw new RangeError('n must be an integer.');
  const phasors = Array.from({length: M}, (_, k) => ({re: Math.cos(TAU * k * n / M), im: Math.sin(TAU * k * n / M)}));
  const sum = phasors.reduce((s, p) => ({re: s.re + p.re, im: s.im + p.im}), {re: 0, im: 0});
  return {phasors, sum, value: {re: sum.re / M, im: sum.im / M}, divides: n % M === 0};
}

/** Summary used by the page. */
export function analyze({shape, M, j, filter = false}) {
  checkM(M);
  const omega0 = omegaFromGrid(j), raw = makeSpectrum(shape, omega0), spec = filter ? antiAlias(raw, M) : raw;
  const ov = overlap(spec, M);
  // Largest deviation of Y_D from the unaliased stretch (1/M)X(ω/M), over the midpoints of a
  // 2000-cell grid of [−π, π]. Midpoints skip ω = ±π, where an ideal filter's cut edges meet.
  let dev = 0;
  for (let i = 0; i < 2000; i++) {
    const w = -Math.PI + TAU * (i + 0.5) / 2000;
    dev = Math.max(dev, Math.abs(decimatedSpectrum(spec, M, w) - X(spec, w / M) / M));
  }
  return {shape, M, j, omega0, edge: Math.PI / M, filter, raw, spec, overlap: ov, conditionAliases: lowpassAliases(M, j), deviation: dev};
}

/** Small seeded generator (mulberry32) for practice problems only. */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Practice: triangle spectrum, ω₀ = jπ/60; find Y_D(0) and Y_D(π) and whether ↓M aliases. */
export function practiceProblem(seed) {
  if (!Number.isInteger(seed) || seed < 0) throw new RangeError('Seed must be a nonnegative integer.');
  const r = rng(seed), M = M_MIN + Math.floor(r() * (M_MAX - M_MIN + 1));
  const choices = [6, 10, 12, 15, 20, 24, 30, 36, 40, 45].filter(j => j * M !== GRID);
  const j = choices[Math.floor(r() * choices.length)];
  const spec = makeSpectrum('triangle', omegaFromGrid(j));
  const aliased = lowpassAliases(M, j), y0 = decimatedSpectrum(spec, M, 0), yPi = decimatedSpectrum(spec, M, Math.PI);
  return {M, j, aliased, y0, yPi, answers: {aliased, y0, yPi}};
}

// ---- Practice: prompt, solution and grading (plain text, no DOM) ----
const minus = s => s.replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** jπ/60 as a reduced fraction of π, e.g. 12 → "π/5", 40 → "2π/3". */
export function fracPi(j, den = GRID) {
  const g = gcd(j, den), p = j / g, q = den / g;
  return `${p === 1 ? '' : p}π${q === 1 ? '' : '/' + q}`;
}
/** A number or a fraction such as 3/16, with either minus sign; null if it does not parse. */
function parseAnswer(s) {
  const t = s.trim().replace(/−/g, '-'), m = t.match(/^(-?\d+(?:\.\d*)?|-?\.\d+)\s*\/\s*(-?\d+(?:\.\d*)?)$/);
  const v = m ? Number(m[1]) / Number(m[2]) : t === '' ? NaN : Number(t);
  return Number.isFinite(v) ? v : null;
}
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(P) {
  return `X(ω) is the symmetric triangle of height 1 with band edge ω₀ = ${fracPi(P.j)}, and the signal is decimated by M = ${P.M} with no filter. Does ↓M alias, and what are Y_D(0) and Y_D(π)? Answers within 0.5% are accepted, and fractions such as 3/16 are fine.`;
}
/** The solution steps the page shows. */
export function solutionText(P) {
  const PI = Math.PI, {M, j} = P, w0 = fracPi(j), lines = [];
  lines.push(`π/M = ${fracPi(GRID / M)}; ω₀ = ${w0} is ${P.aliased ? 'greater, so the copies overlap' : 'smaller, so they do not'}.`);
  for (const [w, lab, val] of [[0, '0', P.y0], [PI, 'π', P.yPi]]) {
    const parts = [];
    for (let k = 0; k < M; k++) {
      const u = (w - 2 * PI * k) / M, v = u - 2 * PI * Math.round(u / (2 * PI)), x = Math.max(0, 1 - Math.abs(v) / (j * PI / GRID));
      if (x > 1e-12) parts.push(`k = ${k}: X(${fmt(v / PI, 4)}π) = ${fmt(x, 4)}`);
    }
    lines.push(`Y_D(${lab}) = (1/${M})[${parts.length ? parts.join(' + ') : '0'}] = ${fmt(val, 4)}`);
  }
  return lines;
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'ans-alias', label: 'Aliasing?', options: [['', 'choose'], ['yes', 'yes'], ['no', 'no']]},
  {id: 'ans-y0', label: 'Y_D(0)'},
  {id: 'ans-ypi', label: 'Y_D(π)'},
];
/** One boolean per field: the yes/no choice must match; Y_D(0) and Y_D(π) within 0.5% (relative, floor 1e-3). */
export function grade(answers, raw) {
  const okAlias = raw[0] === (answers.aliased ? 'yes' : 'no');
  return [okAlias, ...[answers.y0, answers.yPi].map((v, i) => {
    const g = parseAnswer(String(raw[i + 1] ?? ''));
    return g != null && Math.abs(g - v) <= 0.005 * Math.max(Math.abs(v), 1e-3);
  })];
}
/** Raw answers that grade as fully correct. */
export function answerKey(P) { return [P.answers.aliased ? 'yes' : 'no', String(P.answers.y0), String(P.answers.yPi)]; }
