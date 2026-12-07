// Per-figure checks, part A. Expected values come from the independent oracles below, not from site code.
// Each oracle is a small separate implementation or a closed form with its derivation in a comment.

// ---------------------------------------------------------------- shared helpers

/** toFixed with values that round to zero shown as 0 (no "-0.000"). */
const fx = (v, d) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
/** The same with the typographic minus sign that most pages use. */
const fxu = (v, d) => fx(v, d).replace(/-/g, '−');
/** All decimal numbers in a displayed string, accepting either minus sign. */
const nums = t => (String(t).replace(/−/g, '-').match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? []).map(Number);
/** Matcher: the numbers in the text equal `want` (in order) within half a unit of `d` decimals (plus a little slack),
 *  and the text otherwise matches `shape` (a RegExp) when given. */
const near = (want, d, shape) => t => {
  if (shape && !shape.test(t)) return false;
  const got = nums(t);
  if (got.length !== want.length) return false;
  return want.every((w, i) => Math.abs(got[i] - w) <= 0.6 * 10 ** -d + 1e-12);
};
const TAU = 2 * Math.PI;

/** Eigenvalues of a real symmetric matrix by cyclic Jacobi sweeps (own implementation), ascending. */
function jacobiEig(A0) {
  const n = A0.length, A = A0.map(r => r.slice());
  for (let sweep = 0; sweep < 200; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-26) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const phi = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(phi), s = Math.sin(phi);
      for (let k = 0; k < n; k++) { const kp = A[k][p], kq = A[k][q]; A[k][p] = c * kp - s * kq; A[k][q] = s * kp + c * kq; }
      for (let k = 0; k < n; k++) { const pk = A[p][k], qk = A[q][k]; A[p][k] = c * pk - s * qk; A[q][k] = s * pk + c * qk; }
    }
  }
  return A.map((r, i) => r[i]).sort((a, b) => a - b);
}
/** 3x3 symmetric Toeplitz [r0 r1 r2] eigenvalues in closed form: u = (1,0,−1)/√2 gives r0 − r2; the symmetric
 *  subspace {(a, b, a)} reduces to [[r0 + r2, √2 r1], [√2 r1, r0]]. */
function toeplitz3Eig([r0, r1, r2]) {
  const m = (2 * r0 + r2) / 2, h = Math.sqrt(((r0 + r2 - r0) / 2) ** 2 + 2 * r1 * r1);
  return [r0 - r2, m - h, m + h].sort((a, b) => a - b);
}

// ---------------------------------------------------------------- acf-estimation
// Custom record x = [2, −1, 3]: lag sums Σ x[n+k]x[n] = 14, −5, 6. Biased r̂ = sums/N, unbiased r̃ = sums/(N−k).
const ACF_X = [2, -1, 3];
const acfSums = x => x.map((_, k) => x.slice(0, x.length - k).reduce((s, v, n) => s + x[n + k] * v, 0));
const acfB = acfSums(ACF_X).map(s => s / ACF_X.length);
const acfU = acfSums(ACF_X).map((s, k) => s / (ACF_X.length - k));
// Correlogram of r̃ on the page's 257-point grid f = 0.5 i/256: P(f) = r̃0 + 2 Σ r̃k cos(2πfk).
const acfCorrUMin = Math.min(...Array.from({length: 257}, (_, i) => { const f = 0.5 * i / 256; return acfU[0] + 2 * acfU.slice(1).reduce((s, r, k) => s + r * Math.cos(TAU * f * (k + 1)), 0); }));
const acfRatio = Math.max(...acfU.slice(1).map(Math.abs)) / acfU[0];
const ACF = {r0: acfB[0], eigB: toeplitz3Eig(acfB)[0], eigU: toeplitz3Eig(acfU)[0], corrU: acfCorrUMin, ratio: acfRatio};

