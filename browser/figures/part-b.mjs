// Per-figure checks, part B. Expected values come from the independent oracles below, not from site code.
// Each oracle is a small separate implementation (or a closed form with its derivation in a comment); the display
// formats (toFixed digits, unicode minus "−", separators, wording) mirror the pages' render code.

const MINUS = '−';
const um = s => String(s).replace(/-/g, MINUS);
/** Fixed-point with the pages' convention: values that round to zero print as 0, minus signs are unicode. */
const fx = (v, d) => um((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d));
/** Parse the first number in a display string (accepts unicode minus). */
const numIn = t => { const m = String(t).replace(/−/g, '-').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i); return m ? Number(m[0]) : NaN; };
const near = (want, tol) => t => Math.abs(numIn(t) - want) <= tol;

// ---------------------------------------------------------------- polyphase-noble

/** Smallest n0 in 1..M with n0·L ≡ 1 (mod M), and n1 = (n0·L − 1)/M, so n0·L − n1·M = 1. */
function bezoutPair(L, M) {
  for (let n0 = 1; n0 <= M; n0++) if (((n0 * L) % M) === (1 % M)) return { n0, n1: (n0 * L - 1) / M };
  throw new Error('not coprime');
}
/** Integers print plainly, other values with at most 4 decimals (the page's operation-count format). */
const countText = v => (Number.isInteger(v) ? um(String(v)) : um(String(+v.toFixed(4))));
/** Multiplications per input sample for ↑L, H (N taps), ↓M: direct filtering runs at rate LF with N taps per output
 *  of the filter (N·L per input); Type I polyphase after ↑L saves M (N·L/M); Type II before ↓M saves L (N); fully
 *  polyphase saves both (N/M). */
function fracCounts(N, L, M) { return { direct: N * L, t1: (N * L) / M, t2: N, full: N / M }; }
const H_DEFAULT_TAPS = '0.9, -0.3, 0.55, 0.2, -0.45, 0.7, 0.1, -0.25, 0.35, 0.05, -0.15'.split(/[\s,]+/).filter(Boolean).length; // 11
const FRAC = (() => {
  const L = 5, M = 3, { n0, n1 } = bezoutPair(L, M), C = fracCounts(H_DEFAULT_TAPS, L, M);
  return {
    bez: `n₀ = ${n0}, n₁ = ${n1}: ${n0}·${L} − ${n1}·${M} = 1`,
    split: `z^−1 = z^−${n0 * L} · z^${n1 * M}`.replace('z^0', '1'),
    direct: countText(C.direct), t1: countText(C.t1), t2: countText(C.t2), full: countText(C.full),
  };
})();
/** G(z^M) of a K-tap G has taps at 0, M, …, (K − 1)M: (K − 1)M + 1 taps. */
const expandedLength = (K, M) => (K - 1) * M + 1;
const G_TAPS = '0.6, 1, -0.4'.split(/[\s,]+/).filter(Boolean).length; // 3
const zeroDiff = t => t === '0' || (Number.isFinite(numIn(t)) && Math.abs(numIn(t)) <= 1e-12);

// ---------------------------------------------------------------- prediction

/** Solve the M×M Toeplitz normal equations R c = r for r[k] = σ²ρ^|k| by Gaussian elimination. */
function wienerPredictor(rho, variance, M) {
  const r = k => variance * rho ** Math.abs(k);
  const A = Array.from({ length: M }, (_, i) => [...Array.from({ length: M }, (_, j) => r(i - j)), r(i + 1)]);
  for (let c = 0; c < M; c++) {
    let p = c; for (let i = c + 1; i < M; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = 0; i < M; i++) if (i !== c) { const f = A[i][c] / A[c][c]; for (let j = c; j <= M; j++) A[i][j] -= f * A[c][j]; }
  }
  const coef = A.map((row, i) => row[M] / row[i]);
  const mse = variance - coef.reduce((s, v, i) => s + v * r(i + 1), 0);
  return { coef, mse };
}
const PRED = (() => {
  // M = 2, ρ = 0.8, σ² = 2, nearest observation 1.5. Only the nearest sample's value is supplied, so the displayed
  // prediction is c₁·1.5 (the other coefficients come out zero for this AR(1) covariance).
  const { coef, mse } = wienerPredictor(0.8, 2, 2);
  const f3 = v => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);
  return { prediction: (coef[0] * 1.5).toFixed(4), mse: mse.toFixed(4), coefficients: coef.map(f3).join(', ') };
})();

// ---------------------------------------------------------------- qmf-perfect-reconstruction

