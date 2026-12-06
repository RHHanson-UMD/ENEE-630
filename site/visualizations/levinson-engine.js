// Original educational engine: the Levinson–Durbin recursion for forward linear prediction.
//
// Conventions (real-valued data here, so conjugates are the identity):
//   r[k] = E{u[n] u*[n−k]} = r[−k]*;  the predictor û[n] = Σ_{k=1}^{m} c_k* u[n−k] solves R_m c = r_m,
//   r_m = [r[1], …, r[m]]ᵀ (the general complex form is r(−1), …, r(−m); equal for real data), P_m = r[0] − r_mᵀc.
//   The prediction-error filter is a_m = [1, −c_1, …, −c_m], and R_{m+1} a_m = [P_m, 0, …, 0]ᵀ.
//   Recursion: Δ_{m−1} = Σ_{k=0}^{m−1} a_{m−1}[k] r[m−k],  Γ_m = −Δ_{m−1}/P_{m−1},
//              a_m = [a_{m−1}; 0] + Γ_m [0; a_{m−1}^{B*}],  P_m = (1 − |Γ_m|²) P_{m−1}.
// For complex data the reversed vector is also conjugated and 1 − |Γ_m|² replaces 1 − Γ_m².
// No DOM access; every function is deterministic given its arguments.
import {toeplitz, symmetricEigenvalues, acfEstimate, trueAcf, parseSequence} from './acf-engine.js';

export const MAX_ORDER = 12;
/** An order is "singular" when |1 − Γ_m²| ≤ SINGULAR_TOL, an indicator of numerical singularity that also catches
 *  sufficiently near-singular positive-definite or indefinite data. */
export const SINGULAR_TOL = 1e-10;

const isNum = v => typeof v === 'number' && Number.isFinite(v);

function checkSequence(r, M) {
  if (!Array.isArray(r) || r.length < 2 || r.some(v => !isNum(v))) throw new RangeError('The autocorrelation must be a list of at least two finite numbers.');
  if (!Number.isInteger(M) || M < 1 || M > MAX_ORDER || M > r.length - 1) throw new RangeError(`Order must be an integer from 1 to min(${MAX_ORDER}, number of lags − 1).`);
}

/** Run the recursion to order M. Returns every order's Δ, Γ, P and a, plus an overall status:
 *  'valid' (R_{M+1} positive definite), 'singular' (numerical pivot cutoff, recursion stops),
 *  'invalid' (some |Γ_m| > 1, or r[0] < 0, or r[0] = 0 with a nonzero lag) or 'zero' (r ≡ 0). */
export function levinson(r, M) {
  checkSequence(r, M);
  const scale = Math.max(...r.map(Math.abs));
  const base = {M, orders: [{m: 0, a: [1], P: r[0], Gamma: null, Delta: null, kind: 'start'}], firstBad: null};
  if (r[0] < 0) return {...base, status: 'invalid', reason: 'r[0] < 0: a variance cannot be negative.'};
  if (r[0] === 0) return scale === 0
    ? {...base, status: 'zero', reason: 'r ≡ 0: the process is 0 almost surely; there is nothing to predict and P₀ = 0.'}
    : {...base, status: 'invalid', reason: 'r[0] = 0 but some r[k] ≠ 0, so |r[k]| > r[0]: impossible for an autocorrelation.'};
  let a = [1], P = r[0], status = 'valid', firstBad = null;
  for (let m = 1; m <= M; m++) {
    let Delta = 0;
    for (let k = 0; k < m; k++) Delta += a[k] * r[m - k];
    const Gamma = -Delta / P;
    const next = a.concat([0]);
    for (let k = 1; k <= m; k++) next[k] += Gamma * a[m - k];
    const oneMinus = 1 - Gamma * Gamma, Pn = P * oneMinus;
    const kind = Math.abs(oneMinus) <= SINGULAR_TOL ? 'singular' : oneMinus < 0 ? 'outside' : 'inside';
    base.orders.push({m, Delta, Gamma, P: Pn, a: next, kind});
    a = next; P = Pn;
    if (status === 'valid' && kind === 'outside') { status = 'invalid'; firstBad = m; }
    if (kind === 'singular') { if (status === 'valid') { status = 'singular'; firstBad = m; } break; }
  }
  const out = {...base, status, firstBad};
  if (status === 'singular') {
    // For an exactly singular PSD block, later lags must satisfy r[k] = Σ c_j r[k−j].
    const c = a.slice(1).map(v => -v), m = c.length, bad = [];
    for (let k = m + 1; k <= M; k++) {
      const pred = c.reduce((s, cj, j) => s + cj * r[k - 1 - j], 0);
      if (Math.abs(pred - r[k]) > 1e-9 * scale) bad.push({k, given: r[k], continuation: pred});
    }
    out.continuation = {checked: M - m, mismatches: bad};
    if (bad.length && toeplitzEigenvalues(r.slice(0, M + 1).map(v => v / scale), M + 1)[0] < -SINGULAR_TOL) {
      out.status = 'invalid';
      out.reason = `The later lags differ from the exact singular continuation at r[${bad[0].k}], and the full Toeplitz matrix has a materially negative eigenvalue.`;
    }
  }
  return out;
}

