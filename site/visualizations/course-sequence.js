/**
 * ENEE 630 material progression: the single source of the subject map.
 * Four areas, each split into subtopics in the order the material builds; every lesson page
 * belongs to exactly one subtopic. scripts/build-sequence.mjs writes this into index.html,
 * learning-guide.html and reference.html; review.html?chapter=<subtopic id> reviews one subtopic.
 */
const SRC = {
  ocw6341: { label: 'MIT OCW 6.341, <em>Discrete-Time Signal Processing</em>', href: 'https://ocw.mit.edu/courses/6-341-discrete-time-signal-processing-fall-2005/', licence: 'CC BY-NC-SA' },
  vk: { label: 'Vetterli &amp; Kovačević, <em>Wavelets and Subband Coding</em>', href: 'https://waveletsandsubbandcoding.org/', licence: 'free to read' },
  ocw6011: { label: 'MIT OCW 6.011, <em>Introduction to Communication, Control and Signal Processing</em>', href: 'https://ocw.mit.edu/courses/6-011-introduction-to-communication-control-and-signal-processing-spring-2010/', licence: 'CC BY-NC-SA' },
  labbe: { label: 'Labbe, <em>Kalman and Bayesian Filters in Python</em>', href: 'https://github.com/rlabbe/Kalman-and-Bayesian-Filters-in-Python', licence: 'CC BY' },
  sasp: { label: 'J. O. Smith III, <em>Spectral Audio Signal Processing</em>', href: 'https://ccrma.stanford.edu/~jos/sasp/', licence: 'free to read' },
  htw: { label: 'Hastie, Tibshirani &amp; Wainwright, <em>Statistical Learning with Sparsity</em>', href: 'https://hastie.su.domains/StatLearnSparsity/', licence: 'free to read' },
  ocw18065: { label: 'MIT OCW 18.065, <em>Matrix Methods in Data Analysis, Signal Processing, and Machine Learning</em>', href: 'https://ocw.mit.edu/courses/18-065-matrix-methods-in-data-analysis-signal-processing-and-machine-learning-spring-2018/', licence: 'CC BY-NC-SA' },
};

/** A lesson: its page in site/visualizations/, the index card (title, line) and the study-guide card (guideTitle, guideLine). */
const L = (page, title, line, guideTitle, guideLine) => ({ page, title, line, guideTitle: guideTitle ?? title, guideLine: guideLine ?? line });

