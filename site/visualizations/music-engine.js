/** Frequencies from eigenvectors: Pisarenko and MUSIC for complex harmonics in white noise. Original models for
 *  ENEE 630. Pure functions, no DOM.
 *
 *  Model: x[n] = Σᵢ Aᵢ e^{j(2πfᵢn + φᵢ)} + w[n], with φᵢ independent and uniform, and w complex white noise of
 *  variance σ_w². With the tap vector x_n = [x[n], x[n−1], …, x[n−M+1]]ᵀ, R = E[x_n x_nᴴ] = Σᵢ Aᵢ² e(fᵢ)e(fᵢ)ᴴ + σ_w²I,
 *  where e(f) = [1, e^{−j2πf}, …, e^{−j2πf(M−1)}]ᵀ. For a vector v, V(z) = Σₖ v[k]z⁻ᵏ, so e(f)ᴴv = V(e^{−j2πf}).
 */
import { hermitianEig, normals } from './correlation-engine.js';
import { createUniform } from './polyphase-engine.js';

export const MAX_M = 12;
const TAU = 2 * Math.PI;
const cmul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const cdiv = ([a, b], [c, d]) => { const q = c * c + d * d; return [(a * c + b * d) / q, (b * c - a * d) / q]; };
const expj = t => [Math.cos(t), Math.sin(t)];
export const steering = (f, M) => Array.from({ length: M }, (_, m) => expj(-TAU * f * m));
/** e(f)ᴴv. */
export function project(f, v) { let re = 0, im = 0; v.forEach(([a, b], k) => { const c = Math.cos(TAU * f * k), s = Math.sin(TAU * f * k); re += c * a - s * b; im += c * b + s * a; }); return [re, im]; }

// ---------------------------------------------------------------- the model

export const PRESETS = {
  two: { label: 'Two harmonics: f = 0.12 and 0.31, amplitudes 1 and 0.7, σ_w² = 0.1', f: [0.12, 0.31], A: [1, 0.7], s2: 0.1 },
  three: { label: 'Three harmonics: f = −0.21, 0.08 and 0.27, amplitudes 1, 0.8 and 0.5, σ_w² = 0.2', f: [-0.21, 0.08, 0.27], A: [1, 0.8, 0.5], s2: 0.2 },
  close: { label: 'Two close harmonics: f = 0.2 and 0.235, equal amplitudes 1, σ_w² = 0.05', f: [0.2, 0.235], A: [1, 1], s2: 0.05 },
};
export function preset(key) { const P = PRESETS[key]; if (!P) throw new RangeError(`Unknown preset ${key}.`); return { key, label: P.label, f: [...P.f], A: [...P.A], s2: P.s2 }; }
export function checkM(M, p) { if (!(Number.isInteger(M) && M >= p + 1 && M <= MAX_M)) throw new RangeError(`M must be a whole number from ${p + 1} to ${MAX_M}.`); }

/** The exact R = Σ Aᵢ² e(fᵢ)e(fᵢ)ᴴ + σ_w²I. */
export function exactR({ f, A, s2 }, M) {
  checkM(M, f.length);
  return Array.from({ length: M }, (_, m) => Array.from({ length: M }, (_, k) => {
    let re = m === k ? s2 : 0, im = 0; f.forEach((fi, i) => { const t = -TAU * fi * (m - k); re += A[i] ** 2 * Math.cos(t); im += A[i] ** 2 * Math.sin(t); }); return [re, im];
  }));
}
export const trace = R => R.reduce((s, row, i) => s + row[i][0], 0);
/** Eigenvalues ascending, with unit eigenvectors; the first M − p span the noise subspace. */
export const eig = R => hermitianEig(R);

// ---------------------------------------------------------------- data

