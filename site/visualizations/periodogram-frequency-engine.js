// Full-frequency periodogram model: exact finite-record mean and variance at every frequency,
// asymptotic approximations kept separate, and a seeded Monte Carlo check.
// Convention (course slides, nonparametric spectral estimation): P̂(f) = (1/N)|Σ h[n]x[n]e^{−j2πfn}|²,
// frequency f in cycles/sample, real zero-mean stationary data. No DOM access in this module.
import {seededUniform} from './periodogram-engine.js';
import {fftReal as fft, arAcf, arPsd, COURSE_AR2, COURSE_AR4, taperValue, scaleToEnergy} from './spectral-core.js';

export const LENGTHS = Object.freeze([16, 32, 64, 128, 256]);
export const TAPERS = Object.freeze(['rectangular', 'hann', 'hamming']);
export const NORMALIZATIONS = Object.freeze(['energy', 'coherent']);

/** Data models. White models are i.i.d.; `kurtosis` is the excess kurtosis μ₄/σ⁴ − 3 of each sample.
 *  The AR(2) and AR(4) coefficients are the course's data sets; AR(1) is a supplemental low-pass model. */
export const PROCESSES = Object.freeze({
  white: Object.freeze({label: 'Gaussian white noise', a: Object.freeze([]), sigma2: 1, dist: 'gauss', kurtosis: 0}),
  uniform: Object.freeze({label: 'Uniform white noise (not Gaussian)', a: Object.freeze([]), sigma2: 1, dist: 'uniform', kurtosis: -1.2}),
  laplace: Object.freeze({label: 'Laplace white noise (heavy tails)', a: Object.freeze([]), sigma2: 1, dist: 'laplace', kurtosis: 3}),
  ar1: Object.freeze({label: 'Gaussian AR(1), a₁ = 0.9 (supplemental)', a: Object.freeze([0.9]), sigma2: 1, dist: 'gauss', kurtosis: 0}),
  ar2: Object.freeze({label: 'Gaussian AR(2) (course data set 2)', a: COURSE_AR2, sigma2: 1, dist: 'gauss', kurtosis: 0}),
  ar4: Object.freeze({label: 'Gaussian AR(4) (course data set 3)', a: COURSE_AR4, sigma2: 1, dist: 'gauss', kurtosis: 0}),
});

function proc(name) {
  const p = PROCESSES[name];
  if (!p) throw new RangeError(`Unknown process "${name}".`);
  return p;
}
function checkN(N) {
  if (!LENGTHS.includes(N)) throw new RangeError(`Record length must be one of ${LENGTHS.join(', ')}.`);
}

// ------------------------------------------------------------------ spectra and autocorrelation

/** True PSD P(f) = σ²/|1 − Σ a_k e^{−j2πfk}|² (shared arPsd in spectral-core.js). */
export function truePsd(name, f) {
  const {a, sigma2} = proc(name);
  return arPsd(a, sigma2, f);
}

/** r[0..maxLag] by solving the Yule–Walker equations for r[0..p] and then the recursion r[k] = Σ a_i r[k − i]
 *  (shared arAcf in spectral-core.js). */
export function trueAcf(name, maxLag) {
  const {a, sigma2} = proc(name);
  if (!Number.isInteger(maxLag) || maxLag < 0) throw new RangeError('maxLag must be a nonnegative integer.');
  return arAcf(a, sigma2, maxLag);
}

// ------------------------------------------------------------------ tapers and normalization

// Shapes come from spectral-core.js; this lesson offers only TAPERS (Bartlett and Parzen are rejected
// with the same message as before). Like the original, N is not validated here, and nothing is thrown
// for N = 0.
function rawTaper(kind, N) {
  return Float64Array.from({length: N}, (_, n) => {
    if (!TAPERS.includes(kind)) throw new RangeError(`Unknown taper "${kind}".`);
    return taperValue(kind, n, N);
  });
}

/** Taper scaled for P̂ = (1/N)|Σ h x e|²: 'energy' gives Σh² = N (PSD level of white noise preserved);
 *  'coherent' gives Σh = N (the peak of a bin-centred sinusoid matches the rectangular periodogram). */
