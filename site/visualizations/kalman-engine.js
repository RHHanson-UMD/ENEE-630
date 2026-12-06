// Original educational engine for the Kalman one-step predictor lesson. Pure functions only; no DOM.
//
// State-space model (real data, time indices in round brackets):
//   x(n+1) = F x(n) + v₁(n),   v₁ white, covariance Q₁
//   y(n)   = C x(n) + v₂(n),   v₂ white, covariance Q₂, independent of v₁ and x(1)
// Example: constant velocity, state [position, velocity], unit sample time:
//   F = [[1, 1], [0, 1]],  C = [1, 0],  Q₁ = q·[[1/3, 1/2], [1/2, 1]] (white acceleration),  Q₂ = r.
// One-step predictor, five steps per sample (the one-step-predictor form, not predict/correct):
//   ① G(n) = F K(n,n−1) Cᵀ [C K(n,n−1) Cᵀ + Q₂]⁻¹
//   ② α(n) = y(n) − C x̂(n|𝒴_{n−1})
//   ③ x̂(n+1|𝒴_n) = F x̂(n|𝒴_{n−1}) + G(n) α(n)
//   ④ K(n) = K(n,n−1) − F⁻¹ G(n) C K(n,n−1)      (needs F invertible; det F = 1 here)
//   ⑤ K(n+1,n) = F K(n) Fᵀ + Q₁
// K(n,n−1) is the predicted state-error covariance; K(n) is the filtered one (a definition here).
// There is one sensor, so the only inversion is 1 × 1.

export const F = Object.freeze([[1, 1], [0, 1]]);
export const C = Object.freeze([1, 0]);
export const Q1_SHAPE = Object.freeze([[1 / 3, 1 / 2], [1 / 2, 1]]);
export const STEPS_MAX = 200;

const mm = (A, B) => [[A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]], [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]]];
const mt = A => [[A[0][0], A[1][0]], [A[0][1], A[1][1]]];
const madd = (A, B) => [[A[0][0] + B[0][0], A[0][1] + B[0][1]], [A[1][0] + B[1][0], A[1][1] + B[1][1]]];
const msub = (A, B) => [[A[0][0] - B[0][0], A[0][1] - B[0][1]], [A[1][0] - B[1][0], A[1][1] - B[1][1]]];
const mscale = (A, s) => A.map(r => r.map(v => v * s));
const mv = (A, v) => [A[0][0] * v[0] + A[0][1] * v[1], A[1][0] * v[0] + A[1][1] * v[1]];
const outer = (u, v) => [[u[0] * v[0], u[0] * v[1]], [u[1] * v[0], u[1] * v[1]]];
const inv2 = A => { const d = A[0][0] * A[1][1] - A[0][1] * A[1][0]; return [[A[1][1] / d, -A[0][1] / d], [-A[1][0] / d, A[0][0] / d]]; };
export const linalg = Object.freeze({mm, mt, madd, msub, mscale, mv, outer, inv2});

export function checkParams({q, r, k0}) {
  for (const [v, name] of [[q, 'q (process-noise scale)'], [r, 'Q₂ (measurement-noise variance)'], [k0, 'K(1,0) scale']])
    if (!Number.isFinite(v) || v <= 0 || v > 1e4) throw new RangeError(`${name} must be a positive number up to 10⁴.`);
}
export const processCov = q => mscale(Q1_SHAPE, q);

/** One pass of the five boxed equations from K(n,n−1) and x̂(n|𝒴_{n−1}), given y(n). */
export function step({Kp, xp, y, q, r}) {
  const Q1 = processCov(q);
  const KC = [Kp[0][0] * C[0] + Kp[0][1] * C[1], Kp[1][0] * C[0] + Kp[1][1] * C[1]];   // K(n,n−1)Cᵀ
  const S = C[0] * KC[0] + C[1] * KC[1] + r;                                          // C K Cᵀ + Q₂ (1 × 1)
  const FKC = mv(F, KC), G = [FKC[0] / S, FKC[1] / S];                                // ①
  const alpha = y - (C[0] * xp[0] + C[1] * xp[1]);                                    // ②
  const Fx = mv(F, xp), xNext = [Fx[0] + G[0] * alpha, Fx[1] + G[1] * alpha];         // ③
  const FinvG = mv(inv2(F), G), CK = [KC[0], KC[1]];                                  // C K(n,n−1) = (K Cᵀ)ᵀ
  const Kf = msub(Kp, outer(FinvG, CK));                                              // ④
  const Knext = madd(mm(mm(F, Kf), mt(F)), Q1);                                        // ⑤
  return {S, G, alpha, xNext, Kf, Knext};
}