/** A seeded record x[0..N−1] with uniform phases and complex Gaussian noise of variance σ_w². */
export function record({ f, A, s2 }, N, seed) {
  const u = createUniform(seed >>> 0), phases = f.map(() => TAU * u()), g = normals((seed ^ 0x9e3779b9) >>> 0), sd = Math.sqrt(s2 / 2);
  return Array.from({ length: N }, (_, n) => { let re = sd * g(), im = sd * g(); f.forEach((fi, i) => { re += A[i] * Math.cos(TAU * fi * n + phases[i]); im += A[i] * Math.sin(TAU * fi * n + phases[i]); }); return [re, im]; });
}
/** R̂ = (1/K) Σ x_n x_nᴴ over the K = N − M + 1 full tap vectors. */
export function sampleR(x, M) {
  const N = x.length, K = N - M + 1; if (K < 1) throw new RangeError('Need N ≥ M.');
  const R = Array.from({ length: M }, () => Array.from({ length: M }, () => [0, 0]));
  for (let n = M - 1; n < N; n++) for (let m = 0; m < M; m++) for (let k = m; k < M; k++) { const a = x[n - m], b = x[n - k]; R[m][k][0] += a[0] * b[0] + a[1] * b[1]; R[m][k][1] += a[1] * b[0] - a[0] * b[1]; }
  for (let m = 0; m < M; m++) for (let k = m; k < M; k++) { R[m][k][0] /= K; R[m][k][1] /= K; R[k][m] = [R[m][k][0], -R[m][k][1]]; }
  return R;
}

// ---------------------------------------------------------------- zeros and pseudo-spectra

/** Zeros of V(z) = Σ v[k]z⁻ᵏ, that is the roots of v[0]z^{M−1} + v[1]z^{M−2} + … + v[M−1] (Durand–Kerner). */
export function zeros(v) {
  let lead = 0; while (lead < v.length - 1 && Math.hypot(...v[lead]) < 1e-14) lead++;
  const c = v.slice(lead).map(z => cdiv(z, v[lead])), d = c.length - 1; if (d < 1) return [];
  const P = z => c.reduce((s, ck) => { const t = cmul(s, z); return [t[0] + ck[0], t[1] + ck[1]]; }, [0, 0]);
  let r = Array.from({ length: d }, (_, i) => cmul([0.4 + 0.9 ** i, 0], expj(TAU * i / d + 0.4)));
  for (let it = 0; it < 2000; it++) {
    let moved = 0;
    r = r.map((ri, i) => { let den = [1, 0]; r.forEach((rj, j) => { if (j !== i) den = cmul(den, [ri[0] - rj[0], ri[1] - rj[1]]); }); const step = cdiv(P(ri), den); moved = Math.max(moved, Math.hypot(...step)); return [ri[0] - step[0], ri[1] - step[1]]; });
    if (moved < 1e-15) break;
  }
  return r;
}
/** Angle of a zero as a frequency in (−0.5, 0.5]: the zero at angle −2πf maps to f. */
export const zeroFreq = z => { let f = -Math.atan2(z[1], z[0]) / TAU; if (f <= -0.5) f += 1; return f; };
export const pseudo = (f, vs) => 1 / vs.reduce((s, v) => { const [a, b] = project(f, v); return s + a * a + b * b; }, 0);
export const GRID = Array.from({ length: 2001 }, (_, i) => -0.5 + i / 2000);

/** Pisarenko with M = p + 1: the minimum eigenvector, its zeros and λ_min. */
export function pisarenko(model, R = exactR(model, model.f.length + 1)) {
  const E = eig(R), v = E.vectors[0], z = zeros(v);
  return { lambdaMin: E.values[0], values: E.values, v, zeros: z, freqs: z.map(zeroFreq).sort((a, b) => a - b), spectrum: f => pseudo(f, [v]) };
}
/** MUSIC with M > p + 1 and an assumed order p. */
export function music(R, p) {
  const M = R.length; if (!(Number.isInteger(p) && p >= 1 && p < M)) throw new RangeError(`p must be from 1 to ${M - 1}.`);
  const E = eig(R), noise = E.vectors.slice(0, M - p);
  return { values: E.values, noise, signal: E.vectors.slice(M - p), spectrum: f => pseudo(f, noise), zerosEach: noise.map(zeros) };
}
/** The p highest local maxima of s over (−0.5, 0.5], each refined by golden-section search. */
export function peaks(s, p, grid = GRID) {
  const v = grid.map(s), loc = [];
  for (let i = 0; i < v.length; i++) { const l = v[(i - 1 + v.length) % v.length], r = v[(i + 1) % v.length]; if (v[i] >= l && v[i] > r) loc.push(i); }
  loc.sort((a, b) => v[b] - v[a]);
  const h = grid[1] - grid[0];
  return loc.slice(0, p).map(i => { let a = grid[i] - h, b = grid[i] + h; const g = (Math.sqrt(5) - 1) / 2; for (let k = 0; k < 80; k++) { const c = b - g * (b - a), d = a + g * (b - a); if (s(c) > s(d)) b = d; else a = c; } return (a + b) / 2; }).sort((x, y) => x - y);
}
/** Do the p highest peaks of s sit within tol of distinct true frequencies? */
export function resolves(s, f, tol, grid = GRID) {
  const pk = peaks(s, f.length, grid); if (pk.length < f.length) return false;
  const used = new Set();
  return f.every(fi => { const j = pk.findIndex((q, k) => !used.has(k) && Math.abs(q - fi) <= tol); if (j < 0) return false; used.add(j); return true; });
}
/** Periodogram |Σ x[n]e^{−j2πfn}|²/N. */
export function periodogram(x) {
  return f => { let re = 0, im = 0; x.forEach(([a, b], n) => { const c = Math.cos(TAU * f * n), s = Math.sin(TAU * f * n); re += a * c + b * s; im += b * c - a * s; }); return (re * re + im * im) / x.length; };
}