export const AREAS = [
  {
    id: 'multirate', title: 'Multirate signal processing',
    blurb: 'Build intuition about changing sampling rates and implementing analysis/synthesis systems efficiently.',
    guideBlurb: 'Sampling-rate conversion and efficient multirate architectures.',
    subtopics: [
      { id: 'multirate-basics', title: 'DSP review and multirate basics', line: 'The z-transform and its region of convergence, sampling and aliasing, and the decimator and expander.', source: SRC.ocw6341, lessons: [
        L('z-transform-roc', 'Place poles, zeros and the ROC', 'Pick a region of convergence and see the sequence it names, whether the system is causal and stable, its DTFT, Parseval and convolution.'),
        L('sampling-aliasing', 'Try sampling and aliasing', 'Adjust signal frequency, sampling rate and phase; observe the Nyquist boundary and alias frequency.', 'Interactive: sampling aliasing', 'Original synthetic frequency folding and Nyquist boundary example'),
        L('decimation-aliasing', 'Try decimation and aliasing', 'See the M stretched, shifted copies in the spectrum of x[Mn], find exactly when they overlap, and add an anti-alias filter.', 'Interactive: decimation and aliasing', 'The M-copy spectrum of x[Mn], the condition ω₀ &gt; π/M and the anti-alias filter'),
      ] },
      { id: 'polyphase-multistage', title: 'Polyphase structures and multistage design', line: 'The noble identities, polyphase components, interpolated FIR filters and multistage decimation.', source: SRC.ocw6341, lessons: [
        L('polyphase-noble', 'Run every filter at the low rate', 'Check the noble identities sample by sample, split a filter into polyphase components, and count what the efficient decimator, interpolator and L/M converter save.', 'Interactive: polyphase and the noble identities', 'Noble identities, Type I and Type II components, efficient decimation and interpolation, and the L/M converter'),
        L('ifir-multistage', 'Build cheaper filters', 'See filter length grow like 1/Δω, then cut it with an interpolated FIR G(z^M)I(z) and with multistage decimation, choosing the stretch and the factorization that cost the fewest multiplies.'),
      ] },
      { id: 'two-channel-banks', title: 'Two-channel filter banks', line: 'Alias cancellation, the QMF choice and perfect reconstruction from two subbands.', source: SRC.vk, lessons: [
        L('qmf-perfect-reconstruction', 'Rebuild a signal from two subbands', 'Cancel the alias term of a two-channel bank, grade the QMF choice against five requirements, and build a polyphase matrix with an FIR inverse.', 'Interactive: two-channel filter banks and perfect reconstruction', 'Distortion and alias terms, alias cancellation, QMF, linear-phase prototypes and polyphase perfect reconstruction'),
      ] },
      { id: 'm-channel-banks', title: 'M-channel filter banks and subband coding', line: 'Maximally decimated M-channel banks, DFT banks from one prototype, and subband coding.', source: SRC.vk, lessons: [
        L('m-channel-filter-bank', 'Go from two channels to M', 'See the M alias components of a maximally decimated bank, test perfect reconstruction with R(z)E(z), build a DFT bank from one prototype, and check an all-pass section.'),
      ] },
    ],
  },
  {
    id: 'prediction', title: 'Linear prediction and filtering',
    blurb: 'Investigate how observations, correlation and model assumptions determine optimal linear estimates.',
    guideBlurb: 'Relate estimation error to covariance and projection in linear signal models.',
    subtopics: [
      { id: 'random-processes-arma', title: 'Discrete-time random processes and ARMA models', line: 'Wide-sense stationarity, the correlation matrix, and white noise shaped by poles and zeros.', source: SRC.ocw6011, lessons: [
        L('correlation-matrix', 'Look inside the correlation matrix', 'Build R for five WSS models, check that it is Toeplitz, Hermitian and nonnegative, compare its eigenvalues with the PSD, see the rank of a harmonic, and test mean ergodicity.', 'Interactive: the correlation matrix', 'Toeplitz and Hermitian structure, nonnegative eigenvalues against the PSD, one harmonic with and without noise, partitioning and mean ergodicity'),
        L('arma-shaping', 'Shape white noise with poles and zeros', 'Place poles and zeros and watch the PSD form peaks and notches; check r_x three ways, solve Yule–Walker exactly and expand an ARMA(1,1) model.', 'Interactive: shaping white noise', 'Pole-zero PSDs, white noise through an LTI system, Yule–Walker and ARMA as AR(∞) or MA(∞)'),
      ] },
      { id: 'wiener-filtering', title: 'Wiener filtering', line: 'The mean-square error surface, the Wiener–Hopf equations and the orthogonality principle.', source: SRC.ocw6011, lessons: [
        L('wiener-error-surface', 'Explore the FIR Wiener filter', 'Drag a two-tap filter across its mean-squared-error bowl, solve R a = p, and watch the error become orthogonal to the inputs.', 'Interactive: FIR Wiener filter', 'The error surface, R a = p and the orthogonality conditions'),
      ] },
      { id: 'linear-prediction', title: 'Linear prediction', line: 'Forward and backward prediction, the Levinson–Durbin recursion and reflection coefficients, lattice structures, and innovations.', source: SRC.ocw6011, note: 'Example limitation: AR(1) one-sided Markov prediction is not a general ARMA/Toeplitz solver.', lessons: [
        L('prediction', 'Try the original forward/backward predictor', 'Change correlation, order and observed sample for a stationary Gaussian AR(1) model.', 'Interactive: AR(1) prediction', 'Original restricted-model example; not a general Toeplitz solver'),
        L('levinson-durbin', 'Run the Levinson–Durbin recursion', 'Reflection coefficients, error power and Toeplitz validity for AR, MA, sinusoidal, estimated or typed autocorrelations.', 'Interactive: Levinson–Durbin recursion', 'General real Toeplitz solver up to order 12, with singular and invalid sequences'),
        L('innovations', 'Turn a correlated process into innovations', 'Run Gram–Schmidt on samples of an AR(2) or ARMA(1,1) process, read R = L D Lᵀ, match D to the prediction-error powers, and build an estimate one innovation at a time.', 'Interactive: innovations', 'Gram–Schmidt on a process, R = L D Lᵀ, the forward prediction errors and estimation in an orthogonal basis'),
      ] },
      { id: 'kalman-filtering', title: 'Kalman filtering and smoothing', line: 'State-space models, the Kalman recursion and its innovations.', source: SRC.labbe, lessons: [
        L('kalman-predictor', 'Step through the Kalman predictor', 'Run the five one-step-predictor equations on a constant-velocity target; watch the gain converge and the innovations stay white.', 'Interactive: Kalman one-step predictor', 'The five-step recursion, the Riccati map and white innovations'),
      ] },
    ],
  },
  {
    id: 'spectral', title: 'Spectral estimation',
    blurb: 'Compare the resolution, bias, variance and assumptions of finite-record power spectrum estimators.',
    guideBlurb: 'Learn which assumptions support finite-record frequency-domain estimates.',
    subtopics: [
      { id: 'nonparametric-spectra', title: 'Non-parametric spectral estimation', line: 'Autocorrelation estimates, the periodogram, leakage and tapering, and Bartlett/Welch averaging and multitaper estimates.', source: SRC.sasp, lessons: [
        L('acf-estimation', 'Try the autocorrelation estimation explorer', 'Compare 1/N and 1/(N−k) estimates, Toeplitz eigenvalues and the correlogram.', 'Interactive: autocorrelation estimation', 'Original 1/N versus 1/(N−k) estimator, Toeplitz validity and correlogram experiment'),
        L('periodogram', 'Try the original periodogram explorer', 'Investigate variance reduction for independent Gaussian white-noise estimates at zero frequency.', 'Interactive: periodogram averaging', 'Original Gaussian white-noise zero-frequency experiment'),
        L('spectral-leakage', 'Try spectral leakage and tapering', 'Compare rectangular and Hann windows, on-bin/off-bin sinusoids, and Parseval energy.', 'Interactive: finite-record spectral leakage', 'Original rectangular versus Hann windowed DFT experiment'),
        L('taper-bias-variance', 'Explore taper bias and periodogram variance', 'AR(2) and AR(4) spectra: side-lobe leakage, main-lobe smoothing, and a variance that does not shrink.', 'Interactive: taper bias and periodogram variance', 'Original random-process experiment with an AR(4) data model'),
        L('welch-multitaper', 'Tame periodogram variance', 'Welch averaging and Slepian multitaper estimates: variance from 200 seeded records against bias and resolution.', 'Interactive: Welch averaging and multitaper', 'Original AR models: segment averaging and Slepian tapers, measured on 200 seeded records'),
      ] },
      { id: 'parametric-spectra', title: 'Parametric spectral estimation', line: 'AR, MA and ARMA spectral models, Yule–Walker and least-squares fits, and model order.', source: SRC.ocw6341, lessons: [
        L('ar-spectral-estimation', 'Fit an AR spectral estimate', 'Yule–Walker and least-squares fits, pole locations, and FPE, AIC and MDL order selection on three test processes.', 'Interactive: AR spectral estimation', 'Original Yule–Walker versus least-squares fits and model-order selection'),
      ] },
      { id: 'time-frequency-estimation', title: 'Time-varying spectra and frequency estimation', line: 'The short-time Fourier transform and the spectrogram; frequencies of sinusoids in noise from the signal and noise subspaces (Pisarenko and MUSIC).', source: SRC.ocw6341, further: SRC.sasp, lessons: [
        L('spectrogram', 'Read a spectrogram', 'Short-time Fourier transform of a chirp, a tone burst and a noise step: window length, hop, window type and the time–frequency trade-off.', 'Interactive: the spectrogram', 'Original chirp, burst and noise-step signal: window length, hop and the time–frequency trade-off'),
        L('pisarenko-music', 'Find frequencies from eigenvectors', 'Split the correlation matrix into signal and noise subspaces, read frequencies from the zeros of noise eigenvectors with Pisarenko and MUSIC, and beat the periodogram&#39;s 1/N limit.', 'Interactive: Pisarenko and MUSIC', 'The eigen-split, zeros of noise eigenvectors, and resolution beyond 1/N'),
      ] },
    ],
  },
  {
    id: 'sparsity', title: 'Sparsity-aware signal processing',
    blurb: 'Represent signals with few nonzero coefficients, and recover a sparse vector from fewer measurements than unknowns.',
    guideBlurb: 'Represent signals with few nonzero coefficients, and recover a sparse vector from fewer measurements than unknowns.',
    subtopics: [
      { id: 'sparse-models-l1', title: 'Sparse models and ℓ1 minimization', line: 'Sparse representations, underdetermined linear systems, and ℓ1 minimization.', source: SRC.htw, further: SRC.ocw18065, lessons: [
        L('sparse-recovery', 'Find the sparse solution', 'Compare ridge shrinkage with the ℓ1 soft threshold, watch the ℓ1 diamond touch a solution set at a sparse point, compute spark and coherence, and recover sparse vectors by linear programming.', 'Interactive: sparse recovery', 'Least squares, ridge and soft thresholding, solution-set geometry, spark and coherence, and basis pursuit as a linear program'),
      ] },
      { id: 'greedy-sparse', title: 'Greedy methods', line: 'Matching pursuit and orthogonal matching pursuit.', source: SRC.htw, lessons: [
        L('sparse-greedy', 'Pick columns one at a time', 'Step through matching pursuit and orthogonal matching pursuit, see why MP selects a column again and OMP never does, watch a coherent column take the first pick, and compare exact-support rates over random trials.', 'Interactive: greedy sparse recovery', 'Matching pursuit and OMP, stopping rules, cost per iteration, a wrong first pick, and support-recovery trials'),
      ] },
      { id: 'sparse-algorithms', title: 'Algorithms and guarantees', line: 'Iterative shrinkage (ISTA and FISTA), the restricted isometry property and compressed sensing.', source: SRC.htw, lessons: [
        L('sparse-algorithms', 'Iterate to the ℓ1 solution', 'Derive ISTA as a gradient step plus a soft threshold, compare its O(1/k) rate with the O(1/k²) of FISTA, follow the iterates in the plane, sample restricted-isometry constants of Gaussian matrices and map where ℓ1 recovery succeeds.', 'Interactive: ISTA, FISTA and the RIP', 'Proximal gradient steps, ISTA and FISTA rates, the iterate path, sampled restricted-isometry constants and a recovery grid'),
      ] },
    ],
  },
];