/** 2×2 polynomial-matrix product (entries are coefficient arrays in z⁻¹). */
const pmul = (p, q) => { const o = new Array(p.length + q.length - 1).fill(0); p.forEach((a, i) => q.forEach((b, j) => { o[i + j] += a * b; })); return o; };
const padd = (p, q) => Array.from({ length: Math.max(p.length, q.length) }, (_, i) => (p[i] ?? 0) + (q[i] ?? 0));
const psub = (p, q) => padd(p, q.map(v => -v));
const trim = p => { const o = p.slice(); while (o.length > 1 && Math.abs(o.at(-1)) < 1e-14) o.pop(); return o; };
/** Coefficients of z⁻ᵏ as text: "1 + z⁻¹", "−2", "−2z⁻¹". */
function polyStr(p) {
  const sup = n => String(n).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  const terms = p.map((v, k) => [+v.toFixed(3), k]).filter(([v]) => v !== 0);
  if (!terms.length) return '0';
  return terms.map(([v, k], i) => {
    const a = Math.abs(v), coef = k && a === 1 ? '' : String(a), z = k === 0 ? '' : k === 1 ? 'z⁻¹' : `z⁻${sup(k)}`;
    return `${i === 0 ? (v < 0 ? MINUS : '') : v < 0 ? ` ${MINUS} ` : ' + '}${coef}${z}`;
  }).join('');
}
const QMF = (() => {
  // Butterfly only: E(z) = [[1, 1], [1, −1]], det E = −1 − 1 = −2 = c·z^−m with c = −2, m = 0.
  // adj E · E = det E · I = −2·z^−0·I. Analysis filters h_k[2n] = E_k0[n], h_k[2n+1] = E_k1[n]: H₀ = 1 + z⁻¹, H₁ = 1 − z⁻¹.
  // The bank delay is n₀ = 2m + 1 = 1.
  const E = [[[1], [1]], [[1], [-1]]];
  const det = trim(psub(pmul(E[0][0], E[1][1]), pmul(E[0][1], E[1][0])));
  const c = det[0], m = 0;
  const H = E.map(([e0, e1]) => { const h = []; e0.forEach((v, i) => { h[2 * i] = v; }); e1.forEach((v, i) => { h[2 * i + 1] = v; }); return Array.from(h, v => v ?? 0); });
  const row = r => `[${r.map(polyStr).join(', ')}]`;
  return {
    fdet: polyStr(det), fp: `${um(String(c))}·z^−${m}·I`, er0: row(E[0]), er1: row(E[1]),
    h0: `H₀(z) = ${polyStr(H[0])}`, h1: `H₁(z) = ${polyStr(H[1])}`,
    status: `det E = ${um(String(c))}·z^−${m}, so R = adj E is FIR and R(z)E(z) = ${um(String(c))}·z^−${m}·I. The bank output is x̂[n] = ${um(String(c))}·x[n − ${2 * m + 1}], with n₀ = 2m + 1 = ${2 * m + 1}, checked on a seeded input of 48 samples.`,
  };
})();

// ---------------------------------------------------------------- sampling-aliasing

/** Fold a real cosine frequency into [0, fs/2]: reduce modulo fs, then reflect about fs/2. */
function foldHz(f, fs) { const r = ((f % fs) + fs) % fs; return r > fs / 2 ? fs - r : r; }
const condition = (f, fs) => (2 * f < fs ? 'Below Nyquist' : 2 * f === fs ? 'At Nyquist' : 'Aliased / above Nyquist');
const ALIAS = (() => {
  const f = 73, fs = 30, N = 24; // 73 mod 30 = 13 ≤ 15, so it folds to 13 Hz
  return {
    nyquist: `${(fs / 2).toFixed(2)} Hz`, alias: `${foldHz(f, fs).toFixed(2)} Hz`, condition: condition(f, fs),
    desc: `${N} samples over ${((N - 1) / fs).toFixed(3)} seconds. Input ${f} Hz; folded frequency ${foldHz(f, fs).toFixed(3)} Hz. Blue line is the sample sequence; orange circles mark actual samples.`,
  };
})();
const ALIAS2 = { f: 18, fs: 36 }; // exactly fs/2: 18 Hz folds to itself, at Nyquist

// ---------------------------------------------------------------- sparse-recovery

