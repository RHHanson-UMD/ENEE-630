// Polyphase decomposition and the noble identities: original engine for ENEE 630 Lectures 5–6.
// Pure functions, no DOM. Sequences are real arrays indexed from n = 0 (causal, finite support).
// Conventions: H(z) = Σ h[n] z^(−n); Type I: H(z) = Σ_l z^(−l) E_l(z^M) with e_l[n] = h[Mn + l];
// Type II: H(z) = Σ_k z^(−(M−1−k)) R_k(z^M) with R_k = E_(M−1−k).

export const MAX_FACTOR = 12;
export const MAX_TAPS = 64;

function checkFactor(M, name = 'M') {
  if (!Number.isInteger(M) || M < 1 || M > MAX_FACTOR) throw new RangeError(`${name} must be an integer from 1 to ${MAX_FACTOR}.`);
}
function checkSeq(x, name = 'sequence') {
  if (!Array.isArray(x) && !ArrayBuffer.isView(x)) throw new RangeError(`${name} must be an array.`);
  if (x.length === 0) throw new RangeError(`${name} must not be empty.`);
  for (const v of x) if (!Number.isFinite(v)) throw new RangeError(`${name} must contain finite numbers only.`);
}

/** Parse a comma- or space-separated list of taps. */
export function parseTaps(text) {
  const parts = String(text).split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 0) throw new RangeError('Enter at least one tap.');
  if (parts.length > MAX_TAPS) throw new RangeError(`At most ${MAX_TAPS} taps.`);
  const taps = parts.map(Number);
  if (taps.some(v => !Number.isFinite(v))) throw new RangeError('Taps must be numbers, separated by commas or spaces.');
  return taps;
}

// ---------------------------------------------------------------- building blocks

/** Full linear convolution (length a.length + b.length − 1), summed over k in increasing order. */
export function conv(a, b) {
  checkSeq(a, 'a'); checkSeq(b, 'b');
  const y = new Array(a.length + b.length - 1).fill(0);
  for (let n = 0; n < y.length; n++) {
    let s = 0;
    for (let k = Math.max(0, n - b.length + 1); k <= Math.min(n, a.length - 1); k++) s += a[k] * b[n - k];
    y[n] = s;
  }
  return y;
}
/** ↓M: y[n] = x[Mn], for every n with Mn inside the support. */
export function downsample(x, M) { checkSeq(x, 'x'); checkFactor(M); return Array.from({ length: Math.floor((x.length - 1) / M) + 1 }, (_, n) => x[M * n]); }
/** ↑L: y[n] = x[n/L] when L divides n, else 0; length (x.length − 1)L + 1. */
export function upsample(x, L) {
  checkSeq(x, 'x'); checkFactor(L, 'L');
  const y = new Array((x.length - 1) * L + 1).fill(0);
  x.forEach((v, n) => { y[n * L] = v; });
  return y;
}
/** Taps of G(z^M): the taps of G with M − 1 zeros between them. */
export const expandTaps = (g, M) => upsample(g, M);
/** Zero-pad or compare two finite sequences on their common support. */
export function maxAbsDiff(a, b) {
  let d = 0; const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) d = Math.max(d, Math.abs((a[i] ?? 0) - (b[i] ?? 0)));
  return d;
}

// ---------------------------------------------------------------- noble identities

/** Noble I: G(z^M) then ↓M equals ↓M then G(z). With broken = true the left path uses G(z) instead of G(z^M). */
export function nobleDecimation(g, x, M, broken = false) {
  checkFactor(M);
  return { left: downsample(conv(broken ? g : expandTaps(g, M), x), M), right: conv(g, downsample(x, M)) };
}
/** Noble II: G(z) then ↑L equals ↑L then G(z^L). With broken = true the right path uses G(z) instead of G(z^L). */
export function nobleInterpolation(g, x, L, broken = false) {
  checkFactor(L, 'L');
  return { left: upsample(conv(g, x), L), right: conv(broken ? g : expandTaps(g, L), upsample(x, L)) };
}

// ---------------------------------------------------------------- polyphase components

/** Type I components e_l[n] = h[Mn + l], l = 0..M−1. A component past the end of h is [0]. */
export function typeI(h, M) {
  checkSeq(h, 'h'); checkFactor(M);
  return Array.from({ length: M }, (_, l) => {
    const e = []; for (let n = 0; M * n + l < h.length; n++) e.push(h[M * n + l]);
    return e.length ? e : [0];
  });
}
/** Type II components R_k = E_(M−1−k). */
export function typeII(h, M) { return typeI(h, M).reverse(); }

