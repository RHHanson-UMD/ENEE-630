// Original educational engine for the two-tap FIR Wiener filter lesson. Pure functions only; no DOM.
//
// Model (real data, original parameters):
//   desired   d[n] = α d[n−1] + v[n],  v white, unit variance         (AR(1), sign as in ar-spectral-estimation)
//   channel   u[n] = β u[n−1] + d[n]                                  (first-order all-pole channel)
//   observed  x[n] = u[n] + w[n],      w white, variance σ², independent of v
// Filter      d̂[n] = a₀x[n] + a₁x[n−1],  e[n] = d[n] − d̂[n],  J(a) = E{e²[n]}.
// R = E{x xᵀ} with x = [x[n], x[n−1]]ᵀ (Toeplitz, entries r_x(j − i)); p = E{x d[n]}.
// u is AR(2): u[n] = (α + β)u[n−1] − αβ u[n−2] + v[n], so r_u comes from the Yule–Walker equations.

export const POLE_MAX = 0.9;
export const NOISE_MIN = 0, NOISE_MAX = 2;
export const SIGMA_V2 = 1;

function check({alpha, beta, noise}) {
  for (const [v, name] of [[alpha, 'The signal pole α'], [beta, 'The channel pole β']])
    if (!Number.isFinite(v) || Math.abs(v) > POLE_MAX + 1e-12) throw new RangeError(`${name} must satisfy |·| ≤ ${POLE_MAX}.`);
  if (!Number.isFinite(noise) || noise < NOISE_MIN || noise > NOISE_MAX) throw new RangeError(`The noise variance σ² must lie in [${NOISE_MIN}, ${NOISE_MAX}].`);
}

/** Exact second-order statistics of the model. */
export function model({alpha, beta, noise}) {
  check({alpha, beta, noise});
  const sd2 = SIGMA_V2 / (1 - alpha * alpha);
  // AR(2) Yule–Walker: ρ₁ = a₁/(1 − a₂), ρ₂ = a₁ρ₁ + a₂, r₀ = σ_v²/(1 − a₁ρ₁ − a₂ρ₂).
  const a1 = alpha + beta, a2 = -alpha * beta;
  const rho1 = a1 / (1 - a2), rho2 = a1 * rho1 + a2;
  const ru0 = SIGMA_V2 / (1 - a1 * rho1 - a2 * rho2), ru1 = rho1 * ru0;
  const R = [[ru0 + noise, ru1], [ru1, ru0 + noise]];
  // E{u[n−k]d[n]} = Σ_i β^i r_d[k + i] = σ_d² α^k / (1 − αβ) for k ≥ 0.
  const c = sd2 / (1 - alpha * beta), p = [c, c * alpha];
  const det = R[0][0] * R[1][1] - R[0][1] * R[1][0];
  const aOpt = [(R[1][1] * p[0] - R[0][1] * p[1]) / det, (R[0][0] * p[1] - R[1][0] * p[0]) / det];
  const Jmin = sd2 - (p[0] * aOpt[0] + p[1] * aOpt[1]);
  const lam = [R[0][0] + R[0][1], R[0][0] - R[0][1]];
  return {alpha, beta, noise, sd2, ru: [ru0, ru1], R, p, det, aOpt, Jmin,
    eig: {values: lam, vectors: [[Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]]}};
}

const Ra = (R, a) => [R[0][0] * a[0] + R[0][1] * a[1], R[1][0] * a[0] + R[1][1] * a[1]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1];
function checkA(a) {
  if (!Array.isArray(a) || a.length !== 2 || !a.every(Number.isFinite)) throw new RangeError('The tap vector must have two finite entries.');
}

/** J(a) = σ_d² − 2pᵀa + aᵀRa. */
export function cost(m, a) { checkA(a); return m.sd2 - 2 * dot(m.p, a) + dot(a, Ra(m.R, a)); }

/** E{e[n] x[n−k]} = p_k − (Ra)_k, k = 0, 1. Zero exactly at the optimum. */
export function orthogonality(m, a) { checkA(a); const r = Ra(m.R, a); return [m.p[0] - r[0], m.p[1] - r[1]]; }

/** Var(d̂) = aᵀRa (zero mean). */
export function outputPower(m, a) { checkA(a); return dot(a, Ra(m.R, a)); }

/** The level set J = level as a closed polygon around a_o (empty when level < J_min). */
export function contour(m, level, points = 120) {
  const extra = level - m.Jmin;
  if (!(extra > 0)) return [];
  const [l1, l2] = m.eig.values, [v1, v2] = m.eig.vectors, s1 = Math.sqrt(extra / l1), s2 = Math.sqrt(extra / l2);
  return Array.from({length: points + 1}, (_, i) => {
    const t = 2 * Math.PI * i / points, c = s1 * Math.cos(t), s = s2 * Math.sin(t);
    return [m.aOpt[0] + c * v1[0] + s * v2[0], m.aOpt[1] + c * v1[1] + s * v2[1]];
  });
}

/** Seeded generator: mulberry32 uniforms and Box–Muller normals. */
export function normals(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a whole number from 0 to 4294967295.');
  let s = seed >>> 0, spare = null;
  const uni = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  return () => {
    if (spare != null) { const v = spare; spare = null; return v; }
    const r = Math.sqrt(-2 * Math.log(uni())), th = 2 * Math.PI * uni();
    spare = r * Math.sin(th); return r * Math.cos(th);
  };
}

