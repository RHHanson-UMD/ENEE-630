/** Iterative solvers, gradient descent, iterative shrinkage (ISTA and FISTA) and the restricted isometry property.
 *  Original models for ENEE 630. Pure functions, no DOM. Matrices are arrays of rows.
 *
 *  Model: y = Xθ (+ e), X ∈ ℝ^{N×ℓ}. The cost is J(θ) = J_LS(θ) + λ‖θ‖₁ with J_LS(θ) = ½‖y − Xθ‖², so
 *  ∇J_LS(θ) = Xᵀ(Xθ − y) and ∇J_LS is Lipschitz with constant ‖X‖₂² (the largest eigenvalue of XᵀX). With a step
 *  μ, 0 < μ ≤ 1/‖X‖₂², the ISTA update is θ⁺ = S_{μλ}(θ − μ∇J_LS(θ)), S_τ the soft threshold; for an orthonormal
 *  design (XᵀX = I, μ = 1) one step from any θ gives S_λ(Xᵀy). θ = 0 minimizes J exactly when λ ≥ ‖Xᵀy‖∞.
 *  Iterates are written θ⁽ᵏ⁾; θ₀ is the true vector of the model.
 *
 *  A cost written without ½, J′(θ) = ‖y − Xθ‖² + λ′‖θ‖₁ with step 1/L, is 2J with λ′ = 2λ; its step 1/L is μ = 2/L
 *  here and its threshold λ′/L equals μλ.
 */
import { transpose, matVec, matMul, dot, norm1, sub, soft, solve, gaussian, sparseVector, createUniform } from './sparse-engine.js';
export { soft, sparseVector };

// ---------------------------------------------------------------- linear algebra

/** Eigenvalues of a real symmetric matrix by cyclic Jacobi rotations, in ascending order. */
export function symEigenvalues(A) {
  const n = A.length, a = A.map(r => r.slice());
  const scale = Math.max(1e-300, ...a.map((r, i) => Math.abs(r[i])), ...a.flat().map(Math.abs));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off <= (1e-15 * scale) ** 2) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) <= 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
      for (let k = 0; k < n; k++) { const pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
    }
  }
  return a.map((r, i) => r[i]).sort((x, y) => x - y);
}
/** ‖X‖₂², the largest eigenvalue of XᵀX, computed from the smaller of XXᵀ and XᵀX. */
export function normSq(X) {
  const Xt = transpose(X), G = X.length <= X[0].length ? matMul(X, Xt) : matMul(Xt, X), ev = symEigenvalues(G);
  return ev[ev.length - 1];
}
/** Lipschitz constant of ∇J_LS for J_LS(θ) = ½‖y − Xθ‖²: ‖X‖₂². */
export const lipschitz = X => normSq(X);
/** The largest step covered by the descent property and the rate bounds: μ₀ = 1/‖X‖₂². */
export const muMax = X => 1 / normSq(X);

// ---------------------------------------------------------------- 1. iterative solvers and gradient descent

/** One step of the iterative solver x⁽ᵏ⁾ = x⁽ᵏ⁻¹⁾ + Q(y − Ax⁽ᵏ⁻¹⁾): no inverse of A, only products with A and Q. */
export function solverStep(A, Q, y, x) {
  const r = sub(y, matVec(A, x)), q = matVec(Q, r);
  return { residual: r, x: x.map((v, i) => v + q[i]) };
}
/** One gradient step θ − μg. */
export const gdStep = (theta, grad, mu) => theta.map((t, j) => t - mu * grad[j]);
/** The quadratic model of a cost J at θₖ with curvature 1/μ, evaluated at θ:
 *  m(θ) = J(θₖ) + ∇J(θₖ)ᵀ(θ − θₖ) + ‖θ − θₖ‖²/(2μ). Its minimizer is the gradient step θₖ − μ∇J(θₖ). */
export function quadModel(Jk, gk, thetaK, mu, theta) {
  const d = theta.map((t, j) => t - thetaK[j]);
  return Jk + dot(gk, d) + dot(d, d) / (2 * mu);
}

/** The one-dimensional example f(θ) = log(1 + e^θ) + 0.1θ² (convex, smooth). f′(θ) = σ(θ) + 0.2θ with σ the logistic
 *  function, and f″(θ) = σ(θ)(1 − σ(θ)) + 0.2 ≤ 0.45, the maximum at θ = 0. */