/** Every subtopic in order, with its area id. */
export const SUBTOPICS = AREAS.flatMap(a => a.subtopics.map(s => ({ ...s, area: a.id })));
/** Lesson pages in progression order. */
export const SEQUENCE = SUBTOPICS.flatMap(s => s.lessons.map(l => ({ ...l, subtopic: s.id, area: s.area })));
/** Earlier ?chapter= / ?topic= values and their current targets (area ids are unchanged). */
export const ALIASES = { multirate: 'multirate', prediction: 'prediction', spectral: 'spectral', sparsity: 'sparsity' };
/** Earlier subtopic ids and the subtopic that now holds their lessons; kept as anchors and ?chapter= values. */
export const SUBTOPIC_ALIASES = { 'subspace-frequency': 'time-frequency-estimation' };

/** Shared navigation, generated into every published page. */
export const courseNavigation = {
 brand:'ENEE 630 / Learning Lab',home:'index.html',source:'https://github.com/RHHanson-UMD/ENEE-630',
 primary:[{label:'Topics',href:'index.html#topics'},{label:'Study guide',href:'study-guide.html'},{label:'Resources',href:'resources.html'},{label:'Search',href:'search.html'}],
 tools:[{label:'Mixed review',href:'review.html'},{label:'Reference sheet',href:'reference.html'},{label:'Mastery checks',href:'mastery.html'}],
};