/** Rebuild H from Type I components: H(z) = Σ_l z^(−l) E_l(z^M). */
export function recombineTypeI(E, M) {
  checkFactor(M);
  if (E.length !== M) throw new RangeError('Need exactly M components.');
  const parts = E.map((e, l) => [new Array(l).fill(0), expandTaps(e, M)].flat());
  return trimTrailingZeros(sumSeq(parts));
}
/** Rebuild H from Type II components: H(z) = Σ_k z^(−(M−1−k)) R_k(z^M). */
export function recombineTypeII(R, M) {
  checkFactor(M);
  if (R.length !== M) throw new RangeError('Need exactly M components.');
  const parts = R.map((r, k) => [new Array(M - 1 - k).fill(0), expandTaps(r, M)].flat());
  return trimTrailingZeros(sumSeq(parts));
}
function sumSeq(parts) {
  const y = new Array(Math.max(...parts.map(p => p.length))).fill(0);
  for (const p of parts) p.forEach((v, i) => { y[i] += v; });
  return y;
}
export function trimTrailingZeros(x) { let n = x.length; while (n > 1 && x[n - 1] === 0) n--; return x.slice(0, n); }

/** Original IIR example H(z) = (1 + b z^(−1)) / (1 − a z^(−1)), truncated to `length` taps. */
export const IIR = Object.freeze({ a: 0.7, b: 0.5 });
export function iirTaps(length, { a, b } = IIR) {
  if (!Number.isInteger(length) || length < 1 || length > 4096) throw new RangeError('length must be an integer from 1 to 4096.');
  if (!(Math.abs(a) < 1)) throw new RangeError('The pole must lie inside the unit circle.');
  return Array.from({ length }, (_, n) => (n === 0 ? 1 : a ** n + b * a ** (n - 1)));
}
/** Every Type I component of that IIR filter has the single pole a^M: E_l(z) = N_l(z) / (1 − a^M z^(−1)).
 *  Numerators: N_0(z) = 1 + b a^(M−1) z^(−1), and N_l(z) = a^l + b a^(l−1) for l ≥ 1. */
export function iirComponentForm(M, { a, b } = IIR) {
  checkFactor(M);
  return { pole: a ** M, numerators: Array.from({ length: M }, (_, l) => (l === 0 ? [1, b * a ** (M - 1)] : [a ** l + b * a ** (l - 1)])) };
}

// ---------------------------------------------------------------- efficient decimator and interpolator

/** Direct decimator: filter at the input rate, then keep every M-th output. Counts the multiplications it performs. */
export function decimateDirect(h, x, M) {
  checkFactor(M);
  const v = conv(h, x), y = downsample(v, M);
  let mults = 0; for (let n = 0; n < v.length; n++) mults += Math.min(n, h.length - 1) - Math.max(0, n - x.length + 1) + 1;
  return { y, mults, adds: mults - v.length };
}
/** Polyphase decimator: branch l takes x_l[m] = x[Mm − l] (commutator) and filters it with E_l at the low rate. */
export function decimatePolyphase(h, x, M) {
  checkSeq(h, 'h'); checkSeq(x, 'x'); checkFactor(M);
  const E = typeI(h, M), outLen = Math.floor((x.length + h.length - 2) / M) + 1, y = new Array(outLen).fill(0);
  let mults = 0, adds = 0;
  for (let m = 0; m < outLen; m++) {
    let s = 0, terms = 0;
    for (let l = 0; l < M; l++) for (let k = 0; k < E[l].length; k++) {
      const idx = M * (m - k) - l; // x_l[m − k] = x[M(m − k) − l]
      if (idx < 0 || idx >= x.length || M * k + l >= h.length) continue;
      s += E[l][k] * x[idx]; mults++; terms++;
    }
    y[m] = s; adds += Math.max(0, terms - 1);
  }
  return { y, mults, adds };
}
/** Direct interpolator: ↑L, then filter at the output rate (including the inserted zeros). */
export function interpolateDirect(h, x, L) {
  checkFactor(L, 'L');
  const u = upsample(x, L), y = conv(h, u);
  let mults = 0; for (let n = 0; n < y.length; n++) mults += Math.min(n, h.length - 1) - Math.max(0, n - u.length + 1) + 1;
  return { y, mults, adds: mults - y.length };
}
/** Polyphase (Type II) interpolator: branch k filters x with R_k at the input rate; its output lands on
 *  y[Lm + (L − 1 − k)] through ↑L and the delay z^(−(L−1−k)) (the output commutator). */