export const GD1 = { start: 3, mu: 1.5, maxSteps: 25, theta0: -4, theta1: 4, curvMax: 0.45 };
export const f1 = t => (t > 0 ? t + Math.log1p(Math.exp(-t)) : Math.log1p(Math.exp(t))) + 0.1 * t * t;
const sigma = t => (t >= 0 ? 1 / (1 + Math.exp(-t)) : Math.exp(t) / (1 + Math.exp(t)));
export const df1 = t => sigma(t) + 0.2 * t;
/** The minimizer of f, where f′ = 0, by bisection (f′ is increasing). */
export function f1Min() {
  let a = -4, b = 0;
  for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (df1(m) < 0) a = m; else b = m; }
  return (a + b) / 2;
}
/** Gradient descent on f from GD1.start with step μ: the first k + 1 iterates, the model at the last one, and the
 *  next iterate (the model's minimizer). `above` reports whether the model lies on or above f over the plotted range,
 *  checked on a grid; it does for every μ ≤ 1/0.45. */
export function gd1Run(mu, k) {
  if (!(mu > 0) || !Number.isFinite(mu)) throw new RangeError('The step μ must be a finite positive number.');
  if (!(Number.isInteger(k) && k >= 0 && k <= GD1.maxSteps)) throw new RangeError(`The step count must be a whole number from 0 to ${GD1.maxSteps}.`);
  const its = [GD1.start];
  for (let i = 0; i < k; i++) { const t = its[i]; its.push(t - mu * df1(t)); }
  const t = its[k], fk = f1(t), gk = df1(t), next = t - mu * gk, model = th => fk + gk * (th - t) + (th - t) ** 2 / (2 * mu);
  let above = true;
  for (let i = 0; i <= 800; i++) { const th = GD1.theta0 + (GD1.theta1 - GD1.theta0) * i / 800; if (model(th) < f1(th) - 1e-12) { above = false; break; } }
  return { mu, k, iterates: its, theta: t, f: fk, slope: gk, next, fNext: f1(next), modelMin: fk - mu * gk * gk / 2, model, above };
}

// ---------------------------------------------------------------- cost, gradient and one ISTA step

const sq = v => dot(v, v);
/** J_LS(θ) = ½‖y − Xθ‖². */
export const smoothPart = (X, y, theta) => sq(sub(y, matVec(X, theta))) / 2;
/** J(θ) = ½‖y − Xθ‖² + λ‖θ‖₁. */
export const cost = (X, y, lambda, theta) => smoothPart(X, y, theta) + lambda * norm1(theta);
/** ∇J_LS(θ) = Xᵀ(Xθ − y). */
export const gradient = (X, y, theta) => matVec(transpose(X), sub(matVec(X, theta), y));
/** The smallest λ with θ = 0 a minimizer: ‖Xᵀy‖∞. */
export const lambdaMax = (X, y) => Math.max(...matVec(transpose(X), y).map(Math.abs));
const check = (lambda, mu) => {
  if (!(lambda >= 0) || !Number.isFinite(lambda)) throw new RangeError('λ must be a finite number ≥ 0.');
  if (!(mu > 0) || !Number.isFinite(mu)) throw new RangeError('The step μ must be a finite positive number.');
};
/** One ISTA step from θ with step μ: the gradient, the gradient step v = θ − μ∇J_LS(θ), the threshold τ = μλ and
 *  θ⁺ = S_τ(v). */
export function istaStep(X, y, lambda, theta, mu) {
  check(lambda, mu);
  const grad = gradient(X, y, theta), v = gdStep(theta, grad, mu), tau = mu * lambda;
  return { grad, v, tau, theta: v.map(z => soft(z, tau) + 0) };
}

/** The FISTA weights: t₁ = 1, t_{k+1} = (1 + √(1 + 4t_k²))/2, and the momentum weight (t_k − 1)/t_{k+1} used after
 *  step k. Returns t₁..t_{n+1} and the n weights. */
export function fistaWeights(n) {
  const t = [1]; for (let k = 0; k < n; k++) t.push((1 + Math.sqrt(1 + 4 * t[k] * t[k])) / 2);
  return { t, beta: t.slice(0, n).map((tk, k) => (tk - 1) / t[k + 1]) };
}