export function taper(kind, N, normalization = 'energy') {
  checkN(N);
  if (!NORMALIZATIONS.includes(normalization)) throw new RangeError('Normalization must be "energy" or "coherent".');
  const w = rawTaper(kind, N);
  if (normalization === 'energy') return scaleToEnergy(w);
  const k = N / w.reduce((s, v) => s + v, 0);
  return w.map(v => v * k);
}

/** Taper constants that do not depend on the scaling. */
export function taperConstants(kind, N) {
  const w = rawTaper(kind, N);
  const s1 = w.reduce((s, v) => s + v, 0), s2 = w.reduce((s, v) => s + v * v, 0), s4 = w.reduce((s, v) => s + v ** 4, 0);
  return {coherentGain: s1 / N, energy: s2 / N, enbwBins: N * s2 / (s1 * s1), fourthMoment: s4 / (s2 * s2)};
}

const dtft = (h, nu) => { let re = 0, im = 0; for (let n = 0; n < h.length; n++) { re += h[n] * Math.cos(2 * Math.PI * nu * n); im -= h[n] * Math.sin(2 * Math.PI * nu * n); } return [re, im]; };

// ------------------------------------------------------------------ exact finite-record moments

/** Exact E P̂(f) = (1/N) Σ_k r[k] c_h[k] e^{−j2πfk}, c_h[k] = Σ_n h[n]h[n+|k|] (the lag form of ∫ |H|² P / N). */
export function expectedPeriodogram(name, h, f, r = trueAcf(name, h.length)) {
  const N = h.length;
  let s = 0;
  for (let k = 0; k < N; k++) {
    let c = 0; for (let n = 0; n + k < N; n++) c += h[n] * h[n + k];
    s += (k === 0 ? 1 : 2) * r[k] * c * Math.cos(2 * Math.PI * f * k);
  }
  return s / N;
}

/** Exact Var P̂(f) for real zero-mean data.
 *  Gaussian data: Var = E² + |Q|², Q = (1/N) E[X(f)²] = (1/N) Σ_n Σ_m h_n h_m r[n−m] e^{−j2πf(n+m)}.
 *  I.i.d. non-Gaussian white data adds κσ⁴ Σh⁴/N² (κ = excess kurtosis); colored non-Gaussian data is not modelled. */
export function exactMoments(name, h, f, r = trueAcf(name, h.length)) {
  const N = h.length, p = proc(name), E = expectedPeriodogram(name, h, f, r);
  const cr = new Float64Array(N), ci = new Float64Array(N);
  for (let m = 0; m < N; m++) { cr[m] = h[m] * Math.cos(2 * Math.PI * f * m); ci[m] = -h[m] * Math.sin(2 * Math.PI * f * m); }
  let qr = 0, qi = 0;
  for (let n = 0; n < N; n++) {
    let sr = 0, si = 0;
    for (let m = 0; m < N; m++) { const rr = r[Math.abs(n - m)]; sr += rr * cr[m]; si += rr * ci[m]; }
    qr += cr[n] * sr - ci[n] * si; qi += cr[n] * si + ci[n] * sr;
  }
  const Q = Math.hypot(qr, qi) / N;
  let kurtTerm = 0;
  if (p.kurtosis !== 0) {
    if (p.a.length) throw new RangeError('The non-Gaussian term is only modelled for i.i.d. white data.');
    kurtTerm = p.kurtosis * p.sigma2 ** 2 * h.reduce((s, v) => s + v ** 4, 0) / (N * N);
  }
  return {mean: E, pseudo: Q, variance: E * E + Q * Q + kurtTerm, gaussianPart: E * E + Q * Q, kurtTerm};
}

/** Asymptotic (N → ∞) approximations, valid only under the stated assumptions:
 *  real stationary data with a continuous PSD and (for the variance) Gaussian or linear-process data. */