const col = (X, j) => X.map(r => r[j]);
const dotv = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
/** Rank by Gaussian elimination with partial pivoting. */
function rankOf(X, tol = 1e-10) {
  const A = X.map(r => r.slice()); let rk = 0;
  for (let c = 0; c < A[0].length && rk < A.length; c++) {
    let p = rk; for (let i = rk + 1; i < A.length; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < tol) continue;
    [A[rk], A[p]] = [A[p], A[rk]];
    for (let i = rk + 1; i < A.length; i++) { const f = A[i][c] / A[rk][c]; for (let j = c; j < A[0].length; j++) A[i][j] -= f * A[rk][j]; }
    rk++;
  }
  return rk;
}
/** Spark: the smallest number of linearly dependent columns, first such set in lexicographic order. */
function sparkOf(X) {
  const l = X[0].length, sub = idx => X.map(r => idx.map(j => r[j]));
  const combos = (k, start = 0, acc = []) => (k === 0 ? [acc] : Array.from({ length: l - start }, (_, i) => combos(k - 1, start + i + 1, [...acc, start + i])).flat());
  for (let k = 1; k <= l; k++) for (const idx of combos(k)) if (rankOf(sub(idx)) < k) return { spark: k, columns: idx };
  return { spark: Infinity, columns: null };
}
function mutualCoherence(X) {
  const l = X[0].length; let mu = 0, pair = null;
  for (let i = 0; i < l; i++) for (let j = i + 1; j < l; j++) {
    const a = col(X, i), b = col(X, j), v = Math.abs(dotv(a, b)) / Math.sqrt(dotv(a, a) * dotv(b, b));
    if (v > mu + 1e-12) { mu = v; pair = [i, j]; }
  }
  return { mu, pair };
}
const SPARK = (() => {
  // "Two parallel columns": column 2 = 2 × column 1, so spark = 2 and μ = 1, 1 + 1/μ = 2.
  const X = [[1, 2, 0, 0.3], [-1, -2, 1, 0.7], [0.5, 1, 1, -0.4]];
  const s = sparkOf(X), c = mutualCoherence(X), b = 1 + 1 / c.mu;
  return {
    rank: String(rankOf(X)), spark: `${s.spark}: columns ${s.columns.map(j => j + 1).join(', ')}`,
    mu: `${fx(c.mu, 4)}: columns ${c.pair.map(j => j + 1).join(' and ')}`, bound: `${fx(b, 3)}, ${fx(b / 2, 3)}`,
  };
})();

// ---------------------------------------------------------------- sparse-greedy

/** Matching pursuit on the coherent 3 × 4 example, written out directly: columns e₁, e₂, (2, 1, 2)/3 and
 *  (10, 13, 10)/√369, y = 1.2e₁ + e₂. Each iteration selects the largest |x_jᵀr| (first index on ties) and subtracts
 *  that projection. */
const GREEDY = (() => {
  const q = Math.sqrt(369), cols = [[1, 0, 0], [0, 1, 0], [2 / 3, 1 / 3, 2 / 3], [10 / q, 13 / q, 10 / q]];
  let r = [1.2, 1, 0]; const picks = [];
  for (let k = 0; k < 4; k++) {
    const c = cols.map(x => dotv(x, r)); let j = 0; c.forEach((v, i) => { if (Math.abs(v) > Math.abs(c[j]) + 1e-12) j = i; });
    picks.push(j); r = r.map((v, i) => v - c[j] * cols[j][i]);
  }
  const used = [...new Set(picks)].sort((a, b) => a - b), last = picks[3];
  return {
    pick: `column ${last + 1}${picks.slice(0, 3).includes(last) ? ', selected again' : ''}${last <= 1 ? '' : ', not in the support of θ₀'}`,
    support: `{${used.map(j => j + 1).join(', ')}}`, rnorm: fx(Math.hypot(...r), 4),
  };
})();

// ---------------------------------------------------------------- sparse-algorithms

/** One ISTA step on the 3 × 2 example (X = [1 0.4; 0.2 1; 0.6 −0.3], y = (1.6, 0.1, 0.9), θ⁽⁰⁾ = (−1.2, 1.6)) for
 *  J(θ) = ½‖y − Xθ‖² + λ‖θ‖₁ with λ = 0.5: μ = 1/λ_max(XᵀX) from the 2 × 2 closed form, v = θ⁽⁰⁾ − μXᵀ(Xθ⁽⁰⁾ − y),
 *  θ⁽¹⁾ = soft threshold of v at μλ. The minimizer has θ̂₂ = 0 and θ̂₁ = (x₁ᵀy − λ)/‖x₁‖² (the page states it). */
const ISTA2 = (() => {
  const X = [[1, 0.4], [0.2, 1], [0.6, -0.3]], y = [1.6, 0.1, 0.9], th = [-1.2, 1.6], lam = 0.5;
  const a = X.reduce((s, r) => s + r[0] * r[0], 0), d = X.reduce((s, r) => s + r[1] * r[1], 0), b = X.reduce((s, r) => s + r[0] * r[1], 0);
  const mu = 1 / ((a + d) / 2 + Math.sqrt(((a - d) / 2) ** 2 + b * b)), tau = mu * lam;
  const res = X.map((r, i) => r[0] * th[0] + r[1] * th[1] - y[i]), g = [0, 1].map(j => X.reduce((s, r, i) => s + r[j] * res[i], 0));
  const v = th.map((t, j) => t - mu * g[j]), next = v.map(z => (z > tau ? z - tau : z < -tau ? z + tau : 0));
  const x1y = X.reduce((s, r, i) => s + r[0] * y[i], 0), hat = [(x1y - lam) / a, 0];
  const p = w => `(${w.map(z => fx(z, 3)).join(', ')})`;
  return { tau: fx(tau, 4), v: p(v), theta: p(next), hat: p(hat) };
})();

