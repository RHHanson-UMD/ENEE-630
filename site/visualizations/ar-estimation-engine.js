// Original educational engine: parametric (AR) spectral estimation from one record.
// Pure and deterministic; no DOM access. Issue #45.
//
// Convention (this page and the shared AR test processes in spectral-core.js):
//   x[n] = Σ_{k=1}^{p} a_k x[n−k] + w[n],  w white Gaussian with variance σ²,  real data,
//   P(f) = σ² / |1 − Σ_k a_k e^{−j2πfk}|²,  f in cycles/sample.
// The page itself shows the minus-sign convention x[n] = −Σ a_{p,k} x[n−k] + w[n], A(z) = 1 + Σ a_{p,k} z^{−k},
// so a_{p,k} = −a_k: the controller negates displayed coefficients, and the practice answers below are in that sign.
// Biased ACF r̂[k] = (1/N) Σ_{n=0}^{N−k−1} x[n+k]x[n].
// Fits:
//   Yule–Walker: solve R̂_p a = r̂_p with the Levinson–Durbin recursion (levinson-engine.js); σ̂² = P_p.
//   Forward least squares: rows n = p..N−1 of x[n] ≈ Σ a_k x[n−k]; σ̂² = ‖residual‖²/(N − p).
// Order criteria, using the forward-LS σ̂²:
//   FPE(p) = N/(N − 2p)·σ̂²,  AIC(p) ≈ N ln σ̂² + 2p,  MDL(p) ≈ N ln σ̂² + p ln N.
import {seededUniform} from './periodogram-engine.js';
import {levinson, filterZeros} from './levinson-engine.js';
import {toeplitz, symmetricEigenvalues} from './acf-engine.js';
import {arAcf, arPsd, fftReal, COURSE_AR2, COURSE_AR4} from './spectral-core.js';

export const MAX_ORDER = 12;
export const LENGTHS = Object.freeze([64, 128, 256, 512, 1024]);
export const METHODS = Object.freeze(['yw', 'ls']);
export const CRITERIA = Object.freeze(['fpe', 'aic', 'mdl']);
/** Burn-in before the record starts. The slowest pole of every model here has modulus below 0.99, so the
 *  start-up transient is scaled by less than 0.99^4000 < 10⁻¹⁷ (tested). */
export const BURN_IN = 4000;
const MA_THETA = 0.9;

/** Processes: white noise and standard AR(2)/AR(4) test processes, and an MA(1) process,
 *  which no finite AR order represents exactly (an original mismatch case). σ² = 1 throughout. */
export const PROCESSES = Object.freeze({
  white: Object.freeze({label: 'White noise (test process A)', kind: 'ar', a: Object.freeze([]), sigma2: 1, order: 0}),
  ar2: Object.freeze({label: 'AR(2), test process B', kind: 'ar', a: COURSE_AR2, sigma2: 1, order: 2}),
  ar4: Object.freeze({label: 'AR(4), test process C', kind: 'ar', a: COURSE_AR4, sigma2: 1, order: 4}),
  ma1: Object.freeze({label: `MA(1), x[n] = w[n] + ${MA_THETA}w[n−1] (not AR)`, kind: 'ma', theta: MA_THETA, sigma2: 1, order: null}),
});

const isNum = v => typeof v === 'number' && Number.isFinite(v);
function proc(name) {
  const p = PROCESSES[name];
  if (!p) throw new RangeError(`Unknown process "${name}".`);
  return p;
}
function checkSeed(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be an unsigned 32-bit integer.');
}
function checkOrder(p, N) {
  if (!Number.isInteger(p) || p < 1 || p > MAX_ORDER) throw new RangeError(`Order must be an integer from 1 to ${MAX_ORDER}.`);
  if (N !== undefined && 2 * p >= N) throw new RangeError('Need N > 2p (the FPE denominator N − 2p must be positive).');
}
function checkRecord(x) {
  if (!(Array.isArray(x) || x instanceof Float64Array) || x.length < 4 || x.length > 4096 || !Array.prototype.every.call(x, isNum)) {
    throw new RangeError('The record must hold 4 to 4096 finite numbers.');
  }
}