/**
 * Run ISTA or FISTA for `iters` iterations with step μ from `start` (default 0).
 * FISTA: z⁽¹⁾ = θ⁽⁰⁾, t₁ = 1; θ⁽ᵏ⁾ = S_{μλ}(z⁽ᵏ⁾ − μ∇J_LS(z⁽ᵏ⁾)), t_{k+1} = (1 + √(1 + 4t_k²))/2,
 * z⁽ᵏ⁺¹⁾ = θ⁽ᵏ⁾ + ((t_k − 1)/t_{k+1})(θ⁽ᵏ⁾ − θ⁽ᵏ⁻¹⁾). ISTA is the same with z⁽ᵏ⁾ = θ⁽ᵏ⁻¹⁾.
 * Returns costs[0..iters] = J(θ⁽ᵏ⁾) and, when `keep` is set, the iterates θ⁽ᵏ⁾, the points z⁽ᵏ⁾ where the gradient
 * was taken and the gradient steps v⁽ᵏ⁾ (index k = 1..iters; index 0 holds θ⁽⁰⁾ for all three).
 */
export function proxGradient(X, y, lambda, { method = 'ista', mu, iters = 100, start, keep = false } = {}) {
  if (method !== 'ista' && method !== 'fista') throw new RangeError('method must be "ista" or "fista".');
  check(lambda, mu);
  const l = X[0].length, Xt = transpose(X), tau = mu * lambda;
  const grad = th => matVec(Xt, sub(matVec(X, th), y));
  let theta = start ? start.slice() : new Array(l).fill(0), z = theta.slice(), t = 1;
  const costs = [cost(X, y, lambda, theta)], iterates = keep ? [theta.slice()] : null, zs = keep ? [z.slice()] : null, vs = keep ? [theta.slice()] : null;
  for (let k = 1; k <= iters; k++) {
    const g = grad(z), v = z.map((zz, j) => zz - mu * g[j]), next = v.map(w => soft(w, tau) + 0);
    if (method === 'fista') {
      const t1 = (1 + Math.sqrt(1 + 4 * t * t)) / 2, beta = (t - 1) / t1;
      z = next.map((w, j) => w + beta * (w - theta[j])); t = t1;
    } else z = next;
    if (keep) { iterates.push(next.slice()); vs.push(v); zs.push(z.slice()); }
    theta = next;
    costs.push(cost(X, y, lambda, theta));
    if (!Number.isFinite(costs[k])) { for (let r = k + 1; r <= iters; r++) costs.push(Infinity); break; }
  }
  return { theta, costs, iterates, points: zs, steps: vs, tau };
}

/** Rate bounds with step μ ≤ 1/‖X‖₂² from θ⁽⁰⁾ (stated): ISTA ‖θ⁽⁰⁾ − θ̂‖²/(2μk), FISTA 2‖θ⁽⁰⁾ − θ̂‖²/(μ(k + 1)²). */
export const istaBound = (mu, dist2, k) => dist2 / (2 * mu * k);
export const fistaBound = (mu, dist2, k) => 2 * dist2 / (mu * (k + 1) ** 2);

// ---------------------------------------------------------------- exact minimizers

/** Optimality test for J: Xᵀ(y − Xθ) equals λ·sign θⱼ on the support and has size at most λ off it. */
export function kktGap(X, y, lambda, theta) {
  const c = matVec(transpose(X), sub(y, matVec(X, theta)));
  return Math.max(0, ...c.map((v, j) => (theta[j] !== 0 ? Math.abs(v - lambda * Math.sign(theta[j])) : Math.max(0, Math.abs(v) - lambda))));
}
/** Solve the optimality conditions on support S with signs σ: X_SᵀX_S θ_S = X_Sᵀy − λσ. Null if singular. */
function onSupport(X, y, lambda, S, sigma) {
  const A = X.map(r => S.map(j => r[j])), At = transpose(A), G = matMul(At, A), rhs = matVec(At, y).map((v, i) => v - lambda * sigma[i]);
  if (Math.abs(symEigenvalues(G)[0]) < 1e-12 * Math.max(1, ...G.map((r, i) => r[i]))) return null;
  const th = new Array(X[0].length).fill(0); solve(G, rhs).forEach((v, i) => { th[S[i]] = v; }); return th;
}
/** The minimizer of J for a small problem (ℓ ≤ 10), by checking the optimality conditions on every support and sign
 *  pattern. The callers use problems whose minimizer is unique. */