// ---------------------------------------------------------------- arma-shaping
// ARMA(1,1) H(z) = (1 + q z⁻¹)/(1 − p z⁻¹): h[0] = 1, h[k] = (p + q)p^{k−1} for k ≥ 1.
const ARMA_P = 0.5, ARMA_Q = 0.3;
const armaC = [1, 2, 3].map(k => (ARMA_P + ARMA_Q) * ARMA_P ** (k - 1));
// Notch B(z) = 1 − 2ρcos(ω_t) z⁻¹ + ρ² z⁻² with zeros ρe^{±jω_t}; f_t = 0.25 gives ω_t = π/2, so B = [1, 0, ρ²]
// and |B(e^{jπ/2})|² = |1 + ρ² e^{−jπ}|² = (1 − ρ²)².
const NOTCH_RHO = 0.9;
const notchB = [1, -2 * NOTCH_RHO * Math.cos(Math.PI / 2), NOTCH_RHO ** 2];
const notchAt = (1 - NOTCH_RHO ** 2) ** 2;

// ---------------------------------------------------------------- correlation-matrix
// MA(1) u[n] = v[n] + b v[n−1], var v = σ²: r[0] = σ²(1 + b²), r[1] = σ²b. 2×2 R = [[r0, r1], [r1, r0]] has
// eigenvalues r0 ∓ |r1|. PSD P(ω) = σ²|1 + b e^{−jω}|² = σ²(1 + b² + 2b cos ω), so min/max are σ²(1 ∓ |b|)².
const CM_B = 0.5, CM_S2 = 1;
const cmR0 = CM_S2 * (1 + CM_B ** 2), cmR1 = CM_S2 * CM_B;
const CM = {eig: [cmR0 - Math.abs(cmR1), cmR0 + Math.abs(cmR1)], psd: [CM_S2 * (1 - Math.abs(CM_B)) ** 2, CM_S2 * (1 + Math.abs(CM_B)) ** 2]};
// One complex harmonic plus noise: R = B e eᴴ + σ²I (e = steering vector, ‖e‖² = M). Eigenvalues: σ² + MB once
// (eigenvector e, alignment 1), σ² with multiplicity M − 1.
const H_F0 = 0.25, H_B = 1, H_S2 = 0.5, H_M = 4;
const H = {top: H_S2 + H_M * H_B, rest: H_S2, nRest: H_M - 1};

// ---------------------------------------------------------------- decimation-aliasing
// Triangle X(ω) = max(0, 1 − |ω|/ω₀) on [−π, π), 2π-periodic. Y_D(ω) = (1/M) Σ_{k=0}^{M−1} X((ω − 2πk)/M).
// The deviation from the unaliased stretch (1/M)X(ω/M) is taken on the midpoints of 2000 cells of [−π, π].
const DEC_M = 5, DEC_J = 15; // ω₀ = 15π/60 = π/4 > π/5, so the copies overlap
const decW0 = DEC_J * Math.PI / 60;
const wrapPi = u => u - TAU * Math.round(u / TAU);
const triX = w => Math.max(0, 1 - Math.abs(wrapPi(w)) / decW0);
const decY = w => Array.from({length: DEC_M}, (_, k) => triX((w - TAU * k) / DEC_M)).reduce((a, b) => a + b, 0) / DEC_M;
const decDev = Math.max(...Array.from({length: 2000}, (_, i) => { const w = -Math.PI + TAU * (i + 0.5) / 2000; return Math.abs(decY(w) - triX(w / DEC_M) / DEC_M); }));
// π/M = π/5; Mω₀ = 5π/4 (reduced fractions of π).