export const BURN_IN = 2000;
/** One seeded record of (d, x), length N, after a burn-in that scales start-up transients below 0.9^2000. */
export function simulate(m, N, seed) {
  if (!Number.isInteger(N) || N < 10 || N > 200000) throw new RangeError('N must be an integer from 10 to 200000.');
  const g = normals(seed), sw = Math.sqrt(m.noise), d = new Float64Array(N), x = new Float64Array(N);
  let dp = 0, up = 0;
  for (let n = -BURN_IN; n < N; n++) {
    const dn = m.alpha * dp + g(), un = m.beta * up + dn, wn = sw * g();
    if (n >= 0) { d[n] = dn; x[n] = un + wn; }
    dp = dn; up = un;
  }
  return {d, x};
}

/** Monte-Carlo estimates of E{e x[n−k]} and J for taps a, with standard errors from the sample. */
export function monteCarlo(m, a, {N = 20000, seed = 1} = {}) {
  checkA(a);
  const {d, x} = simulate(m, N, seed);
  const sums = [0, 0], sq = [0, 0];
  let J = 0, count = 0;
  for (let n = 1; n < N; n++) {
    const e = d[n] - a[0] * x[n] - a[1] * x[n - 1], q0 = e * x[n], q1 = e * x[n - 1];
    sums[0] += q0; sums[1] += q1; sq[0] += q0 * q0; sq[1] += q1 * q1; J += e * e; count++;
  }
  const mean = sums.map(s => s / count);
  // Naive standard errors treat the products as uncorrelated; they understate the error for strongly
  // correlated data and are labelled as rough on the page.
  const se = sq.map((s, k) => Math.sqrt(Math.max(s / count - mean[k] ** 2, 0) / count));
  return {N: count, orth: mean, se, J: J / count};
}

/** Practice: R = [[r0, r1], [r1, r0]], p, σ_d² with integers; find a_o and J_min. */
export function practiceProblem(seed) {
  const g = normals(seed), pick = (lo, hi) => lo + Math.min(hi - lo, Math.floor((0.5 + 0.5 * Math.tanh(g())) * (hi - lo + 1)));
  const r0 = pick(2, 5);
  let r1 = pick(-(r0 - 1), r0 - 1); if (r1 === 0) r1 = 1;
  let p0 = pick(-3, 3), p1 = pick(-3, 3); if (p0 === 0 && p1 === 0) p0 = 2;
  const det = r0 * r0 - r1 * r1, a = [(r0 * p0 - r1 * p1) / det, (r0 * p1 - r1 * p0) / det];
  const explained = p0 * a[0] + p1 * a[1], sd2 = Math.ceil(explained) + pick(1, 3);
  const Jmin = sd2 - explained;
  return {R: [[r0, r1], [r1, r0]], p: [p0, p1], sd2, det, aOpt: a, Jmin, answers: {a0: a[0], a1: a[1], Jmin}};
}

// ---- Practice: prompt, solution and grading (plain text, no DOM) ----
const minus = s => s.replace(/-/g, '−');
const fmt = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
/** A number or a fraction such as 7/24, with either minus sign; null if it does not parse. */
function parseAnswer(s) {
  const t = s.trim().replace(/−/g, '-'), m = t.match(/^(-?\d+(?:\.\d*)?|-?\.\d+)\s*\/\s*(-?\d+(?:\.\d*)?)$/);
  const v = m ? Number(m[1]) / Number(m[2]) : t === '' ? NaN : Number(t);
  return Number.isFinite(v) ? v : null;
}
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(P) {
  const [[r0, r1]] = P.R;
  return `R = ${minus(`[[${r0}, ${r1}], [${r1}, ${r0}]]`)}, p = ${minus(`[${P.p.join(', ')}]`)} and σ_d² = ${P.sd2}. Find the Wiener taps and J_min. Answers within 0.5% are accepted, and fractions such as 7/24 are fine.`;
}
/** The solution steps the page shows. */
export function solutionText(P) {
  const q = v => (v < 0 ? `(${v})` : String(v)), [[r0, r1]] = P.R, [p0, p1] = P.p.map(q), d = P.det;
  return [minus(`det R = ${r0}² − ${q(r1)}² = ${d};  a₀ = (${r0}·${p0} − ${q(r1)}·${p1})/${d} ≈ ${fmt(P.aOpt[0])},  a₁ = (${r0}·${p1} − ${q(r1)}·${p0})/${d} ≈ ${fmt(P.aOpt[1])}`),
    minus(`J_min = σ_d² − p₀a₀ − p₁a₁ = ${P.sd2} − ${fmt(P.sd2 - P.Jmin)} ≈ ${fmt(P.Jmin)}`)];
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'ans-a0', label: 'a₀'},
  {id: 'ans-a1', label: 'a₁'},
  {id: 'ans-j', label: 'J_min'},
];
/** One boolean per field: within 0.5% (relative, floor 1e-3); decimals or fractions. */
export function grade(answers, raw) {
  return [answers.a0, answers.a1, answers.Jmin].map((v, i) => {
    const g = parseAnswer(String(raw[i] ?? ''));
    return g != null && Math.abs(g - v) <= 0.005 * Math.max(Math.abs(v), 1e-3);
  });
}
/** Raw answers that grade as fully correct. */
export function answerKey(P) { return [P.answers.a0, P.answers.a1, P.answers.Jmin].map(String); }