export function asymptotic(name, f) {
  const P = truePsd(name, f), edge = Math.abs(f) < 1e-12 || Math.abs(Math.abs(f) - 0.5) < 1e-12;
  return {mean: P, variance: (edge ? 2 : 1) * P * P};
}

export function frequencyGrid(points) {
  if (!Number.isInteger(points) || points < 2) throw new RangeError('Need at least two grid points.');
  return Float64Array.from({length: points}, (_, i) => 0.5 * i / (points - 1));
}

/** Exact mean/variance curves on the grid j/(4N), j = 0..2N (the grid the simulation uses). */
export function theoryCurves(name, taperKind, N, normalization = 'energy') {
  const h = taper(taperKind, N, normalization), r = trueAcf(name, N), freqs = frequencyGrid(2 * N + 1);
  const mean = new Float64Array(freqs.length), variance = new Float64Array(freqs.length), psd = new Float64Array(freqs.length);
  const asymVar = new Float64Array(freqs.length);
  freqs.forEach((f, i) => {
    const m = exactMoments(name, h, f, r);
    mean[i] = m.mean; variance[i] = m.variance; psd[i] = truePsd(name, f); asymVar[i] = asymptotic(name, f).variance;
  });
  return {freqs, mean, variance, psd, asymVar};
}

// ------------------------------------------------------------------ window metrics (kernel |H(f)|²/N)

export function kernelMetrics(taperKind, N) {
  const h = taper(taperKind, N, 'energy'), M = 64 * N;
  const k = new Float64Array(M / 2 + 1);
  const spec = fft(Float64Array.from({length: M}, (_, i) => (i < N ? h[i] : 0)));
  for (let i = 0; i <= M / 2; i++) k[i] = (spec.re[i] ** 2 + spec.im[i] ** 2);
  const peak = k[0];
  let i = 1; while (i <= M / 2 && k[i] >= 0.5 * peak) i++;
  const halfPower = (i - 1 + (k[i - 1] - 0.5 * peak) / (k[i - 1] - k[i])) / M; // linear interpolation, in cycles/sample (one side)
  while (i < M / 2 && k[i + 1] < k[i]) i++; // first null
  let side = 0; for (let j = i; j <= M / 2; j++) side = Math.max(side, k[j]);
  const c = taperConstants(taperKind, N);
  const halfBin = dtft(taper(taperKind, N, 'energy'), 0.5 / N);
  return {
    halfPowerWidthBins: 2 * halfPower * N, // full width at half power, in DFT bins (1/N)
    halfPowerWidth: 2 * halfPower,
    firstNullBins: i * N / M,
    highestSidelobeDb: 10 * Math.log10(side / peak),
    enbwBins: c.enbwBins,
    coherentGain: c.coherentGain,
    scallopLossDb: 20 * Math.log10(Math.hypot(...halfBin) / Math.sqrt(peak)),
  };
}

/** Bias of the exact mean split into local (near PSD peaks, within 3 half-power widths) and leakage (elsewhere). */
export function biasSummary(name, taperKind, N, curves = theoryCurves(name, taperKind, N)) {
  const width = kernelMetrics(taperKind, N).halfPowerWidth, {freqs, mean, psd} = curves;
  const fine = frequencyGrid(4097), peaks = [];
  for (let i = 1; i + 1 < fine.length; i++) { const p0 = truePsd(name, fine[i]); if (p0 > truePsd(name, fine[i - 1]) && p0 >= truePsd(name, fine[i + 1])) peaks.push(fine[i]); }
  const res = {local: {db: 0, f: null}, leakage: {db: 0, f: null}, peaks};
  freqs.forEach((f, i) => {
    const db = 10 * Math.log10(mean[i] / psd[i]), near = peaks.some(pk => Math.abs(pk - f) <= 3 * width);
    const slot = near ? res.local : res.leakage;
    if (Math.abs(db) > Math.abs(slot.db)) { slot.db = db; slot.f = f; }
  });
  return res;
}

// ------------------------------------------------------------------ simulation

// fft(x): FFT of a real power-of-two-length sequence, {re, im}; shared in spectral-core.js, re-exported unchanged.
export {fft};