/** True autocorrelation r[0..maxLag]. */
export function trueAcf(name, maxLag) {
  const p = proc(name);
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new RangeError('maxLag must be a nonnegative integer.');
  if (p.kind === 'ar') return arAcf(p.a, p.sigma2, maxLag);
  const r = new Float64Array(maxLag + 1);
  r[0] = p.sigma2 * (1 + p.theta * p.theta);
  if (maxLag >= 1) r[1] = p.sigma2 * p.theta;
  return r;
}
/** True PSD at frequency f. */
export function truePsd(name, f) {
  const p = proc(name);
  if (!isNum(f)) throw new RangeError('Frequency must be finite.');
  if (p.kind === 'ar') return arPsd(p.a, p.sigma2, f);
  return p.sigma2 * (1 + p.theta * p.theta + 2 * p.theta * Math.cos(2 * Math.PI * f));
}

/** One record x[0..N−1] with Gaussian innovations (Box–Muller on the seeded uniform generator). */
export function simulate(name, N, seed) {
  const p = proc(name); checkSeed(seed);
  if (!Number.isInteger(N) || N < 4 || N > 4096) throw new RangeError('N must be an integer from 4 to 4096.');
  const u = seededUniform(seed), s = Math.sqrt(p.sigma2);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(u(), Number.MIN_VALUE))) * Math.cos(2 * Math.PI * u());
  if (p.kind === 'ma') {
    let prev = s * gauss();
    return Float64Array.from({length: N}, () => { const w = s * gauss(), v = w + p.theta * prev; prev = w; return v; });
  }
  const q = p.a.length, burn = q ? BURN_IN : 0, x = new Float64Array(burn + N);
  for (let n = 0; n < x.length; n++) { let v = s * gauss(); for (let i = 0; i < q && i < n; i++) v += p.a[i] * x[n - i - 1]; x[n] = v; }
  return x.slice(burn);
}

/** Biased autocorrelation estimate r̂[0..maxLag]. */
export function biasedAcf(x, maxLag) {
  checkRecord(x);
  const N = x.length;
  if (!Number.isInteger(maxLag) || maxLag < 0 || maxLag > N - 1) throw new RangeError('maxLag must be an integer from 0 to N − 1.');
  return Array.from({length: maxLag + 1}, (_, k) => { let s = 0; for (let n = 0; n < N - k; n++) s += x[n + k] * x[n]; return s / N; });
}

/** Yule–Walker fit of order p from an autocorrelation r[0..p] (estimated or exact). */
export function yuleWalkerFromAcf(r, p) {
  checkOrder(p);
  const L = levinson(Array.from(r.slice(0, p + 1)), p);
  const last = L.orders[L.orders.length - 1];
  if (L.status !== 'valid' || last.m !== p) throw new RangeError(`The autocorrelation is not positive definite up to order ${p} (${L.status}).`);
  return {a: last.a.slice(1).map(v => -v), sigma2: last.P, reflection: L.orders.slice(1).map(o => o.Gamma)};
}
export function yuleWalker(x, p) { checkOrder(p, x.length); return yuleWalkerFromAcf(biasedAcf(x, p), p); }

/** Solve the symmetric system A z = b by Gaussian elimination with partial pivoting. */
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  const scale = Math.max(...A.flat().map(Math.abs)) || 1;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) <= 1e-13 * scale) throw new RangeError('The least-squares normal equations are numerically singular.');
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) { const m = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= m * M[c][j]; }
  }
  const z = new Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * z[j]; z[i] = s / M[i][i]; }
  return z;
}

/** Forward least-squares fit of order p: minimise Σ_{n=p}^{N−1} (x[n] − Σ a_k x[n−k])². */
export function forwardLS(x, p) {
  checkRecord(x); checkOrder(p, x.length);
  const N = x.length, G = Array.from({length: p}, () => new Array(p).fill(0)), g = new Array(p).fill(0);
  for (let n = p; n < N; n++) for (let i = 0; i < p; i++) {
    g[i] += x[n - i - 1] * x[n];
    for (let j = 0; j < p; j++) G[i][j] += x[n - i - 1] * x[n - j - 1];
  }
  const a = solve(G, g);
  return {a, sigma2: residualPower(x, a) / (N - p)};
}
/** Σ_{n=p}^{N−1} e[n]², e[n] = x[n] − Σ a_k x[n−k]. */
export function residualPower(x, a) {
  let s = 0;
  for (let n = a.length; n < x.length; n++) { let e = x[n]; a.forEach((ak, i) => { e -= ak * x[n - i - 1]; }); s += e * e; }
  return s;
}