/** One gradient step on f(θ) = log(1 + e^θ) + 0.1θ² from θ⁽⁰⁾ = 3 with μ = 1.5: f′(θ) = 1/(1 + e^{−θ}) + 0.2θ, so
 *  θ⁽¹⁾ = 3 − 1.5f′(3); the next iterate after that is θ⁽¹⁾ − 1.5f′(θ⁽¹⁾). */
const GD1STEP = (() => {
  const df = t => 1 / (1 + Math.exp(-t)) + 0.2 * t, mu = 1.5, t1 = 3 - mu * df(3);
  return { theta: fx(t1, 4), slope: fx(df(t1), 4), next: fx(t1 - mu * df(t1), 4) };
})();

// ---------------------------------------------------------------- spectral-leakage

/** One-sided coherent-gain amplitude spectrum of a windowed cosine, by a direct DFT. */
function leakage(N, f, win) {
  const w = Array.from({ length: N }, (_, n) => (win === 'hann' ? 0.5 * (1 - Math.cos(2 * Math.PI * n / (N - 1))) : 1));
  const x = Array.from({ length: N }, (_, n) => w[n] * Math.cos(2 * Math.PI * f * n)), S = w.reduce((a, b) => a + b, 0);
  let best = { k: 0, a: -1 };
  for (let k = 0; k <= N / 2; k++) {
    let re = 0, im = 0; for (let n = 0; n < N; n++) { re += x[n] * Math.cos(2 * Math.PI * k * n / N); im -= x[n] * Math.sin(2 * Math.PI * k * n / N); }
    const a = (k === 0 || k === N / 2 ? 1 : 2) * Math.hypot(re, im) / S; if (a > best.a) best = { k, a };
  }
  return { peakBin: best.k, peak: best.a, sum: S };
}
const LEAK_ON = (() => {
  // Default f = 0.171875 = 5.5/32. "Set to exact DFT bin" rounds 5.5 → 6, so f = 6/32 = 0.1875: the rectangular
  // window then puts N/2 = 16 into bin 6 and nothing elsewhere, amplitude 2·16/32 = 1, offset 0 bins.
  const N = 32, f = Math.round(0.171875 * N) / N, L = leakage(N, f, 'rectangular');
  return { spacing: (1 / N).toFixed(5), offset: `${Math.abs(N * f - Math.round(N * f)).toFixed(3)} bins`, peak: L.peak.toFixed(4),
    summary: `Largest bin ${L.peakBin} at ${(L.peakBin / N).toFixed(5)} cycles/sample. Window sum ${L.sum.toFixed(3)}. The graph is one-sided coherent-gain-corrected amplitude, not a PSD.` };
})();
const LEAK_HANN = (() => {
  // Hann at the default half-bin offset; symmetric Hann sum = (N − 1)/2 = 15.5.
  const N = 32, L = leakage(N, 0.171875, 'hann');
  return { peak: L.peak, summary: `Largest bin ${L.peakBin} at ${(L.peakBin / N).toFixed(5)} cycles/sample. Window sum ${L.sum.toFixed(3)}. The graph is one-sided coherent-gain-corrected amplitude, not a PSD.` };
})();

// ---------------------------------------------------------------- spectrogram

/** Frames start at s = H − L, …, N − H (every sample covered L/H times): (N + L)/H − 1 frames. */
const stftFrames = (N, L, H) => (N + L) / H - 1;
/** Half-power full width of the rectangular window's |W(f)|² = sin²(πfL)/sin²(πf), by bisection on (0, 1/L). */
function rectHalfPowerWidth(L) {
  const W2 = f => (f === 0 ? L * L : (Math.sin(Math.PI * f * L) / Math.sin(Math.PI * f)) ** 2);
  let a = 0, b = 1 / L; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (W2(m) > L * L / 2) a = m; else b = m; }
  return a + b;
}
const SPEC = (() => {
  // L = 2^7 = 128, hop L/4 = 32, rectangular: Δt = L (the whole window is at full power), Δf from the Dirichlet kernel,
  // chirp sweep over one window = (0.4 − 0.05)·L/2048.
  const N = 2048, L = 128, H = 32, df = rectHalfPowerWidth(L), sweep = (0.35 * L) / N;
  return { frames: `${stftFrames(N, L, H)} (H = ${H})`, dt: L.toFixed(1), df, prod: L * df, sweep,
    verdict: sweep > df ? 'longer than ideal: the sweep widens the ridge beyond Δf' : sweep > df / 4 ? 'balanced: the sweep is a fair fraction of Δf' : 'short: Δf, not the sweep, sets the ridge width' };
})();

// ---------------------------------------------------------------- taper-bias-variance