export function lassoExact(X, y, lambda) {
  const l = X[0].length; if (l > 10) throw new RangeError('lassoExact is for ℓ ≤ 10.');
  const tol = 1e-9 * Math.max(1, lambda); let best = null;
  const consider = th => { if (th && kktGap(X, y, lambda, th) <= tol) { const J = cost(X, y, lambda, th); if (!best || J < best.J) best = { theta: th, J }; } };
  consider(new Array(l).fill(0));
  for (let mask = 1; mask < 1 << l; mask++) {
    const S = [...Array(l).keys()].filter(j => mask >> j & 1);
    for (let sg = 0; sg < 1 << S.length; sg++) {
      const sigma = S.map((_, i) => (sg >> i & 1 ? -1 : 1)), th = onSupport(X, y, lambda, S, sigma);
      if (th && S.every((j, i) => th[j] * sigma[i] > 0)) consider(th);
    }
  }
  return best;
}
/** Polish an approximate minimizer: keep its support and signs, solve the optimality conditions there, and accept
 *  the result only if it passes the optimality test. Null otherwise. */
export function polishLasso(X, y, lambda, theta) {
  const top = Math.max(...theta.map(Math.abs)), S = theta.map((v, j) => (Math.abs(v) > 1e-9 * Math.max(top, 1e-300) ? j : -1)).filter(j => j >= 0);
  const th = S.length ? onSupport(X, y, lambda, S, S.map(j => Math.sign(theta[j]))) : new Array(theta.length).fill(0);
  if (!th || !S.every(j => th[j] * theta[j] > 0)) return null;
  return kktGap(X, y, lambda, th) <= 1e-8 * Math.max(1, lambda) ? th : null;
}

// ---------------------------------------------------------------- 3. ISTA against FISTA (original random problem)

/** Seeded N × ℓ matrix with independent N(0, 1/N) entries. */
export function gaussianMatrix(N, l, seed) {
  const g = gaussian(seed >>> 0), r = 1 / Math.sqrt(N);
  return Array.from({ length: N }, () => Array.from({ length: l }, () => g() * r));
}
export const RATE = { N: 40, l: 100, s: 5, sigma: 0.05, iters: 200, refIters: 3000 };
/** The convergence problem for a seed: X (40 × 100, N(0, 1/N) entries), a 5-sparse θ₀ and y = Xθ₀ + e, e ~ N(0, 0.05²I). */
export function rateProblem(seed) {
  const { N, l, s, sigma } = RATE, X = gaussianMatrix(N, l, seed), theta0 = sparseVector(l, s, (seed * 31 + 7) >>> 0), g = gaussian((seed * 17 + 3) >>> 0);
  return { X, theta0, y: matVec(X, theta0).map(v => v + sigma * g()) };
}
/**
 * Cost gaps of ISTA and FISTA. λ = lamFrac·λ_max with λ_max = ‖Xᵀy‖∞; step μ = stepMul·μ₀ with μ₀ = 1/‖X‖₂² (so the
 * rate bounds, which need μ ≤ μ₀, apply when stepMul ≤ 1). J⋆ comes from a long FISTA run polished on its support.
 */
export function rateRun({ seed = 1, lamFrac = 0.1, stepMul = 1, iters = RATE.iters } = {}) {
  if (!(lamFrac > 0 && lamFrac <= 1)) throw new RangeError('λ/λ_max must lie in (0, 1].');
  if (!(stepMul > 0 && stepMul < 2)) throw new RangeError('The step multiplier must lie in (0, 2).');
  const P = rateProblem(seed), { X, y } = P, mu0 = muMax(X), lambda = lamFrac * lambdaMax(X, y), mu = stepMul * mu0;
  const ref = proxGradient(X, y, lambda, { method: 'fista', mu: mu0, iters: RATE.refIters });
  const pol = polishLasso(X, y, lambda, ref.theta), thetaHat = pol ?? ref.theta;
  const ista = proxGradient(X, y, lambda, { method: 'ista', mu, iters }), fista = proxGradient(X, y, lambda, { method: 'fista', mu, iters });
  const Jstar = Math.min(cost(X, y, lambda, thetaHat), ...ref.costs, ...ista.costs.filter(Number.isFinite), ...fista.costs.filter(Number.isFinite));
  const dist2 = sq(thetaHat), gap = c => c.map(v => Math.max(0, v - Jstar));
  const gi = gap(ista.costs), gf = gap(fista.costs);
  const boundsHold = stepMul <= 1 ? gi.every((v, k) => k === 0 || v <= istaBound(mu, dist2, k) * (1 + 1e-9) + 1e-12) && gf.every((v, k) => k === 0 || v <= fistaBound(mu, dist2, k) * (1 + 1e-9) + 1e-12) : null;
  const first = (g, eps) => { const k = g.findIndex(v => v <= eps); return k < 0 ? null : k; };
  const eps = 1e-6 * Jstar;
  return { ...P, lambda, mu0, mu, tau: mu * lambda, Jstar, thetaHat, polished: !!pol, nnz: thetaHat.filter(v => v !== 0).length,
    ista: gi, fista: gf, dist2, boundsHold, istaReach: first(gi, eps), fistaReach: first(gf, eps),
    istaMonotone: ista.costs.every((v, k) => k === 0 || v <= ista.costs[k - 1] + 1e-12 * Math.abs(ista.costs[k - 1])),
    fistaMonotone: fista.costs.every((v, k) => k === 0 || v <= fista.costs[k - 1] + 1e-12 * Math.abs(fista.costs[k - 1])) };
}