export function interpolatePolyphase(h, x, L) {
  checkSeq(h, 'h'); checkSeq(x, 'x'); checkFactor(L, 'L');
  const R = typeII(h, L), y = new Array((x.length - 1) * L + h.length).fill(0);
  let mults = 0, adds = 0;
  for (let k = 0; k < L; k++) {
    const j = L - 1 - k, r = R[k];
    for (let m = 0; L * m + j < y.length; m++) {
      let s = 0, terms = 0;
      for (let i = 0; i < r.length; i++) {
        if (m - i < 0 || m - i >= x.length || L * i + j >= h.length) continue;
        s += r[i] * x[m - i]; mults++; terms++;
      }
      y[L * m + j] = s; adds += Math.max(0, terms - 1);
    }
  }
  return { y, mults, adds };
}

/** Closed-form steady-state operation counts per input sample for an N-tap filter (N ≥ factor).
 *  Decimator: direct computes every output at the input rate; polyphase computes only the kept ones.
 *  Interpolator: direct runs the N-tap filter at L times the input rate; polyphase skips the inserted zeros. */
export function opCounts(N, factor, kind) {
  if (!Number.isInteger(N) || N < 1) throw new RangeError('N must be a positive integer.');
  checkFactor(factor);
  if (N < factor) throw new RangeError('The closed forms assume N ≥ the factor, so that every branch is used.');
  if (kind === 'decimator') return { direct: { mults: N, adds: N - 1 }, polyphase: { mults: N / factor, adds: (N - 1) / factor } };
  if (kind === 'interpolator') return { direct: { mults: N * factor, adds: factor * (N - 1) }, polyphase: { mults: N, adds: N - factor } };
  throw new RangeError(`Unknown kind ${kind}.`);
}

// ---------------------------------------------------------------- fractional rate L/M

export const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
/** Bezout pair for coprime L, M: n0·L − n1·M = 1 with 1 ≤ n0 ≤ M (n0 = L^(−1) mod M; n1 = (n0 L − 1)/M ≥ 0). */
export function bezout(L, M) {
  checkFactor(L, 'L'); checkFactor(M);
  if (gcd(L, M) !== 1) throw new RangeError('L and M must be coprime.');
  // extended Euclid on (L, M): s·L + t·M = 1
  let [r0, r1, s0, s1] = [L, M, 1, 0];
  while (r1) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  const n0 = ((s0 % M) + M) % M || M, n1 = (n0 * L - 1) / M;
  return { n0, n1 };
}
/** Rational converter ↑L, H(z), ↓M: y[n] = Σ_k h[k] u[nM − k] with u = ↑L x. Direct evaluation over all k. */
export function rationalDirect(h, x, L, M) {
  checkFactor(L, 'L'); checkFactor(M);
  const v = conv(h, upsample(x, L));
  return downsample(v, M);
}
/** The same output computed only from the taps that meet a nonzero u (fully polyphase cost), with its multiplication count. */
export function rationalPolyphase(h, x, L, M) {
  checkSeq(h, 'h'); checkSeq(x, 'x'); checkFactor(L, 'L'); checkFactor(M);
  const outLen = Math.floor(((x.length - 1) * L + h.length - 1) / M) + 1, y = new Array(outLen).fill(0);
  let mults = 0;
  for (let n = 0; n < outLen; n++) {
    const t = n * M, k0 = t % L; let s = 0;
    for (let k = k0; k < h.length && k <= t; k += L) { const i = (t - k) / L; if (i < x.length) { s += h[k] * x[i]; mults++; } }
    y[n] = s;
  }
  return { y, mults };
}
/** Steady-state multiplications per input sample for an N-tap filter in the four structures.
 *  typeIOnly: ↑L, then a Type I polyphase decimator; typeIIOnly: a Type II polyphase interpolator, then ↓M. */
export function rationalCounts(N, L, M) {
  if (!Number.isInteger(N) || N < 1) throw new RangeError('N must be a positive integer.');
  checkFactor(L, 'L'); checkFactor(M);
  return { direct: N * L, typeIOnly: N * L / M, typeIIOnly: N, full: N / M };
}

// ---------------------------------------------------------------- seeded input and practice

