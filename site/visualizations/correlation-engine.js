/** The correlation matrix of a WSS process: Toeplitz and Hermitian structure, eigenvalues against the PSD,
 *  the rank of a harmonic, partitioning, and mean ergodicity. Original models for ENEE 630 Lectures 10–11.
 *  Pure functions, no DOM. Complex numbers are [re, im].
 *
 *  Conventions: r[k] = E[u[n]u*[n−k]], so r[−k] = r[k]*; the tap vector is u[n] = [u[n], u[n−1], …, u[n−M+1]]ᵀ and
 *  R = E[u[n]u[n]ᴴ], so R[i][j] = r[j − i]. Frequency ω in radians/sample, or f = ω/2π in cycles/sample.
 *  A(z) = 1 + a[1]z⁻¹ + …, with x[n] = −Σ a[k]x[n−k] + v[n].
 */
import { createUniform } from './polyphase-engine.js';

export const MAX_M = 32;
const conj = ([a, b]) => [a, -b];
const cabs = ([a, b]) => Math.hypot(a, b);
const expj = t => [Math.cos(t), Math.sin(t)];

// ---------------------------------------------------------------- models

/** Each model: r(k) for k ≥ 0 (complex), psd(ω) for its continuous part, lines (spectral impulses), and a simulator. */
export const PRESETS = {
  whiteMean: { label: 'White noise with a nonzero mean', params: { mu: 0.8, s2: 1.5 } },
  ar1: { label: 'First-order AR', params: { p: 0.65, s2: 1 } },
  ma1: { label: 'MA(1)', params: { b: 0.7, s2: 1 } },
  harmonic: { label: 'One complex harmonic, random amplitude', params: { f0: 0.15, B: 2 } },
  harmonicNoise: { label: 'One harmonic plus white noise', params: { f0: 0.15, B: 2, s2: 0.5 } },
};
export function model(key, params = {}) {
  const P = { ...PRESETS[key]?.params, ...params };
  if (!PRESETS[key]) throw new RangeError(`Unknown model ${key}.`);
  if ('s2' in P && !(P.s2 > 0)) throw new RangeError('The noise variance must be positive.');
  if ('B' in P && !(P.B > 0)) throw new RangeError('E|A|² must be positive.');
  if ('p' in P && !(Math.abs(P.p) < 1)) throw new RangeError('The AR pole must satisfy |p| < 1 for a stationary process.');
  if ('f0' in P && !(P.f0 >= -0.5 && P.f0 <= 0.5)) throw new RangeError('f₀ must lie in [−0.5, 0.5].');
  const w0 = 2 * Math.PI * (P.f0 ?? 0);
  const M = {
    whiteMean: { r: k => [(k === 0 ? P.s2 : 0) + P.mu ** 2, 0], psd: () => P.s2, lines: [{ w: 0, power: P.mu ** 2 }], a: [1] },
    // u[n] = p·u[n−1] + v[n], i.e. a[1] = −p
    ar1: { r: k => [P.s2 * P.p ** k / (1 - P.p ** 2), 0], psd: w => P.s2 / ((1 - P.p * Math.cos(w)) ** 2 + (P.p * Math.sin(w)) ** 2), lines: [], a: [1, -P.p] },
    ma1: { r: k => [k === 0 ? P.s2 * (1 + P.b ** 2) : k === 1 ? P.s2 * P.b : 0, 0], psd: w => P.s2 * ((1 + P.b * Math.cos(w)) ** 2 + (P.b * Math.sin(w)) ** 2), lines: [], a: [1] },
    harmonic: { r: k => { const e = expj(w0 * k); return [P.B * e[0], P.B * e[1]]; }, psd: () => 0, lines: [{ w: w0, power: P.B }], a: [1] },
    harmonicNoise: { r: k => { const e = expj(w0 * k); return [P.B * e[0] + (k === 0 ? P.s2 : 0), P.B * e[1]]; }, psd: () => P.s2, lines: [{ w: w0, power: P.B }], a: [1] },
  }[key];
  const r = k => (k >= 0 ? M.r(k) : conj(M.r(-k)));
  return { key, label: PRESETS[key].label, params: P, r, psd: M.psd, lines: M.lines, w0, complex: key.startsWith('harmonic') };
}

// ---------------------------------------------------------------- the matrix