// ---------------------------------------------------------------- ifir-multistage
// Kaiser: N = ⌈(A − 7.95)/(2.285 Δω)⌉ + 1 with A = −20 log10 min(δp, δs).
// Bellanger: N = ⌈(2/3) log10(1/(10 δp δs)) · 2π/Δω⌉.
const IF_DW = 0.1 * Math.PI, IF_DP = 0.008, IF_DS = 10 ** (-60 / 20);
const ifKaiser = Math.ceil((-20 * Math.log10(Math.min(IF_DP, IF_DS)) - 7.95) / (2.285 * IF_DW)) + 1;
const ifBell = Math.ceil((2 / 3) * Math.log10(1 / (10 * IF_DP * IF_DS)) * TAU / IF_DW);
// IFIR interpolator stopband edge 2π/M − ω_s for the narrow spec (ω_s = 0.065π) and M = 3, in units of π.
const ifEdge = 2 / 3 - 0.065;

// ---------------------------------------------------------------- innovations
// AR(2) with real poles 0.8 and −0.5: u(n) = c1 u(n−1) + c2 u(n−2) + v(n), c1 = 0.3, c2 = 0.4, σ_v² = 1.
// Yule–Walker: r1 = c1 r0 + c2 r1, r2 = c1 r1 + c2 r0, r0 = c1 r1 + c2 r2 + 1 (solved as a 3×3 system).
const IN_C1 = 0.8 + -0.5, IN_C2 = -(0.8 * -0.5), IN_N = 4;
function solve3(A, b) { // Gaussian elimination with partial pivoting
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    const p = M.slice(c).reduce((bi, r, i) => (Math.abs(r[c]) > Math.abs(M[bi][c]) ? i + c : bi), c); [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < 3; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) x[r] = (M[r][3] - [0, 1, 2].filter(k => k > r).reduce((s, k) => s + M[r][k] * x[k], 0)) / M[r][r];
  return x;
}
const inR = (() => { const [r0, r1, r2] = solve3([[1, -IN_C1, -IN_C2], [-IN_C1, 1 - IN_C2, 0], [-IN_C2, -IN_C1, 1]], [1, 0, 0]); const r = [r0, r1, r2]; for (let k = 3; k <= IN_N; k++) r.push(IN_C1 * r[k - 1] + IN_C2 * r[k - 2]); return r; })();
// D: the pivots of R = L D Lᵀ (own LDLᵀ of the N×N Toeplitz matrix).
const inD = (() => {
  const n = IN_N, R = Array.from({length: n}, (_, i) => Array.from({length: n}, (_, j) => inR[Math.abs(i - j)]));
  const L = Array.from({length: n}, () => new Array(n).fill(0)), D = new Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    D[j] = R[j][j] - L[j].slice(0, j).reduce((s, l, k) => s + l * l * D[k], 0); L[j][j] = 1;
    for (let i = j + 1; i < n; i++) L[i][j] = (R[i][j] - L[i].slice(0, j).reduce((s, l, k) => s + l * L[j][k] * D[k], 0)) / D[j];
  }
  return D;
})();
// Two-step prediction from ≥ 2 past samples of an AR(2): error = v(n+1) + c1 v(n), so MSE = σ²(1 + c1²).
const inMse2 = 1 + IN_C1 ** 2;

