/** Registry for the mixed review page. Each entry points at a published lesson whose engine exports
 *  practiceProblem(seed), problemText, solutionText, grade, PRACTICE_FIELDS and answerKey. Entries are
 *  append-only: `index` is part of every problem code, so it must never change or be reused. `note` is the lesson's
 *  own instruction or tolerance line from its practice paragraph, copied verbatim ('' when the prompt already
 *  carries it); a note may begin with a definition sentence from elsewhere on the lesson page,
 *  verbatim except that its subject names the lesson in place of "This page". `frame`, where present, wraps the engine's prompt in the lesson's surrounding sentence. */
import * as ztransform from './ztransform-engine.js';
import * as decimation from './decimation-engine.js';
import * as polyphase from './polyphase-engine.js';
import * as ifir from './ifir-engine.js';
import * as qmf from './qmf-engine.js';
import * as mchannel from './mchannel-engine.js';
import * as correlation from './correlation-engine.js';
import * as arma from './arma-engine.js';
import * as levinson from './levinson-engine.js';
import * as wiener from './wiener-engine.js';
import * as innovations from './innovations-engine.js';
import * as acf from './acf-engine.js';
import * as pfreq from './periodogram-frequency-engine.js';
import * as taper from './taper-engine.js';
import * as music from './music-engine.js';
import * as arest from './ar-estimation-engine.js';
import * as welch from './welch-engine.js';
import * as spectrogram from './spectrogram-engine.js';
import * as sparse from './sparse-engine.js';
import * as greedy from './greedy-engine.js';
import * as ista from './ista-engine.js';
import { AREAS, SUBTOPICS, SEQUENCE, ALIASES, SUBTOPIC_ALIASES } from './course-plan.js';

/** Topics (the four areas) in index order, with the ids used on the course index; see content/course-plan.json. */
export const TOPICS = AREAS.map(a => ({ id: a.id, label: a.title }));
/** Subtopic id of a registered lesson, from the lesson page's place in content/course-plan.json. */
export const subtopicOf = L => SEQUENCE.find(x => x.page === L.page)?.subtopic ?? null;
/** Resolve a ?chapter= or ?topic= value: an area id (or an earlier alias of one), or a subtopic with registered lessons. */
export function resolveChapter(value) {
  if (value == null) return null;
  if (Object.hasOwn(ALIASES, value)) return { topic: ALIASES[value], subtopic: null };
  if (Object.hasOwn(SUBTOPIC_ALIASES, value)) return resolveChapter(SUBTOPIC_ALIASES[value]);
  const s = SUBTOPICS.find(x => x.id === value);
  return s && LESSONS.some(L => subtopicOf(L) === s.id) ? { topic: s.area, subtopic: s.id, label: s.title } : null;
}

/** Problem codes are (seed − 1)·CODE_BASE + index, so CODE_BASE bounds the number of entries ever registered. */
export const CODE_BASE = 64;
export const MAX_SEED = 100000;