/** The finite-data model of section 5: two equal harmonics centred on 0.2, Δ apart, at the given SNR in dB. */
export const finiteModel = (sep, snrDb) => ({ f: [0.2 - sep / 2, 0.2 + sep / 2], A: [1, 1], s2: 10 ** (-snrDb / 10) });

// ---------------------------------------------------------------- practice

const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
/** One harmonic in white noise: λ_max, λ_min, and the Pisarenko (M = 2) zero angle in degrees. */
export function practiceProblem(seed) {
  const r = createUniform(seed >>> 0), A = pick(r, [0.5, 0.8, 1, 1.5, 2]), s2 = pick(r, [0.1, 0.25, 0.5, 1]), M = pick(r, [3, 4, 5, 6, 8]), f = pick(r, [-0.35, -0.2, -0.1, 0.05, 0.15, 0.3, 0.4]);
  let deg = -360 * f; if (deg <= -180) deg += 360; if (deg > 180) deg -= 360;
  return { A, s2, M, f, answers: { lmax: M * A * A + s2, lmin: s2, angle: deg } };
}

// ---------------------------------------------------------------- practice text, grading and form fields

const minus = s => String(s).replace(/-/g, '−');
const fmt = (v, d = 3) => (v == null || Number.isNaN(v) ? '—' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
export const problemText = P => `One harmonic with amplitude ${P.A} at f = ${minus(P.f)}, in white noise of variance ${P.s2}, with M = ${P.M}.`;
export function solutionText(P) {
  return [`R_x = A²e(f)e(f)ᴴ + σ_w²I. e(f) is an eigenvector with eigenvalue A²·‖e(f)‖² + σ_w² = ${P.A}²·${P.M} + ${P.s2} = ${fmt(P.answers.lmax, 4)}.`,
    `Every vector orthogonal to e(f) has eigenvalue σ_w² = ${P.s2}, so λ_min = ${fmt(P.answers.lmin, 4)}; there are M − 1 = ${P.M - 1} of them.`,
    `With M = 2, V_min(z) has one zero, at e^{−j2πf}: angle −360°·(${minus(P.f)}) = ${fmt(P.answers.angle, 1)}°.`];
}
export function grade(answers, raw) {
  return [['lmax', 1e-3], ['lmin', 1e-3], ['angle', 0.05]].map(([k, tol], i) => { const s = String(raw[i]).trim().replace(/−/g, '-'), v = Number(s); return s !== '' && Number.isFinite(v) && Math.abs(v - answers[k]) <= tol; });
}
export const PRACTICE_FIELDS = [
  { id: 'ans-lmax', label: 'λ_max' },
  { id: 'ans-lmin', label: 'λ_min' },
  { id: 'ans-angle', label: 'Zero angle (degrees)' },
];
/** Raw strings, in PRACTICE_FIELDS order, that grade() accepts as fully correct. */
export function answerKey(P) { return [String(P.answers.lmax), String(P.answers.lmin), String(P.answers.angle)]; }