// ---------------------------------------------------------------- kalman-predictor
// Constant-velocity model: F = [[1, 1], [0, 1]], C = [1, 0], Q₁ = q[[1/3, 1/2], [1/2, 1]], Q₂ = r, K(1,0) = k0·I.
// One-step predictor: S = C K Cᵀ + Q₂, G = F K Cᵀ / S, K(n) = K − K Cᵀ C K / S, K(n+1,n) = F K(n) Fᵀ + Q₁.
function kalmanStep(K, q, r) {
  const S = K[0][0] + r, G = [(K[0][0] + K[1][0]) / S, K[1][0] / S];
  const Kf = [[K[0][0] - K[0][0] * K[0][0] / S, K[0][1] - K[0][0] * K[0][1] / S], [K[1][0] - K[1][0] * K[0][0] / S, K[1][1] - K[1][0] * K[0][1] / S]];
  const FK = [[Kf[0][0] + Kf[1][0], Kf[0][1] + Kf[1][1]], Kf[1]];
  const Kn = [[FK[0][0] + FK[0][1] + q / 3, FK[0][1] + q / 2], [FK[1][0] + FK[1][1] + q / 2, FK[1][1] + q]];
  return {G, Kn};
}
function kalmanGain(q, r, k0, n) { let K = [[k0, 0], [0, k0]], G; for (let i = 1; i <= n; i++) ({G, Kn: K} = kalmanStep(K, q, r)); return G; }
const KF_Q = 0.2, KF_R = 1, KF_K0 = 1, KF_N = 3;
const kfG = kalmanGain(KF_Q, KF_R, KF_K0, KF_N);
const kfGinf = kalmanGain(KF_Q, KF_R, KF_K0, 5000); // the Riccati iteration converges geometrically
const vecMatch = (g, d) => near(g, d, /^\[[^\]]+\]ᵀ$/);

// ---------------------------------------------------------------- levinson-durbin
// r = [4, 2, −1]. Γ1 = −r1/r0, P1 = (1 − Γ1²)r0; Δ1 = r2 + a1[1] r1, Γ2 = −Δ1/P1, P2 = (1 − Γ2²)P1;
// a2 = [1, Γ1 + Γ2Γ1, Γ2]. Zeros of z² + a2[1]z + a2[2].
const LD_R = [4, 2, -1];
const ld = (() => {
  const r = LD_R, g1 = -r[1] / r[0], P1 = (1 - g1 * g1) * r[0], D1 = r[2] + g1 * r[1], g2 = -D1 / P1, P2 = (1 - g2 * g2) * P1;
  const a1 = g1 + g2 * g1, a2 = g2, disc = a1 * a1 - 4 * a2;
  const zmax = disc < 0 ? Math.sqrt(a2) : Math.max(Math.abs((-a1 + Math.sqrt(disc)) / 2), Math.abs((-a1 - Math.sqrt(disc)) / 2));
  return {g2, P2, eig: toeplitz3Eig(r)[0], zmax};
})();

// ---------------------------------------------------------------- m-channel-filter-bank
// DFT bank, M channels, N-tap real prototype, per block of M inputs (complex × real = 2 real multiplies):
// every filter at full rate 2·M·M·N; kept outputs only 2·M·N; polyphase (N real) + direct M-point DFT (2M²).
const MC_M = 4, MC_N = 20;
const mcCounts = {full: 2 * MC_M * MC_M * MC_N, kept: 2 * MC_M * MC_N, poly: MC_N + 2 * MC_M * MC_M};
// All-pass A(z) = (a + z⁻¹)/(1 + a z⁻¹): group delay by numerical differentiation of the unwrapped phase.
const AP_A = -0.6;
const apPhase = w => { const n = [AP_A + Math.cos(w), -Math.sin(w)], d = [1 + AP_A * Math.cos(w), -AP_A * Math.sin(w)]; return Math.atan2(n[1], n[0]) - Math.atan2(d[1], d[0]); };
const apDelay = w => { const h = 1e-5, a = w - h, b = w + h; let dp = apPhase(b) - apPhase(a); dp -= TAU * Math.round(dp / TAU); return -dp / (2 * h); };
const apD = [apDelay(0), apDelay(Math.PI)];