// ---------------------------------------------------------------- 4. the iterate path in two dimensions

/** A 3 × 2 design with independent columns, so J has a single minimizer for every λ ≥ 0. */
export const PATH = { X: [[1, 0.4], [0.2, 1], [0.6, -0.3]], y: [1.6, 0.1, 0.9], start: [-1.2, 1.6] };
/** Iterates, gradient steps and the exact minimizer for the 2-D problem, with step μ = stepMul·μ₀, μ₀ = 1/‖X‖₂². */
export function pathRun({ lambda = 0.5, stepMul = 1, method = 'ista', iters = 30 } = {}) {
  if (!(stepMul > 0 && stepMul < 2)) throw new RangeError('The step multiplier must lie in (0, 2).');
  const { X, y, start } = PATH, mu0 = muMax(X), mu = stepMul * mu0;
  const run = proxGradient(X, y, lambda, { method, mu, iters, start, keep: true }), ex = lassoExact(X, y, lambda);
  return { mu0, mu, tau: mu * lambda, lambda, iterates: run.iterates, points: run.points, steps: run.steps, costs: run.costs, thetaHat: ex.theta, Jstar: ex.J };
}
/** Points of the level set J = level around the minimizer m, by bisection along rays (J is convex, so each ray from
 *  m crosses the level set once when level > J(m)). */
export function levelCurve(X, y, lambda, m, level, rays = 96) {
  const J = th => cost(X, y, lambda, th), out = [];
  for (let i = 0; i < rays; i++) {
    const a = 2 * Math.PI * i / rays, d = [Math.cos(a), Math.sin(a)], at = r => J([m[0] + r * d[0], m[1] + r * d[1]]);
    let lo = 0, hi = 1; while (at(hi) < level && hi < 1e6) hi *= 2;
    for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (at(mid) < level) lo = mid; else hi = mid; }
    out.push([m[0] + hi * d[0], m[1] + hi * d[1]]);
  }
  return out;
}

// ---------------------------------------------------------------- 5. sampled restricted-isometry constants