function innovations(p, seed) {
  const u = seededUniform(seed), s = Math.sqrt(p.sigma2);
  if (p.dist === 'uniform') return () => s * Math.sqrt(3) * (2 * u() - 1);
  if (p.dist === 'laplace') return () => { const v = u() - 0.5; return -s / Math.SQRT2 * Math.sign(v) * Math.log(1 - 2 * Math.abs(v)); };
  let spare = null;
  return () => {
    if (spare !== null) { const v = spare; spare = null; return s * v; }
    const r = Math.sqrt(-2 * Math.log(Math.max(u(), Number.MIN_VALUE))), t = 2 * Math.PI * u();
    spare = r * Math.sin(t); return s * r * Math.cos(t);
  };
}

/** One stationary record (AR processes get a 4000-sample burn-in, enough for every model here). */
export function simulateRecord(name, N, seed) {
  checkN(N);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be an unsigned 32-bit integer.');
  const p = proc(name), e = innovations(p, seed), burn = p.a.length ? 4000 : 0, x = new Float64Array(burn + N);
  for (let n = 0; n < x.length; n++) { let v = e(); for (let i = 0; i < p.a.length; i++) if (n - i - 1 >= 0) v += p.a[i] * x[n - i - 1]; x[n] = v; }
  return x.slice(burn);
}

/** P̂ on the grid j/(4N), j = 0..2N, by a zero-padded FFT. */
export function periodogramOnGrid(x, h) {
  const N = x.length, M = 4 * N, buf = new Float64Array(M);
  for (let n = 0; n < N; n++) buf[n] = h[n] * x[n];
  const {re, im} = fft(buf);
  return Float64Array.from({length: 2 * N + 1}, (_, j) => (re[j] ** 2 + im[j] ** 2) / N);
}

/** Seeded ensemble: sample mean and (unbiased) sample variance of P̂ at every grid frequency. */
export function ensemble(name, taperKind, N, trials, seed, normalization = 'energy') {
  if (!Number.isInteger(trials) || trials < 2 || trials > 4000) throw new RangeError('Trials must be an integer from 2 to 4000.');
  const h = taper(taperKind, N, normalization), G = 2 * N + 1;
  const mean = new Float64Array(G), m2 = new Float64Array(G);
  let first = null;
  for (let t = 0; t < trials; t++) {
    const P = periodogramOnGrid(simulateRecord(name, N, (seed + Math.imul(t, 2654435761)) >>> 0), h);
    if (!first) first = P;
    for (let j = 0; j < G; j++) { const d = P[j] - mean[j]; mean[j] += d / (t + 1); m2[j] += d * (P[j] - mean[j]); }
  }
  return {freqs: frequencyGrid(G), mean, variance: m2.map(v => v / (trials - 1)), first, trials};
}

// ------------------------------------------------------------------ sinusoid readout: energy vs coherent-gain scaling

/** Exact expected P̂ for x[n] = A cos(2πf₀n + φ) + w[n], φ uniform, w white with variance σ²:
 *  E P̂(f) = (A²/4N)(|H(f − f₀)|² + |H(f + f₀)|²) + σ²Σh²/N. */
export function sinusoidReadout({taperKind, N, amplitude, f0, sigma2}) {
  checkN(N);
  if (!(amplitude >= 0 && amplitude <= 10) || !(sigma2 >= 0 && sigma2 <= 10) || !(f0 > 0 && f0 < 0.5)) throw new RangeError('Need 0 ≤ A ≤ 10, 0 ≤ σ² ≤ 10 and 0 < f₀ < ½.');
  const bin = Math.round(f0 * N) / N, out = {binFrequency: bin};
  for (const norm of NORMALIZATIONS) {
    const h = taper(taperKind, N, norm), s2 = h.reduce((s, v) => s + v * v, 0);
    const at = f => { const a = dtft(h, f - f0), b = dtft(h, f + f0); return amplitude ** 2 / (4 * N) * (a[0] ** 2 + a[1] ** 2 + b[0] ** 2 + b[1] ** 2) + sigma2 * s2 / N; };
    const floor = sigma2 * s2 / N, peak = at(f0), atBin = at(bin);
    out[norm] = {floor, peak, peakAtBin: atBin, amplitudeAtBin: 2 * Math.sqrt(Math.max(0, atBin - floor) / N), amplitudeAtPeak: 2 * Math.sqrt(Math.max(0, peak - floor) / N)};
  }
  return out;
}