/** Symmetric Hann h[n] = ½(1 − cos 2πn/(N − 1)); |H(f)|² by direct DTFT. */
function hannMetrics(N) {
  const h = Array.from({ length: N }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (N - 1)));
  const P = f => { let re = 0, im = 0; for (let n = 0; n < N; n++) { re += h[n] * Math.cos(2 * Math.PI * f * n); im -= h[n] * Math.sin(2 * Math.PI * f * n); } return re * re + im * im; };
  const P0 = P(0);
  // Half-power point by bisection inside the main lobe (first null of Hann at 2/(N − 1)).
  let a = 0, b = 1.5 / N; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (P(m) > P0 / 2) a = m; else b = m; }
  const halfPowerBins = 2 * (a + b) / 2 * N;
  // Highest side lobe: scan beyond the first null (2/(N − 1)) on a fine grid, then refine by golden-section search.
  let fBest = 0, vBest = 0; for (let f = 2 / (N - 1) + 1e-6; f <= 0.5; f += 1 / (16 * N)) { const v = P(f); if (v > vBest) { vBest = v; fBest = f; } }
  let lo = Math.max(2 / (N - 1), fBest - 1 / (16 * N)), hi = Math.min(0.5, fBest + 1 / (16 * N));
  for (let i = 0; i < 60; i++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (P(m1) < P(m2)) lo = m1; else hi = m2; }
  const side = 10 * Math.log10(P((lo + hi) / 2) / P0);
  // ENBW = N·Σh²/(Σh)²; for symmetric Hann Σh = (N − 1)/2 and Σh² = 3(N − 1)/8, so ENBW = 1.5·N/(N − 1).
  const enbw = 1.5 * N / (N - 1);
  return { side, halfPowerBins, enbw };
}
const TAPER = hannMetrics(128);

// ---------------------------------------------------------------- welch-multitaper

/** Segment starts 0, S, 2S, … with S = L(1 − overlap) and s + L ≤ N. */
const welchCount = (N, L, ov) => Math.floor((N - L) / Math.round(L * (1 - ov))) + 1;
/** Half-power full width of a symmetric Hann window's |W(f)|², by bisection. */
function hannHalfPower(L) {
  const h = Array.from({ length: L }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (L - 1)));
  const P = f => { let re = 0, im = 0; h.forEach((v, n) => { re += v * Math.cos(2 * Math.PI * f * n); im -= v * Math.sin(2 * Math.PI * f * n); }); return re * re + im * im; };
  const P0 = P(0); let a = 0, b = 1.5 / L; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (P(m) > P0 / 2) a = m; else b = m; }
  return a + b;
}
const WELCH = (() => {
  // N = 512, L = 128, 75% overlap: step 32, starts 0 … 384, 13 segments. Multitaper NW = 3: 2W = 2·3/512, K ≤ 2NW = 6.
  const N = 512, L = 128;
  return { seg: `${welchCount(N, L, 0.75)} of length ${L}`, res: hannHalfPower(L), bw: `${fx((2 * 3) / N, 4)} cycles/sample`, K: String(2 * 3) };
})();

// ---------------------------------------------------------------- wiener-error-surface

/** Second-order statistics from truncated impulse responses (independent of any Yule–Walker solution):
 *  d = h_d * v with h_d[k] = α^k; u = h_u * v with h_u[k] = Σ_{i≤k} α^i β^(k−i); x = u + w. */
function wienerStats(alpha, beta, noise, a, K = 600) {
  const hd = Array.from({ length: K }, (_, k) => alpha ** k);
  const hu = []; for (let k = 0; k < K; k++) { let s = 0; for (let i = 0; i <= k; i++) s += alpha ** i * beta ** (k - i); hu.push(s); }
  const corr = (p, q, m) => { let s = 0; for (let k = 0; k + m < K; k++) s += p[k] * q[k + m]; return s; };
  const sd2 = corr(hd, hd, 0), r0 = corr(hu, hu, 0) + noise, r1 = corr(hu, hu, 1);
  const p = [corr(hu, hd, 0), corr(hu, hd, 1)]; // E{u[n−k]d[n]} = Σ_j h_u[j] h_d[j + k]
  const det = r0 * r0 - r1 * r1, opt = [(r0 * p[0] - r1 * p[1]) / det, (r0 * p[1] - r1 * p[0]) / det];
  const J = sd2 - 2 * (p[0] * a[0] + p[1] * a[1]) + (a[0] * (r0 * a[0] + r1 * a[1]) + a[1] * (r1 * a[0] + r0 * a[1]));
  const Jmin = sd2 - (p[0] * opt[0] + p[1] * opt[1]);
  return { sd2, opt, J, Jmin };
}
const WIENER = wienerStats(0.3, 0.5, 0.4, [0.5, -0.25]);
const WIENER_CLEAN = wienerStats(0.6, -0.4, 0, [0, 0]); // no noise: a_o = (1, −β) = (1, 0.4), J_min = 0

// ---------------------------------------------------------------- z-transform-roc