// ---------------------------------------------------------------- periodogram
// Real white Gaussian x[n] ~ N(0, σ²): I(0) = (Σ x)²/L = σ² χ²₁, mean σ², variance 2σ⁴; the mean of K
// independent block periodograms has variance 2σ⁴/K.
const PG_K = 4, PG_L = 10, PG_S = 2;
const pg = {total: PG_K * PG_L, power: PG_S ** 2, vFull: 2 * PG_S ** 4, vAvg: 2 * PG_S ** 4 / PG_K};
// White N(0, 1), rectangular taper, N samples: E P̂(f) = 1 and Var P̂(f) = 1 + |(1/N) Σ e^{−j4πfn}|²
// (the second term is the |E X²|²/N² of a real Gaussian); the large-N value is P² = 1 inside (0, ½).
const PF_N = 16, PF_J = 1, PF_F = PF_J / (4 * PF_N); // probe snapped to the grid j/(4N)
const pfVar = (() => { let re = 0, im = 0; for (let n = 0; n < PF_N; n++) { re += Math.cos(2 * TAU * PF_F * n); im -= Math.sin(2 * TAU * PF_F * n); } return 1 + (re * re + im * im) / PF_N ** 2; })();
const sig4 = v => v.toPrecision(4);

// ---------------------------------------------------------------- pisarenko-music
// Three complex harmonics (f = −0.21, 0.08, 0.27; A = 1, 0.8, 0.5; σ² = 0.2), M = 5.
// R = Σ Aᵢ² e(fᵢ)e(fᵢ)ᴴ + σ²I: trace M(ΣAᵢ² + σ²); M − p noise eigenvalues equal σ²; the signal eigenvalues are
// σ² plus the eigenvalues of the p×p Hermitian matrix Gᵢₖ = Aᵢ Aₖ e(fᵢ)ᴴe(fₖ), computed here from its real 2p×2p
// embedding [[Re, −Im], [Im, Re]] (each eigenvalue appears twice).
const PM = {f: [-0.21, 0.08, 0.27], A: [1, 0.8, 0.5], s2: 0.2, M: 5};
const pmTrace = PM.M * (PM.A.reduce((s, a) => s + a * a, 0) + PM.s2);
const pmSignal = (() => {
  const p = PM.f.length, re = [], im = [];
  for (let i = 0; i < p; i++) { re.push([]); im.push([]); for (let k = 0; k < p; k++) {
    let sr = 0, si = 0; for (let m = 0; m < PM.M; m++) { const t = TAU * (PM.f[k] - PM.f[i]) * m; sr += Math.cos(t); si += Math.sin(t); }
    re[i].push(PM.A[i] * PM.A[k] * sr); im[i].push(PM.A[i] * PM.A[k] * si);
  } }
  const big = Array.from({length: 2 * p}, (_, i) => Array.from({length: 2 * p}, (_, j) => (i < p ? (j < p ? re[i][j] : -im[i][j - p]) : (j < p ? im[i - p][j] : re[i - p][j - p]))));
  return jacobiEig(big).filter((_, i) => i % 2 === 0).map(v => v + PM.s2);
})();
// Finite-data card: Rayleigh limit 1/N against the separation Δ; noise level σ² = 10^(−SNR/10).
const FN_N = 64, FN_SEP = 0.05, FN_SNR = 10;

// ---------------------------------------------------------------- the checks