/** R[i][j] = r[j − i] for the tap vector [u[n], …, u[n−M+1]]. */
export function corrMatrix(mod, M) {
  if (!(Number.isInteger(M) && M >= 1 && M <= MAX_M)) throw new RangeError(`M must be a whole number from 1 to ${MAX_M}.`);
  return Array.from({ length: M }, (_, i) => Array.from({ length: M }, (_, j) => mod.r(j - i)));
}
export function structureChecks(R) {
  const M = R.length; let herm = 0, toep = 0;
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    herm = Math.max(herm, cabs([R[i][j][0] - R[j][i][0], R[i][j][1] + R[j][i][1]]));
    if (i + 1 < M && j + 1 < M) toep = Math.max(toep, cabs([R[i][j][0] - R[i + 1][j + 1][0], R[i][j][1] - R[i + 1][j + 1][1]]));
  }
  return { hermitianError: herm, toeplitzError: toep };
}

/** Eigen-decomposition of a Hermitian matrix through the real symmetric embedding [[Re, −Im], [Im, Re]] and cyclic Jacobi.
 *  Returns eigenvalues ascending with unit eigenvectors (complex). */
export function hermitianEig(R) {
  const M = R.length, n = 2 * M, A = Array.from({ length: n }, () => new Array(n).fill(0)), V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) { const [a, b] = R[i][j]; A[i][j] = a; A[i + M][j + M] = a; A[i][j + M] = -b; A[i + M][j] = b; }
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-26 * Math.max(1, ...A.map((r, i) => r[i] ** 2))) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  const order = [...Array(n).keys()].sort((x, y) => A[x][x] - A[y][y]);
  // every eigenvalue of R appears twice in the embedding; keep one of each pair
  const values = [], vectors = [];
  for (let k = 0; k < n; k += 2) {
    const idx = order[k], v = Array.from({ length: M }, (_, i) => [V[i][idx], V[i + M][idx]]), nv = Math.sqrt(v.reduce((s, z) => s + z[0] ** 2 + z[1] ** 2, 0));
    values.push((A[order[k]][order[k]] + A[order[k + 1]][order[k + 1]]) / 2); vectors.push(v.map(z => [z[0] / nv, z[1] / nv]));
  }
  return { values, vectors };
}
export const steering = (w0, M) => Array.from({ length: M }, (_, m) => expj(-w0 * m));
/** |qᴴe|/(‖q‖‖e‖) ∈ [0, 1]. */
export function alignment(q, e) {
  let re = 0, im = 0, nq = 0, ne = 0;
  for (let i = 0; i < q.length; i++) { re += q[i][0] * e[i][0] + q[i][1] * e[i][1]; im += q[i][0] * e[i][1] - q[i][1] * e[i][0]; nq += q[i][0] ** 2 + q[i][1] ** 2; ne += e[i][0] ** 2 + e[i][1] ** 2; }
  return Math.hypot(re, im) / Math.sqrt(nq * ne);
}
export const numericRank = (values, rel = 1e-9) => { const top = Math.max(...values.map(Math.abs)); return values.filter(v => v > rel * top).length; };

/** Minimum and maximum of the PSD: the continuous part on a fine grid, and +∞ if there is a spectral line. */
export function psdRange(mod, n = 4096) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= n; i++) { const v = mod.psd(-Math.PI + (2 * Math.PI * i) / n); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { min: lo, max: mod.lines.some(l => l.power > 0) ? Infinity : hi, continuousMax: hi };
}
/** Eigenvalues for every size 1..Mmax: the picture of them filling [min P, max P]. */
export const eigenvalueFill = (mod, Mmax) => Array.from({ length: Mmax }, (_, i) => ({ M: i + 1, values: hermitianEig(corrMatrix(mod, i + 1)).values }));

// ---------------------------------------------------------------- partitioning

/** R_{M+1} in two ways: appending the older sample u[n−M] keeps R_M top-left; prepending the newer sample keeps it bottom-right.
 *  The backward-ordered tap vector [u[n−M+1], …, u[n]] has correlation matrix Rᵀ = R*. */
export function partition(mod, M) {
  const R1 = corrMatrix(mod, M + 1), RM = corrMatrix(mod, M), J = R => R.map((row, i) => row.map((_, j) => R[M - 1 - i][M - 1 - j]));
  return { R1, RM, topLeft: R1.slice(0, M).map(r => r.slice(0, M)), bottomRight: R1.slice(1).map(r => r.slice(1)), backward: J(RM), transpose: RM.map((row, i) => row.map((_, j) => RM[j][i])) };
}