/** "outside" preset: H(z) = (1 + 0.7w + 0.49w²)/((1 − 0.4w)(1 − 1.15w)), w = z⁻¹ (zero pair 0.7∠±120°:
 *  1 − 2·0.7·cos120°·w + 0.49w²). The ring 0.4 < |z| < 1.15 holds |z| = 1, so it is the default: two-sided,
 *  not causal, stable. Partial fractions: H = q₀ + A₁/(1 − 0.4w) + A₂/(1 − 1.15w), q₀ = 0.49/0.46 (ratio of the w²
 *  coefficients), A_i = B(1/p_i)/Π_{j≠i}(1 − p_j/p_i). Pole 0.4 → causal term A₁0.4ⁿu[n]; pole 1.15 lies outside the
 *  ring → anticausal term −A₂1.15ⁿu[−n−1]. */
const ZT = (() => {
  const B = w => 1 + 0.7 * w + 0.49 * w * w, p1 = 0.4, p2 = 1.15;
  const q0 = 0.49 / (p1 * p2), A1 = B(1 / p1) / (1 - p2 / p1), A2 = B(1 / p2) / (1 - p1 / p2);
  const h = n => (n === 0 ? q0 : 0) + (n >= 0 ? A1 * p1 ** n : -A2 * p2 ** n);
  let s1 = 0, s2 = 0; for (let n = -400; n <= 400; n++) { const v = h(n); s1 += Math.abs(v); s2 += v * v; }
  const factor = (r, tdeg) => { const v = tdeg === 180 ? -r : r; return `(1 ${v >= 0 ? MINUS : '+'} ${Math.abs(v).toFixed(2)}z⁻¹)`; };
  const pair = (r, tdeg) => { const c = 2 * r * Math.cos(tdeg * Math.PI / 180); return `(1 ${c >= 0 ? MINUS : '+'} ${Math.abs(c).toFixed(3)}z⁻¹ + ${(r * r).toFixed(3)}z⁻²)`; };
  return { H: `${pair(0.7, 120)} / ${factor(0.4, 0)}${factor(1.15, 0)}`, sum: s1, energy: s2 };
})();

// ---------------------------------------------------------------- checks