// ------------------------------------------------------------------ teaching helpers

const f4 = v => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4);

export function derivationSteps(name, taperKind, N, f) {
  const h = taper(taperKind, N, 'energy'), m = exactMoments(name, h, f), a = asymptotic(name, f), P = truePsd(name, f);
  const edge = Math.abs(f) < 1e-12 || Math.abs(f - 0.5) < 1e-12;
  return [
    {title: 'Write the estimate as a squared transform', formula: 'P̂(f) = (1/N)|X(f)|²,   X(f) = Σ h[n]x[n]e^{−j2πfn}',
      detail: 'For real Gaussian data, X(f) is a complex Gaussian variable. Its two second moments, E|X|² and E[X²], decide everything below.'},
    {title: 'Mean: a smoothed spectrum', formula: `E P̂(${f4(f)}) = (1/N)∫|H(f − f′)|²P(f′)df′ = ${f4(m.mean)}   (true P = ${f4(P)})`,
      detail: 'Exact for every N. The kernel’s main lobe blurs peaks (local bias); its side lobes carry power from strong to weak regions (leakage).'},
    {title: 'Variance: an exact identity', formula: `Var P̂ = (E P̂)² + |Q|² = ${f4(m.mean ** 2)} + ${f4(m.pseudo ** 2)}${m.kurtTerm ? ` + κσ⁴Σh⁴/N² (${f4(m.kurtTerm)})` : ''} = ${f4(m.variance)}`,
      detail: 'Q(f) = (1/N)E[X(f)²] is the pseudo-covariance. It is real-data specific: for complex circular data it would vanish. Non-Gaussian i.i.d. data adds a fourth-cumulant term that is O(1/N).'},
    {title: 'Why 0 and ½ are special', formula: edge ? `At f = ${f4(f)}, X(f) is real, so Q = E P̂ and Var = 2(E P̂)²${m.kurtTerm ? ` + κσ⁴Σh⁴/N² = ${f4(2 * m.mean ** 2)} + ${f4(m.kurtTerm)} = ${f4(m.variance)}` : ` = ${f4(2 * m.mean ** 2)}`}` : `At f = ${f4(f)}, |Q| = ${f4(m.pseudo)} is small next to E P̂ = ${f4(m.mean)}`,
      detail: 'At f = 0 and f = ½ the factors e^{−j2πfn} are real (±1), so for Gaussian data X is a real Gaussian and P̂ is a scaled χ²₁ variable: variance 2 in units of the mean squared (non-Gaussian i.i.d. data add the O(1/N) kurtosis term). Elsewhere the real and imaginary parts are nearly independent with equal variance: χ²₂/2, variance 1 (in units of the mean squared).'},
    {title: 'The asymptotic statement', formula: `N → ∞:  E P̂ → P(f) = ${f4(P)},  Var P̂ → ${edge ? '2' : ''}P²(f) = ${f4(a.variance)}`,
      detail: 'Needs a continuous PSD and Gaussian (or linear-process) data. The variance does not shrink as N grows: the periodogram is not consistent.'},
    {title: 'What each knob controls', formula: 'N: resolution and bias.  Taper: leakage versus main-lobe width.  Neither: variance.',
      detail: 'Variance only falls when independent estimates are averaged, as in the block-averaging experiment above, at the cost of resolution.'},
  ];
}