/** AR spectral estimate σ̂²/|1 − Σ â_k e^{−j2πfk}|² (same formula as the true AR PSD). */
export const arSpectrum = (fit, f) => arPsd(fit.a, fit.sigma2, f);

/** Poles of 1/A(z), A(z) = 1 − Σ a_k z^{−k}, as {re, im, mag}; the fit is stable when every |pole| < 1. */
export function poles(a) { return filterZeros([1, ...a.map(v => -v)]); }
export function poleModuli(a) { return poles(a).map(z => z.mag).sort((u, v) => v - u); }

/** Condition number λ_max/λ_min of the p×p Toeplitz matrix of r (Jacobi eigenvalues, acf-engine.js).
 *  For an exact ACF it is at most max P(f)/min P(f): every eigenvalue lies in [min P, max P]. */
export function conditionNumber(r, p) {
  const ev = symmetricEigenvalues(toeplitz(Array.from(r.slice(0, p)), p));
  return ev[ev.length - 1] / ev[0];
}

/** Yule–Walker practice: r̂ = [r0, r1, r2] from small integers; answers by the 2×2 closed form
 *  a₁ = r₁(r₀ − r₂)/(r₀² − r₁²), a₂ = (r₀r₂ − r₁²)/(r₀² − r₁²), σ² = r₀ − a₁r₁ − a₂r₂. */
export function practiceProblem(seed) {
  checkSeed(seed);
  const u = seededUniform(seed), pick = k => Math.floor(u() * k);
  for (;;) {
    const r0 = 10, r1 = pick(15) - 7, r2 = pick(15) - 7, d = r0 * r0 - r1 * r1;
    // Positive definiteness of the 3×3 Toeplitz matrix: |r1| < r0 and det = (r0 − r2)(r0² + r0r2 − 2r1²) > 0.
    if (r1 === 0 || d <= 0 || !((r0 - r2) * (r0 * r0 + r0 * r2 - 2 * r1 * r1) > 0)) continue;
    const a1 = r1 * (r0 - r2) / d, a2 = (r0 * r2 - r1 * r1) / d;
    const sigma2 = r0 - a1 * r1 - a2 * r2;
    // a1, a2: internal plus-sign coefficients; answers: the page's sign, A(z) = 1 + a₁z⁻¹ + a₂z⁻².
    return {r: [r0, r1, r2], a1, a2, sigma2, answers: {a1: -a1, a2: -a2, sigma2}};
  }
}

/** Order-selection criteria for p = 1..maxOrder from forward-LS fits. */
export function orderCriteria(x, maxOrder) {
  checkRecord(x); checkOrder(maxOrder, x.length);
  const N = x.length, rows = [];
  for (let p = 1; p <= maxOrder; p++) {
    const {sigma2} = forwardLS(x, p);
    rows.push({p, sigma2, fpe: N / (N - 2 * p) * sigma2, aic: N * Math.log(sigma2) + 2 * p, mdl: N * Math.log(sigma2) + p * Math.log(N)});
  }
  const best = Object.fromEntries(CRITERIA.map(c => [c, rows.reduce((b, r) => (r[c] < b[c] ? r : b)).p]));
  return {rows, best};
}

/** Periodogram |Σ x[n]e^{−j2πfn}|²/N on the grid f = j/M, j = 0..M/2, by a zero-padded FFT (M = 4·2^⌈log₂N⌉). */
export function periodogram(x) {
  checkRecord(x);
  const N = x.length, M = 4 * 2 ** Math.ceil(Math.log2(N)), buf = new Float64Array(M);
  buf.set(x);
  const {re, im} = fftReal(buf);
  return Array.from({length: M / 2 + 1}, (_, j) => ({f: j / M, value: (re[j] ** 2 + im[j] ** 2) / N}));
}

/** Mean absolute log-spectral error in dB on a uniform grid of [0, ½] (G + 1 points). */
export function spectralErrorDb(fit, name, G = 512) {
  let s = 0;
  for (let j = 0; j <= G; j++) { const f = j / (2 * G); s += Math.abs(10 * Math.log10(arSpectrum(fit, f) / truePsd(name, f))); }
  return s / (G + 1);
}