/** Independent solve of R_m c = r_m by Gaussian elimination with partial pivoting (not the recursion).
 *  Returns null when a pivot falls below 1e-13 of the matrix scale (numerically singular). */
export function directSolve(r, m) {
  checkSequence(r, m);
  const A = toeplitz(r, m).map((row, i) => [...row, r[i + 1]]), scale = Math.max(...r.slice(0, m + 1).map(Math.abs)) || 1;
  for (let col = 0; col < m; col++) {
    let piv = col;
    for (let i = col + 1; i < m; i++) if (Math.abs(A[i][col]) > Math.abs(A[piv][col])) piv = i;
    if (Math.abs(A[piv][col]) <= 1e-13 * scale) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let i = col + 1; i < m; i++) { const f = A[i][col] / A[col][col]; for (let j = col; j <= m; j++) A[i][j] -= f * A[col][j]; }
  }
  const c = Array(m).fill(0);
  for (let i = m - 1; i >= 0; i--) { let s = A[i][m]; for (let j = i + 1; j < m; j++) s -= A[i][j] * c[j]; c[i] = s / A[i][i]; }
  return {c, P: r[0] - c.reduce((s, ck, k) => s + ck * r[k + 1], 0)};
}

/** Determinant by LU with partial pivoting. */
export function determinant(A) {
  const n = A.length, U = A.map(row => row.slice());
  let det = 1;
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let i = col + 1; i < n; i++) if (Math.abs(U[i][col]) > Math.abs(U[piv][col])) piv = i;
    if (U[piv][col] === 0) return 0;
    if (piv !== col) { [U[col], U[piv]] = [U[piv], U[col]]; det = -det; }
    det *= U[col][col];
    for (let i = col + 1; i < n; i++) { const f = U[i][col] / U[col][col]; for (let j = col; j < n; j++) U[i][j] -= f * U[col][j]; }
  }
  return det;
}

/** Compare every computed order with the direct solve and with det R_{m+1} = P_0 P_1 ⋯ P_m. */
export function compareDirect(r, result) {
  return result.orders.slice(1).map(o => {
    const d = directSolve(r, o.m), cLD = o.a.slice(1).map(v => -v);
    const prod = result.orders.slice(0, o.m + 1).reduce((s, q) => s * q.P, 1), det = determinant(toeplitz(r, o.m + 1));
    const cScale = Math.max(1, ...cLD.map(Math.abs));
    return {
      m: o.m, direct: d, coefDiff: d ? Math.max(...d.c.map((v, i) => Math.abs(v - cLD[i]))) / cScale : null,
      powerDiff: d ? Math.abs(d.P - o.P) / Math.max(Math.abs(r[0]), 1e-300) : null,
      det, detProduct: prod, detDiff: Math.abs(det - prod) / Math.max(Math.abs(r[0]) ** (o.m + 1), 1e-300),
    };
  });
}

/** Eigenvalues (ascending) of the (n×n) Toeplitz matrix, by Jacobi rotations (acf-engine). */
export function toeplitzEigenvalues(r, n) { return symmetricEigenvalues(toeplitz(r, n)); }