export const FIGURES_B = {
  'visualizations/polyphase-noble.html': [
    {
      name: 'fractional 5/3: Bezout pair, delay split and per-sample multiplication counts',
      readouts: ['#fbez', '#fsplit', '#fr-direct', '#fr-t1', '#fr-t2', '#fr-full'],
      input: [{ select: '#fl', value: '5' }, { select: '#fm', value: '3' }],
      expect: { '#fbez': FRAC.bez, '#fsplit': FRAC.split, '#fr-direct': FRAC.direct, '#fr-t1': FRAC.t1, '#fr-t2': FRAC.t2, '#fr-full': FRAC.full },
      reset: [{ click: '[data-frac="3/4"]' }],
    },
    {
      name: 'noble I with M = 5: G(z^5) has 11 taps and the two paths agree',
      readouts: ['#ntaps', '#ndiff', '#nlen'],
      input: [{ select: '#nf', value: '5' }],
      expect: { '#ntaps': String(expandedLength(G_TAPS, 5)), '#ndiff': zeroDiff },
      reset: [{ click: '[data-noble="d3"]' }],
    },
  ],
  'visualizations/prediction.html': [
    {
      name: 'order 2, ρ = 0.8: predictor solves the Toeplitz normal equations',
      readouts: ['#prediction', '#mse', '#coefficients'],
      input: [{ fill: '#order', value: '2' }, { fill: '#rho', value: '0.8' }],
      expect: { '#prediction': PRED.prediction, '#mse': PRED.mse, '#coefficients': PRED.coefficients },
      reset: [{ click: '#reset' }],
    },
  ],
  'visualizations/qmf-perfect-reconstruction.html': [
    {
      name: 'butterfly-only factorisation: det E, R·E and the analysis filters',
      readouts: ['#fdet', '#fp', '#e-r0', '#e-r1', '#h-0', '#h-1', '#fstatus'],
      input: [{ click: '[data-factors="butterfly"]' }],
      expect: { '#fdet': QMF.fdet, '#fp': QMF.fp, '#e-r0': QMF.er0, '#e-r1': QMF.er1, '#h-0': QMF.h0, '#h-1': QMF.h1, '#fstatus': QMF.status },
      reset: [{ click: '[data-factors="lifted"]' }],
    },
  ],
  'visualizations/sampling-aliasing.html': [
    {
      name: '73 Hz sampled at 30 Hz folds to 13 Hz',
      readouts: ['#nyquist', '#alias', '#condition', '#chart-description'],
      input: [{ fill: '#signal', value: '73' }, { fill: '#rate', value: '30' }],
      expect: { '#nyquist': ALIAS.nyquist, '#alias': ALIAS.alias, '#condition': ALIAS.condition, '#chart-description': ALIAS.desc },
      reset: [{ click: '#reset' }],
    },
    {
      name: 'a cosine exactly at fs/2 is at Nyquist',
      readouts: ['#nyquist', '#alias', '#condition'],
      input: [{ fill: '#signal', value: String(ALIAS2.f) }, { fill: '#rate', value: String(ALIAS2.fs) }],
      expect: { '#nyquist': `${(ALIAS2.fs / 2).toFixed(2)} Hz`, '#alias': `${foldHz(ALIAS2.f, ALIAS2.fs).toFixed(2)} Hz`, '#condition': condition(ALIAS2.f, ALIAS2.fs) },
      reset: [{ click: '#reset' }],
    },
  ],
  'visualizations/sparse-greedy.html': [
    {
      name: 'coherent example, matching pursuit after 4 iterations: column 1 again',
      readouts: ['#st-pick', '#st-support', '#st-rnorm'],
      input: [{ select: '#st-method', value: 'mp' }, { range: '#st-k', value: 4 }],
      expect: { '#st-pick': GREEDY.pick, '#st-support': GREEDY.support, '#st-rnorm': GREEDY.rnorm },
      reset: [{ click: '#steps [data-reset]' }],
    },
    {
      // y = 1.2x₁ + x₂ lies in the span of x₁ and x₂, and x₁, x₂, x₄ are independent, so the refit on {1, 2, 4} is θ₀ itself.
      name: 'coherent example, OMP after 3 iterations: θ̂ = θ₀ and a zero residual',
      readouts: ['#st-support', '#st-rnorm', '#st-orth', '#st-theta'],
      input: [{ range: '#st-k', value: 3 }],
      expect: { '#st-support': '{1, 2, 4}', '#st-rnorm': '0.0000', '#st-orth': '0.0000', '#st-theta': '(1.20, 1.00, 0.00, 0.00)' },
      reset: [{ click: '#steps [data-reset]' }],
    },
  ],
  'visualizations/sparse-algorithms.html': [
    {
      name: 'two-dimensional example: the first ISTA step and the minimizer at λ = 0.5',
      readouts: ['#pa-tau', '#pa-v', '#pa-theta', '#pa-hat'],
      input: [{ range: '#pa-k', value: 1 }],
      expect: { '#pa-tau': ISTA2.tau, '#pa-v': ISTA2.v, '#pa-theta': ISTA2.theta, '#pa-hat': ISTA2.hat },
      reset: [{ click: '#iterates [data-reset]' }],
    },
    {
      name: 'gradient descent on the one-dimensional cost: one step from θ⁽⁰⁾ = 3 with μ = 1.5',
      readouts: ['#gd-k', '#gd-theta', '#gd-slope', '#gd-next'],
      input: [{ click: '#gd-step' }],
      expect: { '#gd-k': '1', '#gd-theta': GD1STEP.theta, '#gd-slope': GD1STEP.slope, '#gd-next': GD1STEP.next },
      reset: [{ click: '#solvers [data-reset]' }],
    },
    {
      // λ ≥ λ_max = ‖Xᵀy‖∞ makes θ̂ = 0 for any X and y.
      name: 'convergence problem at λ = λ_max: θ̂ has no nonzeros',
      readouts: ['#rt-nnz', '#rt-tau'],
      input: [{ range: '#rt-lam', value: 1 }],
      expect: { '#rt-nnz': '0' },
      reset: [{ click: '#rates [data-reset]' }],
    },
    {
      name: 'sampled RIP constants: s ln(ℓ/s) for s = 4 and ℓ = 100',
      readouts: ['#rp-slog', '#rp-ds'],
      input: [{ range: '#rp-s', value: 4 }],
      expect: { '#rp-slog': fx(4 * Math.log(100 / 4), 2) },
      reset: [{ click: '#rip [data-reset]' }],
    },
    {
      name: 'recovery grid: s ln(ℓ/s) for the highlighted s = 3 and ℓ = 40',
      readouts: ['#gr-slog', '#gr-row'],
      input: [{ range: '#gr-s', value: 3 }],
      expect: { '#gr-slog': fx(3 * Math.log(40 / 3), 2) },
      reset: [{ click: '#grid [data-reset]' }],
    },
  ],
  'visualizations/sparse-recovery.html': [
    {
      name: 'two parallel columns: rank, spark 2 and coherence 1',
      readouts: ['#mx-rank', '#mx-spark', '#mx-mu', '#mx-bound'],
      input: [{ click: '[data-matrix="parallel"]' }],
      expect: { '#mx-rank': SPARK.rank, '#mx-spark': SPARK.spark, '#mx-mu': SPARK.mu, '#mx-bound': SPARK.bound },
      reset: [{ click: '[data-matrix="mixed"]' }],
    },
  ],
  'visualizations/spectral-leakage.html': [
    {
      name: 'exact DFT bin: rectangular window gives unit amplitude in bin 6',
      readouts: ['#spacing', '#offset', '#peak', '#summary'],
      input: [{ click: '#onbin' }],
      expect: { '#spacing': LEAK_ON.spacing, '#offset': LEAK_ON.offset, '#peak': LEAK_ON.peak, '#summary': LEAK_ON.summary },
      reset: [{ click: '#reset' }],
    },
    {
      name: 'Hann window at the half-bin offset: peak amplitude and window sum',
      readouts: ['#peak', '#summary'],
      input: [{ select: '#window', value: 'hann' }],
      expect: { '#peak': near(LEAK_HANN.peak, 6e-5), '#summary': LEAK_HANN.summary },
      reset: [{ click: '#reset' }],
    },
  ],
  'visualizations/spectrogram.html': [
    {
      name: 'L = 128, hop L/4, rectangular: frame count and resolution cell',
      readouts: ['#s-frames', '#t-dt', '#t-df', '#t-prod', '#t-sweep', '#t-verdict'],
      input: [{ range: '#sL', value: 7 }, { select: '#shop', value: '4' }, { select: '#swin', value: 'rectangular' }],
      expect: { '#s-frames': SPEC.frames, '#t-dt': SPEC.dt, '#t-df': near(SPEC.df, 6e-6), '#t-prod': near(SPEC.prod, 6e-4), '#t-sweep': near(SPEC.sweep, 6e-6), '#t-verdict': SPEC.verdict },
      reset: [{ click: 'section:has(#sL) [data-reset]' }],
    },
  ],
  'visualizations/taper-bias-variance.html': [
    {
      name: 'white noise with a Hann taper: side lobe, half-power width, ENBW, true P',
      readouts: ['#out-side', '#out-width', '#out-enbw', '#out-p'],
      input: [{ select: '#process', value: 'white' }, { select: '#taper', value: 'hann' }],
      expect: { '#out-side': t => /^−\d+\.\d dB$/.test(t) && Math.abs(numIn(t) - TAPER.side) <= 0.1, '#out-width': near(TAPER.halfPowerBins, 0.04), '#out-enbw': TAPER.enbw.toFixed(3), '#out-p': '1.000' },
      reset: [{ click: '#reset' }],
    },
  ],
  'visualizations/welch-multitaper.html': [
    {
      name: 'Welch L = 128 at 75% overlap and multitaper NW = 3',
      readouts: ['#w-seg', '#w-res', '#m-bw', '#mK-value'],
      input: [{ range: '#wL', value: 7 }, { range: '#wov', value: 0.75 }, { select: '#mNW', value: '3' }],
      expect: { '#w-seg': WELCH.seg, '#w-res': t => / cycles\/sample$/.test(t) && Math.abs(numIn(t) - WELCH.res) <= 6e-5, '#m-bw': WELCH.bw, '#mK-value': WELCH.K },
      reset: [{ click: 'section:has(#wL) [data-reset]' }, { click: 'section:has(#mNW) [data-reset]' }],
    },
  ],
  'visualizations/wiener-error-surface.html': [
    {
      name: 'α = 0.3, β = 0.5, σ² = 0.4, taps (0.5, −0.25): J, optimum and J_min',
      readouts: ['#out-j', '#out-opt', '#out-jmin', '#out-sd2'],
      input: [{ range: '#alpha', value: 0.3 }, { range: '#beta', value: 0.5 }, { range: '#noise', value: 0.4 }, { range: '#tap0', value: 0.5 }, { range: '#tap1', value: -0.25 }],
      expect: { '#out-j': fx(WIENER.J, 4), '#out-opt': `(${fx(WIENER.opt[0], 4)}, ${fx(WIENER.opt[1], 4)})`, '#out-jmin': fx(Math.max(0, WIENER.Jmin), 4), '#out-sd2': fx(WIENER.sd2, 4) },
      reset: [{ click: '#reset' }],
    },
    {
      name: 'no noise: the optimum is the exact channel inverse (1, −β)',
      readouts: ['#out-opt', '#out-jmin', '#out-sd2'],
      input: [{ range: '#noise', value: 0 }],
      expect: { '#out-opt': `(${fx(WIENER_CLEAN.opt[0], 4)}, ${fx(WIENER_CLEAN.opt[1], 4)})`, '#out-jmin': fx(Math.max(0, WIENER_CLEAN.Jmin), 4), '#out-sd2': fx(WIENER_CLEAN.sd2, 4) },
      reset: [{ click: '#reset' }],
    },
  ],
  'visualizations/z-transform-roc.html': [
    {
      name: 'poles at 0.4 and 1.15: the stable ring is two-sided and non-causal',
      readouts: ['#z-H', '#z-kind', '#z-causal', '#z-stable', '#z-type', '#d-sum', '#d-time'],
      input: [{ select: '#zpreset', value: 'outside' }],
      expect: {
        '#z-H': ZT.H, '#z-kind': 'two-sided', '#z-causal': 'no', '#z-stable': 'yes: the ROC contains |z| = 1', '#z-type': 'IIR: 2 nonzero poles',
        '#d-sum': near(ZT.sum, 6e-5), '#d-time': near(ZT.energy, 2e-6),
      },
      reset: [{ select: '#zpreset', value: 'straddle' }],
    },
  ],
};