/** Deterministic uniform generator on [0, 1) (mulberry32). */
export function createUniform(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a uint32.');
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Seeded random input with values rounded to two decimals, for readable stem plots. */
export function randomInput(length, seed) {
  const r = createUniform(seed);
  return Array.from({ length }, () => Math.round((2 * r() - 1) * 100) / 100);
}
/** Practice: integer taps h (length 5–9, entries in ±1..±3), a factor M, and one component tap to read off. */
export function practiceProblem(seed) {
  const r = createUniform(seed), N = 5 + Math.floor(r() * 5), M = 2 + Math.floor(r() * 3);
  const h = Array.from({ length: N }, () => { const v = 1 + Math.floor(r() * 3); return r() < 0.5 ? -v : v; });
  const l = Math.floor(r() * M), E = typeI(h, M), k = Math.floor(r() * E[l].length);
  return { h, M, l, k, answers: { tap: E[l][k], length: E[l].length, mults: N / M } };
}

/** One fully polyphase arrangement of ↑L, H(z), ↓M with L·M sub-filters, each running at 1/M of the input rate.
 *  Output phase j (y[Lq + j]) uses the taps k ≡ jM (mod L): k = L·i + r_j with r_j = jM mod L, applied to
 *  x[qM + c_j − i] with c_j = ⌊jM/L⌋. Splitting i = M·p + s gives sub-filter (j, s) with taps h[L(Mp + s) + r_j],
 *  driven by the input phase x[Mq + c_j − s]; its output is expanded by L and delayed by j. */
export function rationalBranches(L, M) {
  checkFactor(L, 'L'); checkFactor(M);
  if (gcd(L, M) !== 1) throw new RangeError('L and M must be coprime.');
  const out = [];
  for (let j = 0; j < L; j++) { const r = (j * M) % L, c = Math.floor(j * M / L); for (let s = 0; s < M; s++) out.push({ j, s, r, offset: c - s }); }
  return out;
}
/** Run the L·M-branch structure; returns the output and the multiplications performed. */
export function rationalByBranches(h, x, L, M) {
  checkSeq(h, 'h'); checkSeq(x, 'x');
  const B = rationalBranches(L, M), outLen = Math.floor(((x.length - 1) * L + h.length - 1) / M) + 1, y = new Array(outLen).fill(0);
  let mults = 0;
  for (const { j, s, r, offset } of B) {
    const taps = []; for (let p = 0; L * (M * p + s) + r < h.length; p++) taps.push(h[L * (M * p + s) + r]);
    for (let q = 0; L * q + j < outLen; q++) {
      let acc = 0;
      for (let p = 0; p < taps.length; p++) { const idx = M * (q - p) + offset; if (idx >= 0 && idx < x.length) { acc += taps[p] * x[idx]; mults++; } }
      y[L * q + j] += acc;
    }
  }
  return { y, mults, branches: B };
}

// ---------------------------------------------------------------- practice: prompt, solution and grading (plain text, no DOM)
const minus = s => String(s).replace(/-/g, '−');
const num = v => (Number.isInteger(v) ? minus(String(v)) : minus(String(+v.toFixed(4))));
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(p) {
  return `h[n] = [${p.h.map(num).join(', ')}] and M = ${p.M}. Give the Type I component tap e_${p.l}[${p.k}], the length of that component, and the multiplications per input sample of the polyphase decimator.`;
}
export function solutionText(p) {
  const E = typeI(p.h, p.M);
  return [`e_${p.l}[n] = h[${p.M}n + ${p.l}] = [${E[p.l].map(num).join(', ')}], so e_${p.l}[${p.k}] = h[${p.M * p.k + p.l}] = ${num(p.answers.tap)}.`,
    `It has ${p.answers.length} taps: the indices ${p.l}, ${p.l + p.M}, … below ${p.h.length}.`,
    `The polyphase decimator computes one output per ${p.M} input samples, with all ${p.h.length} taps: ${p.h.length}/${p.M} = ${num(p.answers.mults)} multiplications per input sample.`];
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  { id: 'ans-tap', label: 'Component tap' },
  { id: 'ans-len', label: 'Component length' },
  { id: 'ans-mults', label: 'Multiplications per input sample' },
];
/** One boolean per field: a nonempty number within 1e-9 (tap, length) or 0.005 (multiplications). */
export function grade(answers, raw) {
  return [[answers.tap, 1e-9], [answers.length, 1e-9], [answers.mults, 0.005]].map(([want, tol], i) => {
    const s = String(raw[i] ?? '').trim(), v = Number(s.replace('−', '-'));
    return s !== '' && Math.abs(v - want) <= tol;
  });
}
/** Raw answers that grade as fully correct. */
export function answerKey(p) { return [p.answers.tap, p.answers.length, p.answers.mults].map(String); }