/** Roots of A_m(z) = Σ a_k z^{−k}, i.e. of z^m + a_1 z^{m−1} + … + a_m, by Durand–Kerner iteration. */
export function filterZeros(a) {
  const m = a.length - 1;
  if (m < 1) return [];
  const mul = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
  const div = (p, q) => { const d = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; };
  const evalP = z => a.reduce((acc, ak) => { const t = mul(acc, z); return [t[0] + ak, t[1]]; }, [0, 0]);
  const R = 1 + Math.max(...a.slice(1).map(Math.abs));
  let z = Array.from({length: m}, (_, k) => [R * 0.9 * Math.cos(2 * Math.PI * k / m + 0.4), R * 0.9 * Math.sin(2 * Math.PI * k / m + 0.4)]);
  for (let it = 0; it < 500; it++) {
    let move = 0;
    z = z.map((zi, i) => {
      let den = [1, 0];
      z.forEach((zj, j) => { if (j !== i) den = mul(den, [zi[0] - zj[0], zi[1] - zj[1]]); });
      const step = div(evalP(zi), den), nz = [zi[0] - step[0], zi[1] - step[1]];
      move = Math.max(move, Math.hypot(step[0], step[1]));
      return nz;
    });
    if (move < 1e-14 * R) break;
  }
  return z.map(([re, im]) => ({re, im: Math.abs(im) < 1e-12 ? 0 : im, mag: Math.hypot(re, im)}));
}

/** The same reflection coefficient in the conventions a reader may meet (real data). */
export function signConventions(Gamma) {
  return {predictionError: Gamma, lastPredictor: -Gamma, partialCorrelation: -Gamma};
}

/** Partial correlation of u[n] and u[n−m] given u[n−1], …, u[n−m+1], computed from the (m+1)×(m+1)
 *  Toeplitz covariance by a Schur complement — an independent route to −Γ_m. */