/** Seeded generator: mulberry32 uniforms and Box–Muller normals. */
export function normals(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be a whole number from 0 to 4294967295.');
  let s = seed >>> 0, spare = null;
  const uni = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  return () => {
    if (spare != null) { const v = spare; spare = null; return v; }
    const rr = Math.sqrt(-2 * Math.log(uni())), th = 2 * Math.PI * uni();
    spare = rr * Math.sin(th); return rr * Math.cos(th);
  };
}
const chol2 = A => { const l00 = Math.sqrt(A[0][0]), l10 = A[1][0] / l00; return [[l00, 0], [l10, Math.sqrt(Math.max(A[1][1] - l10 * l10, 0))]]; };

/** Simulate the model and run the predictor for N samples. x(1) ~ N(0, K(1,0)) with K(1,0) = k0·I, x̂(1|𝒴₀) = 0. */
export function run({q, r, k0, N = 60, seed = 1}) {
  checkParams({q, r, k0});
  if (!Number.isInteger(N) || N < 2 || N > STEPS_MAX) throw new RangeError(`N must be an integer from 2 to ${STEPS_MAX}.`);
  const g = normals(seed), L1 = chol2(processCov(q)), sr = Math.sqrt(r), sk = Math.sqrt(k0);
  let x = [sk * g(), sk * g()], xp = [0, 0], Kp = [[k0, 0], [0, k0]];
  const rows = [];
  for (let n = 1; n <= N; n++) {
    const y = C[0] * x[0] + C[1] * x[1] + sr * g();
    const st = step({Kp, xp, y, q, r});
    const w = [g(), g()], v1 = mv(L1, w), xNextTrue = [x[0] + x[1] + v1[0], x[1] + v1[1]];
    rows.push({n, x, y, xp, Kp, ...st, xNextTrue});
    x = xNextTrue; xp = st.xNext; Kp = st.Knext;
  }
  return rows;
}

/** Steady state of the predicted covariance by iterating ⑤∘④∘① to convergence (deterministic; no data needed). */
export function steadyState({q, r}, {tol = 1e-13, maxIter = 100000} = {}) {
  checkParams({q, r, k0: 1});
  let Kp = [[1, 0], [0, 1]];
  for (let i = 0; i < maxIter; i++) {
    const {Knext, G} = step({Kp, xp: [0, 0], y: 0, q, r});
    const d = Math.max(...Knext.flat().map((v, j) => Math.abs(v - Kp.flat()[j])));
    Kp = Knext;
    if (d < tol * Math.max(1, Math.abs(Kp[0][0]))) return {K: Kp, G, iterations: i + 1};
  }
  throw new RangeError('The Riccati iteration did not converge.');
}

/** Sample autocorrelation of a sequence at lags 0..maxLag (biased, mean removed). */
export function sampleAcf(seq, maxLag) {
  const n = seq.length, m = seq.reduce((a, b) => a + b, 0) / n, c = seq.map(v => v - m);
  const r0 = c.reduce((a, v) => a + v * v, 0) / n;
  return Array.from({length: maxLag + 1}, (_, k) => { let s = 0; for (let i = 0; i + k < n; i++) s += c[i] * c[i + k]; return s / n / r0; });
}

/** Scalar Riccati map for the cobweb (c = 1): k ↦ f²·k·r/(k + r) + q. */
export function scalarMap(f, q, r, k) {
  if (![f, q, r, k].every(Number.isFinite) || q <= 0 || r <= 0 || k < 0) throw new RangeError('Scalar Riccati parameters must be finite, with q, r > 0 and k ≥ 0.');
  return f * f * k * r / (k + r) + q;
}
/** Its positive fixed point: k² + (r(1 − f²) − q)k − qr = 0. */
export function scalarFixedPoint(f, q, r) {
  const b = r * (1 - f * f) - q;
  return (-b + Math.sqrt(b * b + 4 * q * r)) / 2;
}