/** Practice: a short integer taper and white noise. Answers are exact (no approximation). */
export function practiceProblem(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('Seed must be an unsigned 32-bit integer.');
  const u = seededUniform(seed), pick = arr => arr[Math.floor(u() * arr.length)];
  const w = pick([[1, 2, 2, 1], [1, 3, 3, 1], [1, 2, 3, 2, 1], [1, 1, 2, 1, 1], [1, 2, 2, 2, 2, 1], [1, 2, 3, 3, 2, 1]]);
  const sigma2 = pick([1, 2, 4]), N = w.length;
  const s1 = w.reduce((s, v) => s + v, 0), s2 = w.reduce((s, v) => s + v * v, 0), s4 = w.reduce((s, v) => s + v ** 4, 0);
  const alt = w.reduce((s, v, n) => s + v * v * (n % 2 ? -1 : 1), 0); // Σ w² e^{−j4π(1/4)n} = Σ w²(−1)^n
  const gauss = 1 + (alt * alt) / (s2 * s2);
  return {w, sigma2, N, answers: {
    enbw: N * s2 / (s1 * s1),
    coherentFloor: sigma2 * N * s2 / (s1 * s1),
    gaussQuarter: gauss,
    laplaceQuarter: gauss + 3 * s4 / (s2 * s2),
  }, sums: {s1, s2, s4, alt}};
}

export function checkNumeric(expected, given, tol = 0.005) {
  const s = typeof given === 'string' ? given.trim() : '';
  if (!s) return false;
  let g = Number(s);
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (frac) g = Number(frac[2]) === 0 ? NaN : Number(frac[1]) / Number(frac[2]);
  return Number.isFinite(g) && Math.abs(g - expected) <= (expected === 0 ? 1e-9 : tol * Math.abs(expected));
}

// ---- Practice interface ----
// The lesson page and the review page render, solve and grade the practice problem through these functions.
// grade(answers, raw) takes raw input/select values in PRACTICE_FIELDS order; answerKey(P) gives values that grade as correct.

/** Answer controls of the practice form, in grading order. */
export const PRACTICE_FIELDS = [
  {id: 'pfp-enbw', label: 'ENBW in bins, NΣw²/(Σw)²'},
  {id: 'pfp-floor', label: 'Noise floor with coherent-gain scaling'},
  {id: 'pfp-gauss', label: 'Var P̂(¼)/σ⁴, Gaussian, energy scaling'},
  {id: 'pfp-laplace', label: 'Same, Laplace noise (κ = 3)'},
];

const fmtP = (v, d = 4) => (!Number.isFinite(v) ? '—' : (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d));

/** The problem statement shown on the page. */
export function problemText(P) {
  return `Taper weights w = [${P.w.join(', ')}] (N = ${P.N}), white noise with σ² = ${P.sigma2}. Find the ENBW, the white-noise floor E P̂ under coherent-gain scaling, and the exact Var P̂(¼)/σ⁴ under energy scaling for Gaussian and for Laplace noise.`;
}

/** Worked solution, one string per displayed step. */
export function solutionText(P) {
  const {w, sigma2, N, sums: {s1, s2, s4, alt}, answers: a} = P;
  return [
    `Σw = ${s1}, Σw² = ${s2}, Σw⁴ = ${s4}, Σw²(−1)ⁿ = ${alt}.`,
    `ENBW = ${N}·${s2}/${s1}² = ${fmtP(a.enbw)} bins; coherent-gain floor = σ²·ENBW = ${sigma2}·${fmtP(a.enbw)} = ${fmtP(a.coherentFloor)}.`,
    `Gaussian: Var/σ⁴ = 1 + (${alt}/${s2})² = ${fmtP(a.gaussQuarter)}.`,
    `Laplace: add 3·${s4}/${s2}² = ${fmtP(3 * s4 / s2 ** 2)}, giving ${fmtP(a.laplaceQuarter)}.`,
    `With weights [${w.join(', ')}] the mean under energy scaling is σ² = ${sigma2} at every f.`,
  ];
}

export function grade(a, raw) { return [a.enbw, a.coherentFloor, a.gaussQuarter, a.laplaceQuarter].map((v, i) => checkNumeric(v, raw[i])); }

export function answerKey(P) { const a = P.answers; return [a.enbw, a.coherentFloor, a.gaussQuarter, a.laplaceQuarter].map(String); }