export const FIGURES_A = {
  'visualizations/acf-estimation.html': [{
    name: 'custom record [2, −1, 3]: 1/N and 1/(N−k) lags, Toeplitz eigenvalues, correlogram minimum',
    readouts: ['#out-r0', '#out-eigb', '#out-eigu', '#out-corru', '#out-ratio'],
    input: [{select: '#model', value: 'custom'}, {fill: '#custom', value: '2, -1, 3'}],
    expect: {
      '#out-r0': fx(ACF.r0, 4),
      '#out-eigb': near([ACF.eigB], 4),
      '#out-eigu': near([ACF.eigU], 4),
      '#out-corru': near([ACF.corrU], 4),
      '#out-ratio': fx(ACF.ratio, 3),
    },
    reset: [{click: '#reset'}],
  }],

  'visualizations/ar-spectral-estimation.html': [{
    name: 'white noise: true order 0 and every true AR coefficient 0',
    readouts: ['#pick-true', '#order-p-value', '#coef-body tr:nth-child(2) td'],
    input: [{select: '#process', value: 'white'}, {range: '#order-p', value: 3}],
    expect: {'#pick-true': 'p = 0', '#order-p-value': '3', '#coef-body tr:nth-child(2) td': fx(0, 4)},
    reset: [{click: '#reset'}],
  }, {
    name: 'MA(1): no finite AR order, so no true AR coefficients',
    readouts: ['#pick-true', '#order-p-value', '#coef-body tr:nth-child(1) td'],
    input: [{select: '#process', value: 'ma1'}],
    expect: {'#pick-true': 'none (not AR)', '#coef-body tr:nth-child(1) td': 'n/a'},
    reset: [{click: '#reset'}],
  }],

  'visualizations/arma-shaping.html': [{
    name: 'ARMA(1,1) p = 0.5, q = 0.3: first three impulse-response taps (p + q)p^{k−1}',
    readouts: ['#i-c', '#ip-value', '#iq-value'],
    input: [{range: '#ip', value: 0.5}, {range: '#iq', value: 0.3}],
    expect: {'#i-c': armaC.map(v => fxu(v, 4)).join(', '), '#ip-value': '0.5', '#iq-value': '0.3'},
    reset: [{ click: 'section:has(#ip) [data-reset]' }],
  }, {
    name: 'notch at f_t = 0.25 with ρ = 0.9: taps [1, 0, ρ²] and P_x at the tone (1 − ρ²)²',
    readouts: ['#n-b', '#n-at'],
    input: [{range: '#nt', value: 0.25}, {range: '#nr', value: NOTCH_RHO}],
    expect: {'#n-b': notchB.map(v => fxu(v, 3)).join(', '), '#n-at': near([notchAt], 4)},
    reset: [{ click: 'section:has(#nt) [data-reset]' }],
  }],

  'visualizations/correlation-matrix.html': [{
    name: 'MA(1) b = 0.5, M = 2: eigenvalues r0 ∓ |r1| and PSD range σ²(1 ∓ |b|)²',
    readouts: ['#m-eig', '#m-rank', '#p-range'],
    input: [{select: '#model', value: 'ma1'}, {range: '#mb', value: CM_B}, {range: '#mM', value: 2}],
    expect: {'#m-eig': near(CM.eig, 4), '#m-rank': '2 of 2', '#p-range': near(CM.psd, 3)},
    reset: [{ click: 'section:has(#model) [data-reset]' }],
  }, {
    name: 'harmonic + noise, M = 4: top eigenvalue σ² + MB, the rest σ², steering alignment 1',
    readouts: ['#h-top', '#h-rest', '#h-align', '#h-rank'],
    input: [{range: '#hf0', value: H_F0}, {range: '#hB', value: H_B}, {range: '#hs2', value: H_S2}, {range: '#hM', value: H_M}],
    expect: {
      '#h-top': near([H.top, H.top], 4),
      '#h-rest': near([H.rest, H.rest, H.nRest], 4, /^[\d.]+ to [\d.]+ \(\d+ of them\)$/),
      '#h-align': fx(1, 6),
      '#h-rank': `${H_M} of ${H_M}`,
    },
    reset: [{ click: 'section:has(#hf0) [data-reset]' }],
  }],

  'visualizations/decimation-aliasing.html': [{
    name: 'M = 5, ω₀ = π/4 triangle: limit π/5, stretch 5π/4, aliasing, folded-copy deviation',
    readouts: ['#out-limit', '#out-stretch', '#out-alias', '#out-dev'],
    input: [{range: '#factor', value: DEC_M}, {range: '#edge', value: DEC_J}],
    expect: {'#out-limit': 'π/5', '#out-stretch': '5π/4', '#out-alias': 'yes', '#out-dev': near([decDev], 4)},
    reset: [{click: '#reset'}],
  }],

  'visualizations/ifir-multistage.html': [{
    name: 'Δω = 0.1π, 60 dB, δp = 0.008: Kaiser and Bellanger length formulas',
    readouts: ['#l-kaiser', '#l-bell', '#ldw-value'],
    input: [{range: '#ldw', value: 0.1}, {range: '#lA', value: 60}],
    expect: {'#l-kaiser': String(ifKaiser), '#l-bell': String(ifBell), '#ldw-value': '0.100'},
    reset: [{ click: 'section:has(#ldw) [data-reset]' }],
  }, {
    name: 'narrow spec, stretch M = 3: I(z) stopband edge 2π/M − ω_s',
    readouts: ['#i-edge', '#iM-value'],
    input: [{select: '#ispec', value: 'narrow'}, {range: '#iM', value: 3}],
    expect: {'#i-edge': `${fx(ifEdge, 2)}π`, '#iM-value': '3'},
    reset: [{ click: 'section:has(#ispec) [data-reset]' }],
  }],

  'visualizations/innovations.html': [{
    name: 'AR(2) real poles 0.8, −0.5, N = 4: r[0..2], LDLᵀ pivots, two-step prediction MSE',
    readouts: ['#i-r', '#i-D', '#s-mse'],
    input: [{select: '#ipreset', value: 'ar2r'}, {range: '#iN', value: IN_N}, {select: '#is', value: '2'}],
    expect: {
      '#i-r': near(inR.slice(0, 3), 3),
      '#i-D': near(inD, 3),
      '#s-mse': near([inMse2, inR[0]], 4, /^[\d.]+ \(from [\d.]+\)$/),
    },
    reset: [{ click: 'section:has(#ipreset) [data-reset]' }, { click: 'section:has(#is) [data-reset]' }],
  }],

  'visualizations/kalman-predictor.html': [{
    name: 'q = 0.2, Q₂ = 1, k₀ = 1, two steps: predictor gain G(3) and the Riccati fixed-point gain',
    readouts: ['#out-n', '#out-g', '#out-ginf'],
    input: [{select: '#q', value: String(KF_Q)}, {select: '#r', value: String(KF_R)}, {select: '#k0', value: String(KF_K0)}, {click: '#step', times: KF_N - 1}],
    expect: {'#out-n': `${KF_N} of 60`, '#out-g': vecMatch(kfG, 4), '#out-ginf': vecMatch(kfGinf, 4)},
    reset: [{click: '#reset'}],
  }],

  'visualizations/levinson-durbin.html': [{
    name: 'typed r = [4, 2, −1]: Γ₂, P₂, smallest Toeplitz eigenvalue, largest |zero|',
    readouts: ['#out-status', '#out-p', '#out-eig', '#out-zero', '#out-gamma'],
    input: [{select: '#source', value: 'custom'}, {fill: '#custom', value: '4, 2, -1'}, {range: '#inspect', value: 2}],
    expect: {
      '#out-status': 'Valid: positive definite',
      '#out-p': near([ld.P2, ld.P2 / LD_R[0]], 4, /^[\d.]+ \([\d.]+\)$/),
      '#out-eig': near([ld.eig], 4),
      '#out-zero': near([ld.zmax], 4),
      '#out-gamma': t => t.startsWith('Γ₂ = ') && near([ld.g2], 4)(t.slice(5)),
    },
    reset: [{click: '#reset'}],
  }],

  'visualizations/m-channel-filter-bank.html': [{
    name: 'DFT bank M = 4, N = 20: multiply counts per block',
    readouts: ['#d-full', '#d-kept', '#d-poly'],
    input: [{range: '#dM', value: MC_M}, {range: '#dN', value: MC_N}],
    expect: {'#d-full': String(mcCounts.full), '#d-kept': String(mcCounts.kept), '#d-poly': String(mcCounts.poly)},
    reset: [{ click: 'section:has(#dM) [data-reset]' }],
  }, {
    name: 'all-pass a = −0.6: group delay at ω = 0 and π',
    readouts: ['#a-delay', '#aa-value'],
    input: [{range: '#aa', value: AP_A}],
    expect: {'#a-delay': near(apD, 3, /^[\d.]+ and [\d.]+$/), '#aa-value': fxu(AP_A, 2)},
    reset: [{ click: 'section:has(#aa) [data-reset]' }],
  }],

  'visualizations/periodogram.html': [{
    name: 'K = 4, L = 10, σ = 2: N, σ², variance 2σ⁴ and 2σ⁴/K',
    readouts: ['#total', '#true-power', '#single-variance', '#average-variance'],
    input: [{fill: '#blocks', value: String(PG_K)}, {fill: '#length', value: String(PG_L)}, {fill: '#sigma', value: String(PG_S)}],
    expect: {'#total': String(pg.total), '#true-power': fx(pg.power, 3), '#single-variance': fx(pg.vFull, 3), '#average-variance': fx(pg.vAvg, 3)},
    reset: [{click: '#reset'}],
  }, {
    name: 'white noise, N = 16, probe f = 1/64: exact mean 1 and variance 1 + |Σe^{−j4πfn}/N|²',
    readouts: ['#pf-f-value', '#pf-psd', '#pf-mean', '#pf-var', '#pf-asym'],
    input: [{select: '#pf-process', value: 'white'}, {select: '#pf-n', value: String(PF_N)}, {range: '#pf-f', value: 0.031}],
    expect: {'#pf-f-value': fx(PF_F, 4), '#pf-psd': sig4(1), '#pf-mean': sig4(1), '#pf-var': sig4(pfVar), '#pf-asym': sig4(1)},
    reset: [{click: '#pf-reset'}],
  }],

  'visualizations/pisarenko-music.html': [{
    name: 'three harmonics, M = 5: trace, noise and signal eigenvalues, Pisarenko recovers the frequencies',
    readouts: ['#m-sum', '#m-trace', '#m-noise', '#m-signal', '#p-freqs', '#p-true', '#u-count'],
    input: [{select: '#mpreset', value: 'three'}, {range: '#mM', value: PM.M}],
    expect: {
      '#m-sum': fx(pmTrace, 4),
      '#m-trace': fx(pmTrace, 4),
      '#m-noise': Array(PM.M - PM.f.length).fill(fx(PM.s2, 4)).join(', '),
      '#m-signal': near(pmSignal, 3),
      '#p-freqs': [...PM.f].sort((a, b) => a - b).map(v => fxu(v, 6)).join(', '),
      '#p-true': [...PM.f].sort((a, b) => a - b).map(v => fxu(v, 6)).join(', '),
      '#u-count': String(PM.M - PM.f.length),
    },
    reset: [{ click: 'section:has(#mpreset) [data-reset]' }],
  }, {
    name: 'finite data N = 64, Δ = 0.05, 10 dB: Rayleigh limit 1/N and the noise level σ²',
    readouts: ['#f-ray', '#fN-value', '#fsep-value'],
    input: [{range: '#fN', value: FN_N}, {range: '#fsep', value: FN_SEP}, {range: '#fsnr', value: FN_SNR}],
    expect: {
      '#f-ray': `${fx(1 / FN_N, 4)} against ${fx(FN_SEP, 3)}`,
      '#f-noise': t => t.endsWith(`(σ_w² = ${fx(10 ** (-FN_SNR / 10), 4)})`),
      '#fN-value': String(FN_N),
    },
    reset: [{ click: 'section:has(#fN) [data-reset]' }],
  }],
};

// Oracle values, exported for the cross-check script only.
export const ORACLES_A = {ACF, armaC, notchB, notchAt, CM, H, decDev, ifKaiser, ifBell, ifEdge, inR, inD, inMse2, kfG, kfGinf, ld, mcCounts, apD, pg, PF_F, pfVar, pmTrace, pmSignal};