/** Everything the page needs for one record. */
export function analyze({name, N, p, seed, maxOrder = MAX_ORDER}) {
  if (!LENGTHS.includes(N)) throw new RangeError(`N must be one of ${LENGTHS.join(', ')}.`);
  checkOrder(p, N); checkOrder(maxOrder, N);
  const x = simulate(name, N, seed);
  const fits = {yw: yuleWalker(x, p), ls: forwardLS(x, p)};
  for (const m of METHODS) { fits[m].poles = poleModuli(fits[m].a); fits[m].stable = fits[m].poles.every(v => v < 1); fits[m].errorDb = spectralErrorDb(fits[m], name); }
  return {x, fits, kappa: conditionNumber(biasedAcf(x, p), p), criteria: orderCriteria(x, maxOrder), periodogram: periodogram(x), process: proc(name)};
}

/** Seeded Monte Carlo: how often each criterion selects each order, over `trials` independent records. */
export function selectionFrequencies({name, N, trials, seed, maxOrder = MAX_ORDER}) {
  if (!Number.isInteger(trials) || trials < 1 || trials > 500) throw new RangeError('Trials must be an integer from 1 to 500.');
  checkSeed(seed);
  const counts = Object.fromEntries(CRITERIA.map(c => [c, new Array(maxOrder + 1).fill(0)]));
  for (let t = 0; t < trials; t++) {
    const {best} = orderCriteria(simulate(name, N, (seed + Math.imul(t + 1, 2654435761)) >>> 0), maxOrder);
    for (const c of CRITERIA) counts[c][best[c]]++;
  }
  return {counts, trials};
}

// ---- Practice interface ----
// The lesson page and the review page render, solve and grade the practice problem through these functions.
// grade(answers, raw) takes raw input/select values in PRACTICE_FIELDS order; answerKey(P) gives values that grade as correct.

/** Answer controls of the practice form, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'ans-a1', label: 'â₁'},
  {id: 'ans-a2', label: 'â₂'},
  {id: 'ans-s2', label: 'σ̂²'},
];

const minusP = s => s.replace(/^-/, '−');
const fmtP = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minusP((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));

/** A typed answer: a decimal or a fraction such as 17/48 (a Unicode minus is accepted); null if it is not a finite number. */
export function parseAnswer(s) {
  const t = s.trim().replace(/−/g, '-'), m = t.match(/^(-?\d+(?:\.\d*)?|-?\.\d+)\s*\/\s*(-?\d+(?:\.\d*)?)$/);
  const v = m ? Number(m[1]) / Number(m[2]) : t === '' ? NaN : Number(t);
  return Number.isFinite(v) ? v : null;
}

/** The biased ACF shown in the problem statement. */
export function problemText(P) { return `[${P.r.map(v => minusP(String(v))).join(', ')}]`; }

/** Worked solution, one string per displayed step. */
export function solutionText(P) {
  const [r0, r1, r2] = P.r, d = r0 * r0 - r1 * r1, A = P.answers;
  return [
    `r₀² − r₁² = ${d};  a₁ = −r₁(r₀ − r₂)/(r₀² − r₁²) = ${minusP(String(-r1))}·${r0 - r2}/${d} ≈ ${fmtP(A.a1)};  a₂ = (r₁² − r₀r₂)/(r₀² − r₁²) = (${r1 * r1} − ${r0 * r2 < 0 ? `(−${-r0 * r2})` : r0 * r2})/${d} ≈ ${fmtP(A.a2)}`,
    `σ̂² = r₀ + a₁r₁ + a₂r₂ ≈ ${fmtP(A.sigma2)}`];
}

/** Each answer is accepted within 0.5% relative error. */
export function grade(answers, raw) {
  return [answers.a1, answers.a2, answers.sigma2].map((v, i) => { const g = parseAnswer(String(raw[i] ?? '')); return g != null && Math.abs(g - v) <= 0.005 * Math.max(Math.abs(v), 1e-9); });
}

export function answerKey(P) { const A = P.answers; return [A.a1, A.a2, A.sigma2].map(String); }