/** k distinct indices from 0..l−1 (partial Fisher–Yates with the uniform generator u). */
function subset(l, k, u) {
  const idx = [...Array(l).keys()];
  for (let i = 0; i < k; i++) { const j = i + Math.floor(u() * (l - i)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.slice(0, k).sort((a, b) => a - b);
}
/** ‖X_SᵀX_S − I‖₂ = max(λ_max − 1, 1 − λ_min) of the Gram matrix of the columns in S. */
export function deltaOfSupport(X, S) {
  const A = X.map(r => S.map(j => r[j])), ev = symEigenvalues(matMul(transpose(A), A));
  return Math.max(ev[ev.length - 1] - 1, 1 - ev[0]);
}
/** Lower bound on δ_k: the largest ‖X_SᵀX_S − I‖₂ over `trials` seeded random supports of size k. */
export function sampledDelta(X, k, trials, seed) {
  const u = createUniform(seed >>> 0), l = X[0].length; let best = 0;
  for (let t = 0; t < trials; t++) best = Math.max(best, deltaOfSupport(X, subset(l, k, u)));
  return best;
}
/** Exact δ_k by enumerating every support of size k (small ℓ only). */
export function exactDelta(X, k) {
  const l = X[0].length; let best = 0;
  const rec = (start, S) => { if (S.length === k) { best = Math.max(best, deltaOfSupport(X, S)); return; } for (let j = start; j < l; j++) rec(j + 1, [...S, j]); };
  rec(0, []); return best;
}
export const RIP = { l: 100, Ns: Array.from({ length: 19 }, (_, i) => 10 + 5 * i), threshold: Math.SQRT2 - 1 };
/** For each N in RIP.Ns (10, 15, …, 100): one seeded Gaussian X (N × 100, N(0, 1/N) entries) and sampled lower bounds on δ_s and δ_2s. */
export function ripCurve({ s = 3, trials = 100, seed = 1 } = {}) {
  if (!(Number.isInteger(s) && s >= 1 && 2 * s <= RIP.l)) throw new RangeError('s must be a whole number from 1 to 50.');
  if (!(Number.isInteger(trials) && trials >= 1 && trials <= 2000)) throw new RangeError('The number of supports must be a whole number from 1 to 2000.');
  return RIP.Ns.map(N => {
    const X = gaussianMatrix(N, RIP.l, (seed * 7919 + N) >>> 0);
    return { N, ds: sampledDelta(X, s, trials, (seed * 104729 + N * 13 + s) >>> 0), d2s: sampledDelta(X, 2 * s, trials, (seed * 104729 + N * 13 + 2 * s + 7) >>> 0) };
  });
}
/** s·ln(ℓ/s), the order of the number of measurements in the Gaussian RIP statement. */
export const sLog = (s, l) => s * Math.log(l / s);

// ---------------------------------------------------------------- 6. recovery over (s, N) by FISTA

/** Solve the optimality conditions of J on the support and signs of θ, from G = XᵀX and b = Xᵀy:
 *  G_SS θ_S = b_S − λσ. Returns the solution if it is finite, its signs match and |(Gθ − b)ⱼ| ≤ λ off the
 *  support (relative tolerance 1e-9), else null. Supports larger than maxSize are not tried. */
export function polishGram(G, b, lambda, theta, maxSize = b.length) {
  const l = b.length, top = Math.max(...theta.map(Math.abs)), S = theta.map((v, j) => (Math.abs(v) > 1e-9 * top ? j : -1)).filter(j => j >= 0);
  if (!S.length) return Math.max(...b.map(Math.abs)) <= lambda ? new Array(l).fill(0) : null;
  if (S.length > maxSize) return null;
  let sol; try { sol = solve(S.map(i => S.map(j => G[i][j])), S.map(i => b[i] - lambda * Math.sign(theta[i]))); } catch { return null; }
  if (!sol.every(Number.isFinite) || !S.every((j, k) => sol[k] * theta[j] > 0)) return null;
  const th = new Array(l).fill(0); S.forEach((j, k) => { th[j] = sol[k]; });
  const tol = 1e-9 * Math.max(1, lambda);
  for (let i = 0; i < l; i++) {
    let g = -b[i]; for (let k = 0; k < S.length; k++) g += G[i][S[k]] * sol[k];
    if (th[i] !== 0 ? Math.abs(g + lambda * Math.sign(th[i])) > tol : Math.abs(g) > lambda + tol) return null;
  }
  return th;
}
/** FISTA on J from G = XᵀX and b = Xᵀy, warm-started at `start`, skipping the zero entries of the extrapolated
 *  point when forming Gz. Every 10 iterations it tries to finish exactly with polishGram (supports up to maxSize). */
function fistaGram(G, b, lambda, mu, start, maxIter, maxSize) {
  const l = b.length, tau = mu * lambda;
  let theta = start.slice(), z = theta.slice(), t = 1;
  for (let k = 1; k <= maxIter; k++) {
    const Gz = new Array(l).fill(0);
    for (let j = 0; j < l; j++) if (z[j] !== 0) { const zj = z[j], Gj = G[j]; for (let i = 0; i < l; i++) Gz[i] += Gj[i] * zj; }
    const next = z.map((zz, i) => soft(zz - mu * (Gz[i] - b[i]), tau) + 0);
    const t1 = (1 + Math.sqrt(1 + 4 * t * t)) / 2, beta = (t - 1) / t1;
    z = next.map((w, i) => w + beta * (w - theta[i])); t = t1; theta = next;
    if (k % 10 === 0) { const p = polishGram(G, b, lambda, theta, maxSize); if (p) return { theta: p, iters: k, exact: true }; }
  }
  return { theta, iters: maxIter, exact: false };
}
/**
 * ℓ1 recovery of θ from y = Xθ: minimize J with a small λ = lamRel·λ_max by FISTA (step μ ≤ 1/‖X‖₂²), reaching
 * that λ through the continuation λ_max/10, λ_max/100, … with warm starts. N is the number of rows of X, the largest
 * support whose optimality conditions are tried. Returns the last stage's θ, the total iterations, and whether every
 * stage finished exactly.
 */
export function l1Recover(G, b, mu, N, { lamRel = 1e-3, maxIter = 1500 } = {}) {
  const lmax = Math.max(...b.map(Math.abs)), stages = [];
  for (let r = 0.1; r > lamRel * 1.0001; r /= 10) stages.push(r);
  stages.push(lamRel);
  let theta = new Array(b.length).fill(0), iters = 0, exact = true;
  for (const r of stages) { const out = fistaGram(G, b, r * lmax, mu, theta, maxIter, N); theta = out.theta; iters += out.iters; exact = exact && out.exact; }
  return { theta, iters, lambda: lamRel * lmax, exact };
}
export const PHASE = { l: 40, Ns: [6, 10, 14, 18, 22, 26, 30, 34], ss: Array.from({ length: 10 }, (_, i) => i + 1), success: 1e-2 };
/** Success when ‖θ̂ − θ₀‖ ≤ 0.01‖θ₀‖. */
export const recovered = (est, th0) => Math.sqrt(sq(sub(est, th0))) <= PHASE.success * Math.sqrt(sq(th0));
/** Fraction of `trials` seeded s-sparse θ₀ recovered from y = Xθ₀, for every (s, N) of the grid; one seeded Gaussian X
 *  (N × 40) per N. rows[i][n] is the fraction for s = PHASE.ss[i] and N = PHASE.Ns[n]; meanIters is the mean number
 *  of FISTA iterations per trial. */
export function phaseGrid({ trials = 5, seed = 1 } = {}) {
  if (!(Number.isInteger(trials) && trials >= 1 && trials <= 30)) throw new RangeError('Trials per cell must be a whole number from 1 to 30.');
  const rows = PHASE.ss.map(() => []), iters = [];
  PHASE.Ns.forEach((N, n) => {
    const X = gaussianMatrix(N, PHASE.l, (seed * 7919 + N + 1) >>> 0), Xt = transpose(X), G = matMul(Xt, X), mu = muMax(X);
    PHASE.ss.forEach((s, i) => {
      let ok = 0;
      for (let t = 0; t < trials; t++) {
        const th0 = sparseVector(PHASE.l, s, (seed * 131071 + N * 389 + s * 31 + t) >>> 0), b = matVec(Xt, matVec(X, th0));
        const out = l1Recover(G, b, mu, N); iters.push(out.iters);
        if (recovered(out.theta, th0)) ok++;
      }
      rows[i].push(ok / trials);
    });
  });
  return { rows, meanIters: iters.reduce((a, v) => a + v, 0) / iters.length };
}

// ---------------------------------------------------------------- practice: one ISTA step

/** Reciprocal steps 1/μ offered by the practice generator (exact binary numbers), so μ is a short decimal:
 *  μ = 0.5, 0.4, 0.25, 0.2, 0.125, 0.1, 0.08, 0.05, 0.04, 0.025, 0.02. */
const INV_STEPS = [2, 2.5, 4, 5, 8, 10, 12.5, 20, 25, 40, 50];
export const PRACTICE_STEPS = INV_STEPS.map(v => 1 / v);
const TAUS = [0.25, 0.5, 0.75, 1, 1.5];
const THETAS = [-1, -0.5, 0, 0.5, 1];
/** Seeded problem: X (2 × 3, integer entries from −2 to 2, no zero column), y (integers), a current θ (halves),
 *  the step μ (the largest value in PRACTICE_STEPS that is ≤ 1/‖X‖₂²) and λ = τ/μ with τ from a short list, so the
 *  threshold μλ is a round number. Every |vⱼ| differs from τ by at least 0.05; θ⁺ has at least one zero and one
 *  nonzero entry. Answers: ∇J_LS(θ), v and θ⁺. */
export function practiceProblem(seed) {
  const u = createUniform(seed >>> 0), pick = a => a[Math.floor(u() * a.length)], int = (lo, hi) => lo + Math.floor(u() * (hi - lo + 1));
  for (let attempt = 0; attempt < 1000; attempt++) {
    const X = [0, 1].map(() => [0, 1, 2].map(() => int(-2, 2)));
    if ([0, 1, 2].some(j => X[0][j] === 0 && X[1][j] === 0)) continue;
    const y = [int(-3, 3), int(-3, 3)], theta = [0, 1, 2].map(() => pick(THETAS));
    if (y[0] === 0 && y[1] === 0) continue;
    const n2 = normSq(X), inv = INV_STEPS.find(v => v >= n2 - 5e-13); if (inv == null) continue;
    // μ = 1/inv; the gradient step θ − μ∇J_LS(θ) is formed as θ − ∇J_LS(θ)/inv, with inv an exact binary number.
    const mu = 1 / inv, mu0 = 1 / n2, tau = pick(TAUS), lambda = tau * inv, grad = gradient(X, y, theta);
    const st = { grad, v: theta.map((t, j) => t - grad[j] / inv), theta: null };
    st.theta = st.v.map(z => soft(z, tau) + 0);
    if (st.v.some(v => Math.abs(Math.abs(v) - tau) < 0.05)) continue;
    const zeros = st.theta.filter(v => v === 0).length;
    if (zeros === 0 || zeros === 3) continue;
    return { seed, X, y, theta, mu, mu0, lambda, tau, answers: { grad: st.grad, v: st.v, next: st.theta } };
  }
  throw new Error('no practice problem for this seed');
}

// ---------------------------------------------------------------- practice: prompt, solution and grading (plain text, no DOM)
const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
/** Short exact decimal: up to 5 places, trailing zeros removed. */
export const num = v => minus(String(+(Math.abs(v) < 5e-12 ? 0 : v).toFixed(5)));
export const vecText = v => `(${v.map(num).join(', ')})`;
export const matText = X => `[${X.map(r => r.map(num).join(' ')).join('; ')}]`;
/** The practice prompt as the page shows it, as plain text (without the "Problem #n:" label). */
export function problemText(p) {
  return `X = ${matText(p.X)} (2 × 3, rows separated by semicolons), y = ${vecText(p.y)}, the current iterate θ = ${vecText(p.theta)}, λ = ${num(p.lambda)} and the step μ = ${num(p.mu)} (1/‖X‖₂² = ${fmt(p.mu0, 3)}). Take one ISTA step for J(θ) = ½‖y − Xθ‖² + λ‖θ‖₁: give the gradient ∇J_LS(θ) = Xᵀ(Xθ − y), the gradient step v = θ − μ∇J_LS(θ) and θ⁺ = S_{μλ}(v).`;
}
export function solutionText(p) {
  const { X, y, theta } = p, Xth = matVec(X, theta), r = sub(Xth, y), A = p.answers;
  return [
    `Xθ = ${vecText(Xth)}, so Xθ − y = ${vecText(r)} and ∇J_LS(θ) = Xᵀ(Xθ − y) = ${vecText(A.grad)}.`,
    `v = θ − ${num(p.mu)}·∇J_LS(θ) = ${vecText(A.v)}.`,
    `The threshold is μλ = ${num(p.mu)} × ${num(p.lambda)} = ${num(p.tau)}: entries with |vⱼ| ≤ ${num(p.tau)} become 0 and the others move ${num(p.tau)} toward 0, so θ⁺ = ${vecText(A.next)}.`,
  ];
}
/** The practice answer controls, in grading order. */
export const PRACTICE_FIELDS = [
  { id: 'ans-grad', label: 'Gradient ∇J_LS(θ), three entries' },
  { id: 'ans-v', label: 'Gradient step v, three entries' },
  { id: 'ans-next', label: 'θ⁺ = S_{μλ}(v), three entries' },
];
/** Read three numbers separated by commas or spaces, with optional parentheses and a unicode minus. */
export function parseTriple(s) {
  const parts = String(s ?? '').replace(/[()[\]]/g, ' ').replace(/−/g, '-').split(/[\s,;]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const v = parts.map(Number); return v.every(Number.isFinite) ? v : null;
}
/** One boolean per field: every entry within 0.005. */
export function grade(answers, raw) {
  return [answers.grad, answers.v, answers.next].map((want, i) => {
    const got = parseTriple(raw[i]); return !!got && got.every((g, j) => Math.abs(g - want[j]) <= 0.005);
  });
}
/** Raw answers that grade as fully correct. */
export function answerKey(p) { return [p.answers.grad, p.answers.v, p.answers.next].map(v => v.map(x => String(+x.toFixed(6))).join(', ')); }