export function partialCorrelation(r, m) {
  const R = toeplitz(r, m + 1), idxIn = Array.from({length: m - 1}, (_, i) => i + 1), ends = [0, m];
  const sub = (rows, cols) => rows.map(i => cols.map(j => R[i][j]));
  let S = sub(ends, ends);
  if (idxIn.length) {
    const B = sub(ends, idxIn), C = sub(idxIn, idxIn);
    // S −= B C⁻¹ Bᵀ, solving C X = Bᵀ column by column.
    const X = [0, 1].map(e => { const sol = solveSym(C, B[e]); return sol; });
    S = [[S[0][0] - dot(B[0], X[0]), S[0][1] - dot(B[0], X[1])], [S[1][0] - dot(B[1], X[0]), S[1][1] - dot(B[1], X[1])]];
  }
  return S[0][1] / Math.sqrt(S[0][0] * S[1][1]);
}
const dot = (p, q) => p.reduce((s, v, i) => s + v * q[i], 0);
function solveSym(A, b) {
  const n = A.length, M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col; for (let i = col + 1; i < n; i++) if (Math.abs(M[i][col]) > Math.abs(M[piv][col])) piv = i;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let i = col + 1; i < n; i++) { const f = M[i][col] / M[col][col]; for (let j = col; j <= n; j++) M[i][j] -= f * M[col][j]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

// ---- Sequences ----
export const SOURCES = ['ar1', 'ar2', 'ma1', 'sinusoid', 'record', 'custom'];
const inRange = (v, lo, hi, name) => { if (!isNum(v) || v < lo || v > hi) throw new RangeError(`${name} must be in [${lo}, ${hi}].`); return v; };

/** AR(2) u[n] = c1 u[n−1] + c2 u[n−2] + v[n], var v = 1, poles ρe^{±j2πf}: closed-form r[0], r[1], then the recursion. */
export function ar2Acf(rho, f, L) {
  const c1 = 2 * rho * Math.cos(2 * Math.PI * f), c2 = -rho * rho;
  const r = [(1 - c2) / ((1 + c2) * ((1 - c2) ** 2 - c1 * c1))];
  r.push(c1 * r[0] / (1 - c2));
  for (let k = 2; k <= L; k++) r.push(c1 * r[k - 1] + c2 * r[k - 2]);
  return {r: r.slice(0, L + 1), c1, c2};
}

/** Build r[0..L] for a source. Returns {r, label, note}. */
export function makeSequence(spec = {}, L = MAX_ORDER) {
  const kind = spec.kind ?? 'ar1';
  if (kind === 'ar1') {
    const rho = inRange(spec.rho ?? 0.8, -0.95, 0.95, 'ρ');
    return {r: Array.from({length: L + 1}, (_, k) => trueAcf({kind: 'ar1', a: rho, sigma2: 1}, k)), label: `AR(1), u[n] = ${rho}·u[n−1] + v[n], var v = 1`};
  }
  if (kind === 'ar2') {
    const rho = inRange(spec.rho ?? 0.9, 0, 0.98, 'pole radius'), f = inRange(spec.f ?? 0.15, 0, 0.5, 'pole frequency');
    const {r, c1, c2} = ar2Acf(rho, f, L);
    return {r, label: `AR(2), u[n] = ${c1.toFixed(4)}·u[n−1] + ${c2.toFixed(4)}·u[n−2] + v[n], var v = 1`, c: [c1, c2]};
  }
  if (kind === 'ma1') {
    const th = inRange(spec.theta ?? 0.8, -1.5, 1.5, 'θ');
    return {r: Array.from({length: L + 1}, (_, k) => (k === 0 ? 1 + th * th : k === 1 ? th : 0)), label: `MA(1), u[n] = v[n] + ${th}·v[n−1], var v = 1`};
  }
  if (kind === 'sinusoid') {
    const f0 = inRange(spec.f0 ?? 0.1, 0, 0.5, 'f₀'), s2 = inRange(spec.noise ?? 0, 0, 1, 'noise variance');
    return {r: Array.from({length: L + 1}, (_, k) => trueAcf({kind: 'harmonic', amp: Math.SQRT2, f0, sigma2: s2}, k)), label: `√2·cos(2π·${f0}·n + φ), φ uniform, plus white noise of variance ${s2}`};
  }
  if (kind === 'record') {
    const x = Array.isArray(spec.x) ? spec.x : parseSequence(spec.text ?? '1, 2, 3, 2, 1, -1');
    const est = spec.estimator === 'unbiased' ? 'unbiased' : 'biased';
    const r = acfEstimate(x, est);
    return {r: r.slice(0, Math.min(L, x.length - 1) + 1), label: `${est === 'biased' ? '1/N' : '1/(N−k)'} estimate from the ${x.length}-sample record [${x.join(', ')}]`, x};
  }
  if (kind === 'custom') {
    const r = parseSequence(spec.text ?? '1, 0.9, 0.1');
    return {r: r.slice(0, L + 1), label: 'typed sequence'};
  }
  throw new RangeError('Unknown sequence source.');
}

/** Everything the page needs for one sequence and order. */
export function analyze(r, M) {
  const res = levinson(r, M), cmp = res.orders.length > 1 ? compareDirect(r, res) : [];
  const n = Math.min(M + 1, r.length), eig = r[0] === 0 && r.every(v => v === 0) ? Array(n).fill(0) : toeplitzEigenvalues(r, n);
  const last = res.orders[res.orders.length - 1];
  return {r, M, result: res, compare: cmp, eigenvalues: eig, minEig: eig[0], zeros: filterZeros(last.a), last};
}

const f4 = x => (x == null ? '—' : Math.abs(x) < 5e-5 ? '0' : x.toFixed(4).replace(/^-/, '−'));
const vec = a => `[${a.map(f4).join(', ')}]`;

/** Six derivation steps, with live numbers at order m (1 ≤ m ≤ computed orders). */
export function derivationSteps(A, m) {
  const orders = A.result.orders, k = Math.min(Math.max(1, m), orders.length - 1);
  if (k < 1) return [{title: 'Nothing to recurse', formula: A.result.reason ?? '—', detail: 'The recursion needs r[0] > 0 to start.'}];
  const o = orders[k], prev = orders[k - 1];
  const afterIndefinite = orders.slice(1, k).some(order => order.kind === 'outside');
  return [
    {title: 'Normal equations and their augmented form', formula: `R_${k} c = [r[1], …, r[${k}]]ᵀ   ⇔   R_${k + 1} a_${k} = [P_${k}, 0, …, 0]ᵀ,  a_${k} = [1, −c]`,
      detail: `Orthogonality of the forward error to u[n−1], …, u[n−${k}] gives R_${k}c = r_${k}; adding the error-power equation P_${k} = r[0] − r_${k}ᵀc stacks both into one ${k + 1}×${k + 1} Toeplitz system. Solving it directly costs O(m³) operations; the recursion reuses order ${k - 1}.`},
    {title: 'Toeplitz symmetry gives the backward filter for free', formula: `R_${k} reversed top-to-bottom and left-to-right, and conjugated, is R_${k}   ⇒   R_${k} a_${k - 1}^{B*} = [0, …, 0, P_${k - 1}]ᵀ`,
      detail: `R has constant diagonals, so it is unchanged when both its row order and its column order are reversed (persymmetry). Reversing the order-${k - 1} equations therefore gives the backward prediction-error filter: the same coefficients in reverse order (conjugated for complex data), with the same error power P_${k - 1} = ${f4(prev.P)}. This order-${k - 1} backward equation is what identifies the correction vector in the next steps.`},
    {title: 'Try a combination of the two', formula: `R_${k + 1}[a_${k - 1}; 0] = [P_${k - 1}, 0, …, 0, Δ_${k - 1}]ᵀ,   R_${k + 1}[0; a_${k - 1}^{B*}] = [Δ_${k - 1}*, 0, …, 0, P_${k - 1}]ᵀ`,
      detail: `Padding a_${k - 1} = ${vec(prev.a)} with a zero satisfies every equation except the last, which leaves Δ_${k - 1} = Σ a_${k - 1}[j] r[${k} − j] = ${f4(o.Delta)}. The padded backward filter fails only in the first equation, by Δ* (the same Δ for real data).`},
    {title: 'Choose Γ to cancel the mismatch', formula: `Γ_${k} = −Δ_${k - 1}/P_${k - 1} = −(${f4(o.Delta)})/(${f4(prev.P)}) = ${f4(o.Gamma)}`,
      detail: `a_${k} = [a_${k - 1}; 0] + Γ_${k}[0; a_${k - 1}^{B*}] = ${vec(o.a)}. Only the newest coefficient comes from scratch; a_${k}[${k}] = Γ_${k}. Each order costs O(m) operations, O(M²) in total.`},
    {title: 'The error power shrinks by 1 − |Γ|²', formula: `P_${k} = P_${k - 1} + Γ_${k}Δ_${k - 1}* = (1 − |Γ_${k}|²)P_${k - 1} = ${f4(o.P)}`,
      detail: 'The first equation gives P_k = P_{k−1} + Γ_kΔ*_{k−1}, and Δ_{k−1} = −Γ_kP_{k−1}. For a valid autocorrelation P_k ≥ 0, so |Γ_k| ≤ 1; P never increases with order.'},
    {title: 'Reading Γ: valid, singular or invalid', formula: afterIndefinite ? `|Γ_${k}| = ${f4(Math.abs(o.Gamma))}: an earlier leading block is indefinite` : o.kind === 'inside' ? `|Γ_${k}| = ${f4(Math.abs(o.Gamma))} < 1: R_${k + 1} stays positive definite` : o.kind === 'singular' ? `|Γ_${k}| ≈ 1: numerical singularity cutoff at R_${k + 1}` : `|Γ_${k}| = ${f4(Math.abs(o.Gamma))} > 1: P_${k} < 0`,
      detail: afterIndefinite ? 'The coefficient and pivot are algebraic quantities. Later magnitudes and pivot signs cannot restore positive semidefiniteness or be interpreted as partial correlations and prediction-error powers.' : o.kind === 'inside' ? 'r[0] > 0 and |Γ_j| < 1 for j = 1, …, k is equivalent to R_{k+1} positive definite, because det R_{k+1} = P_0 P_1 ⋯ P_k and every leading block is checked the same way.'
        : o.kind === 'singular' ? 'The recursion stops because the next step would divide by a numerically small pivot. In the exact singular positive-semidefinite case, a WSS process has zero prediction error and a spectrum of at most k lines.'
          : 'No WSS process has a negative prediction-error power, so this sequence is not an autocorrelation (R is not positive semidefinite). The algebra still matches a direct solve of the same equations; validity is a separate question.'},
  ];
}

/** Practice: r[0], r[1], r[2] → Γ1, P1, Γ2, P2 and validity. */
export function practiceProblem(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a uint32.');
  let s = seed >>> 0; const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const pick = arr => arr[Math.floor(u() * arr.length)];
  const r0 = pick([1, 2, 4]), r1 = r0 * pick([0.5, -0.5, 0.25, -0.25]), r2 = r0 * pick([0, 0.25, -0.25, 0.5, -0.5, -0.75]);
  const res = levinson([r0, r1, r2], 2), [, o1, o2] = res.orders;
  return {r: [r0, r1, r2], answers: {G1: o1.Gamma, P1: o1.P, G2: o2.Gamma, P2: o2.P, valid: res.status === 'valid' || res.status === 'singular' ? 'yes' : 'no'}};
}

export function checkNumeric(expected, given) {
  const t = typeof given === 'string' ? given.trim() : '';
  if (!t) return false;
  let g = Number(t);
  if (/^-?\d+(\.\d+)?\s*\/\s*-?\d+(\.\d+)?$/.test(t)) { const [p, q] = t.split('/').map(Number); g = q === 0 ? NaN : p / q; }
  return isNum(g) && Math.abs(g - expected) <= 0.005 * Math.max(1, Math.abs(expected));
}

// ---- Practice interface ----
// The lesson page and the review page render, solve and grade the practice problem through these functions.
// grade(answers, raw) takes raw input/select values in PRACTICE_FIELDS order; answerKey(P) gives values that grade as correct.

/** Answer controls of the practice form, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'ans-g1', label: 'Γ₁'},
  {id: 'ans-p1', label: 'P₁'},
  {id: 'ans-g2', label: 'Γ₂'},
  {id: 'ans-p2', label: 'P₂'},
  {id: 'ans-valid', label: 'Valid autocorrelation?', options: [['', 'Choose…'], ['yes', 'Yes'], ['no', 'No']]},
];

const minusP = s => s.replace(/^-/, '−');
const fmtP = (v, d = 4) => (v == null || !Number.isFinite(v) ? '—' : minusP((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));

/** The problem statement shown on the page. */
export function problemText(P) {
  const n = v => minusP(String(v));
  return `A real sequence begins r[0] = ${n(P.r[0])}, r[1] = ${n(P.r[1])}, r[2] = ${n(P.r[2])}. Run the recursion to order 2.`;
}

/** Worked solution, one string per displayed step. */
export function solutionText(P) {
  const a = P.answers, [r0, r1, r2] = P.r;
  const D1 = r2 + a.G1 * r1, n = v => minusP(String(v)), par = v => (v < 0 ? `(${n(v)})` : n(v));
  return [
    `Γ₁ = −${par(r1)}/${r0} = ${fmtP(a.G1)},   P₁ = (1 − ${fmtP(a.G1 * a.G1)})·${r0} = ${fmtP(a.P1)}`,
    `Δ₁ = ${n(r2)} + (${fmtP(a.G1)})(${n(r1)}) = ${fmtP(D1)},   Γ₂ = −Δ₁/P₁ = ${fmtP(a.G2)},   P₂ = (1 − Γ₂²)P₁ = ${fmtP(a.P2)}`,
    a.valid === 'yes' ? 'P₂ ≥ 0 and the earlier pivots are positive. The autocorrelation is valid, including the singular case P₂ = 0.' : 'P₂ < 0. The Toeplitz matrix is indefinite, so the autocorrelation is invalid.',
  ];
}

/** Numeric answers use checkNumeric; the validity select must match exactly. */
export function grade(a, raw) {
  return [checkNumeric(a.G1, raw[0]), checkNumeric(a.P1, raw[1]), checkNumeric(a.G2, raw[2]), checkNumeric(a.P2, raw[3]), raw[4] === a.valid];
}

export function answerKey(P) { const a = P.answers; return [...[a.G1, a.P1, a.G2, a.P2].map(String), a.valid]; }