export const LESSONS = [
  { index: 0, slug: 'z-transform-roc', page: 'z-transform-roc', topic: 'multirate', title: 'Poles, Zeros and the Region of Convergence', engine: ztransform, note: 'Answers within 0.001 count.' },
  { index: 1, slug: 'decimation-aliasing', page: 'decimation-aliasing', topic: 'multirate', title: 'Decimation: Stretched Copies and Aliasing', engine: decimation, note: '' },
  { index: 2, slug: 'polyphase-noble', page: 'polyphase-noble', topic: 'multirate', title: 'Polyphase and the Noble Identities', engine: polyphase, note: '' },
  { index: 3, slug: 'ifir-multistage', page: 'ifir-multistage', topic: 'multirate', title: 'Cheaper Filters: IFIR and Multistage Decimation', engine: ifir, note: 'Lengths must be exact.' },
  { index: 4, slug: 'qmf-perfect-reconstruction', page: 'qmf-perfect-reconstruction', topic: 'multirate', title: 'Two-Channel Filter Banks and Perfect Reconstruction', engine: qmf, note: '', frame: t => t.replace(/^a /, 'A ') },
  { index: 5, slug: 'm-channel-filter-bank', page: 'm-channel-filter-bank', topic: 'multirate', title: 'M-Channel Maximally Decimated Filter Banks', engine: mchannel, note: 'Counts must be exact; the centre within 0.001.' },
  { index: 6, slug: 'correlation-matrix', page: 'correlation-matrix', topic: 'prediction', title: 'The Correlation Matrix: Toeplitz, Hermitian, Nonnegative', engine: correlation, note: 'Give r[0], r[1] and the two eigenvalues of the 2 × 2 correlation matrix.' },
  { index: 7, slug: 'arma-shaping', page: 'arma-shaping', topic: 'prediction', title: 'Shaping White Noise: Poles Make Peaks, Zeros Make Notches', engine: arma, note: 'Give a[1] and a[2] of A(z), and b[1] of B(z) = 1 + b[1]z⁻¹ + z⁻².' },
  { index: 8, slug: 'levinson-durbin', page: 'levinson-durbin', topic: 'prediction', title: 'Levinson–Durbin Recursion: Reflection Coefficients and Valid Autocorrelations', engine: levinson, note: 'Answers within 0.5% are accepted; fractions such as 3/4 are fine. Use the prediction-error sign Γ_m = −Δ_{m−1}/P_{m−1}.' },
  { index: 9, slug: 'wiener-error-surface', page: 'wiener-error-surface', topic: 'prediction', title: 'FIR Wiener Filter: Error Surface and Orthogonality', engine: wiener, note: '' },
  { index: 10, slug: 'innovations', page: 'innovations', topic: 'prediction', title: 'Innovations: Turning a Correlated Process into an Orthogonal One', engine: innovations, note: 'Answers within 0.001 count.' },
  { index: 11, slug: 'acf-estimation', page: 'acf-estimation', topic: 'spectral', title: 'Autocorrelation Estimation: 1/N versus 1/(N−k)', engine: acf, note: 'Fractions such as 7/3 are accepted; decimals within 0.01 are accepted.' },
  { index: 12, slug: 'periodogram-frequency', page: 'periodogram', topic: 'spectral', title: 'Periodogram Explorer', engine: pfreq, note: 'Answers within 0.5% are accepted; fractions are fine.' },
  { index: 13, slug: 'taper-bias-variance', page: 'taper-bias-variance', topic: 'spectral', title: 'Tapers: Leakage Bias and Periodogram Variance', engine: taper, note: 'Answers within 0.5% are accepted; fractions such as 5/2 are fine.' },
  { index: 14, slug: 'pisarenko-music', page: 'pisarenko-music', topic: 'spectral', title: 'Frequencies from Eigenvectors: Pisarenko and MUSIC', engine: music, note: 'Give the largest and smallest eigenvalues of R_x, and the angle in degrees, in (−180, 180], of the zero of V_min(z) when M = 2.' },
  { index: 15, slug: 'ar-spectral-estimation', page: 'ar-spectral-estimation', topic: 'spectral', title: 'Parametric (AR) Spectral Estimation: Fits and Model Order', engine: arest, note: 'The AR spectral-estimation lesson writes x[n] = −a_1x[n−1] − … − a_px[n−p] + w[n], so P(f) = σ²/|1 + Σ a_ke^{−j2πfk}|². Answers within 0.5% are accepted, and fractions such as 17/48 are fine.', frame: t => `The biased ACF of a record is r̂ = ${t}. Fit an AR(2) model by the Yule–Walker equations.` },
  { index: 16, slug: 'welch-multitaper', page: 'welch-multitaper', topic: 'spectral', title: 'Taming Periodogram Variance: Welch Averaging and Multitaper', engine: welch, note: '' },
  { index: 17, slug: 'spectrogram', page: 'spectrogram', topic: 'spectral', title: 'The Spectrogram: Trading Time for Frequency Resolution', engine: spectrogram, note: '' },
  { index: 18, slug: 'sparse-recovery', page: 'sparse-recovery', topic: 'sparsity', title: 'Sparse Recovery: Shrink, Threshold and ℓ1', engine: sparse, note: '' },
  { index: 19, slug: 'sparse-greedy', page: 'sparse-greedy', topic: 'sparsity', title: 'Greedy Sparse Recovery: Matching Pursuit and OMP', engine: greedy, note: 'Number the columns from 1. Answers within 0.005 are accepted for the coefficient and the residual norm.' },
  { index: 20, slug: 'sparse-algorithms', page: 'sparse-algorithms', topic: 'sparsity', title: 'Sparse Algorithms and Guarantees: ISTA, FISTA and the RIP', engine: ista, note: 'Enter each vector as three numbers separated by commas. Answers within 0.005 per entry are accepted.' },
];

export const lessonHref = L => `./visualizations/${L.page}.html`;
export const encodeCode = (L, seed) => (seed - 1) * CODE_BASE + L.index;
/** Problem code → { lesson, seed }, or null for a code that names no registered lesson. */
export function decodeCode(code) {
  const c = Number(code); if (!Number.isInteger(c) || c < 0) return null;
  const lesson = LESSONS.find(L => L.index === c % CODE_BASE), seed = Math.floor(c / CODE_BASE) + 1;
  return lesson && seed <= MAX_SEED ? { lesson, seed } : null;
}

/** A rendered problem: everything the page shows for one code, built only from the lesson engine. */
export function buildProblem(lesson, seed) {
  const E = lesson.engine, P = E.practiceProblem(seed), text = E.problemText(P).replace(/\s+/g, ' ').trim();
  return { lesson, seed, code: encodeCode(lesson, seed), P, prompt: lesson.frame ? lesson.frame(text) : text, note: lesson.note, steps: E.solutionText(P), fields: E.PRACTICE_FIELDS, grade: raw => E.grade(P.answers, raw), key: () => E.answerKey(P) };
}

/** Deterministic session generator: pick a lesson uniformly among the checked topics, then a seed. */
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function drawProblem(rng, topicIds, subtopic = null) {
  const pool = LESSONS.filter(L => topicIds.includes(L.topic) && (subtopic == null || subtopicOf(L) === subtopic)); if (!pool.length) return null;
  const lesson = pool[Math.floor(rng() * pool.length)], seed = 1 + Math.floor(rng() * MAX_SEED);
  return buildProblem(lesson, seed);
}