// ---------------------------------------------------------------- mean ergodicity

/** Two original real processes with mean 1. Decaying: 1 + Z[n], Z a stationary AR(1) with pole 0.8 and c[k] = 0.8^|k|.
 *  Offset: 1 + A + Z[n], with A ~ N(0, 0.25) drawn once per realization, so c[k] = 0.25 + 0.8^|k|. */
export const ERGODIC = {
  decaying: { label: 'Decaying covariance', c: k => 0.8 ** Math.abs(k), offset: 0 },
  offset: { label: 'Random level plus decaying part', c: k => 0.25 + 0.8 ** Math.abs(k), offset: 0.25 },
};
export function sampleMeanMse(c, N) { let s = c(0); for (let k = 1; k < N; k++) s += 2 * (1 - k / N) * c(k); return s / N; }
export function normals(seed) {
  const u = createUniform(seed >>> 0); let spare = null;
  return () => { if (spare != null) { const s = spare; spare = null; return s; } const a = Math.max(u(), 1e-12), b = u(), r = Math.sqrt(-2 * Math.log(a)); spare = r * Math.sin(2 * Math.PI * b); return r * Math.cos(2 * Math.PI * b); };
}
/** One realization of length N; Z starts in its stationary law (variance 1), so every sample has the same distribution. */
export function realization(kind, N, seed) {
  const g = normals(seed), level = kind === 'offset' ? 0.5 * g() : 0, x = new Array(N);
  let z = g(); const s = Math.sqrt(1 - 0.64);
  for (let n = 0; n < N; n++) { if (n) z = 0.8 * z + s * g(); x[n] = 1 + level + z; }
  return x;
}
export function runningMean(x) { let s = 0; return x.map((v, i) => (s += v) / (i + 1)); }
export function monteCarloMse(kind, N, trials, seed) {
  let acc = 0; for (let t = 0; t < trials; t++) { const x = realization(kind, N, (seed * 1000003 + t) >>> 0), m = x.reduce((a, b) => a + b, 0) / N; acc += (m - 1) ** 2; }
  return acc / trials;
}

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** MA(1) u[n] = v[n] + b v[n−1], var v = s2: r[0], r[1] and the eigenvalues of the 2 × 2 R. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), b = pick(r, [-0.8, -0.4, 0.3, 0.6, 0.9]), s2 = pick(r, [0.5, 2, 3]);
  const r0 = s2 * (1 + b * b), r1 = s2 * b;
  return { b, s2, answers: { r0, r1, lmax: r0 + Math.abs(r1), lmin: r0 - Math.abs(r1) } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `u[n] = v[n] ${P.b < 0 ? '−' : '+'} ${Math.abs(P.b)}·v[n−1], with v white, zero mean and variance ${P.s2}. Take M = 2.`;
export function solutionText(P) {
  const A = P.answers;
  return [`r[0] = σ²(1 + b²) = ${P.s2}·(1 + ${fmt(P.b * P.b, 2)}) = ${fmt(A.r0, 4)}, and r[1] = σ²b = ${fmt(A.r1, 4)}.`,
    `R = [[r[0], r[1]], [r[1], r[0]]] has eigenvectors (1, 1)/√2 and (1, −1)/√2, with eigenvalues r[0] + r[1] and r[0] − r[1].`,
    `So the eigenvalues are ${fmt(A.lmin, 4)} and ${fmt(A.lmax, 4)}; both are ≥ 0, as they must be.`];
}
export function grade(answers, raw) {
  return ['r0', 'r1', 'lmin', 'lmax'].map((k, i) => { const s = String(raw[i]).trim().replace(/−/g, '-'), v = Number(s); return s !== '' && Number.isFinite(v) && Math.abs(v - answers[k]) <= 0.005 * Math.max(1, Math.abs(answers[k])); });
}
export const PRACTICE_FIELDS = [
  { id: 'ans-r0', label: 'r[0]' },
  { id: 'ans-r1', label: 'r[1]' },
  { id: 'ans-lmin', label: 'Smaller eigenvalue' },
  { id: 'ans-lmax', label: 'Larger eigenvalue' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.r0), String(P.answers.r1), String(P.answers.lmin), String(P.answers.lmax)]; }
