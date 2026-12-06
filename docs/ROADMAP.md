# ENEE 630 roadmap, acceptance criteria and recovery

Persistent planning record for this repository. GitHub issues remain the authoritative backlog
(standard: AI-DEVELOPMENT.md, portal revision `99e3aeb`); this file summarizes direction and the
course-specific rules a lesson must meet. Update it in the same PR that changes the plan.

This file holds durable direction and requirements only. Transient status (open PRs, CI,
deployment and live-verification state, review queues) belongs in GitHub issues, PRs and the
checkpoint comments on #25, not here.

Last reviewed: 2026-12-03.

## 1. Lesson inventory

Lessons published from `site/` (https://rhhanson-umd.github.io/ENEE-630/); check `main` and the
latest #25 checkpoint for their current state:

| Topic | Lesson | Engine |
| --- | --- | --- |
| Multirate | Sampling and aliasing | `sampling-spectra-engine.js` |
| Multirate | Decimation: stretched copies and aliasing | `decimation-engine.js` |
| Linear prediction | Forward/backward predictor | `prediction-engine.js` |
| Linear filtering | FIR Wiener filter: error surface and orthogonality | `wiener-engine.js` |
| State-space estimation | Kalman one-step predictor | `kalman-engine.js` |
| Spectral estimation | Autocorrelation estimation, 1/N versus 1/(N−k) | `acf-engine.js` |
| Spectral estimation | Periodogram averaging; all frequencies, tapers and normalization | `periodogram-engine.js`, `periodogram-frequency-engine.js` |
| Spectral estimation | Spectral leakage and tapering (deterministic) | inline page script |
| Spectral estimation | Taper bias and periodogram variance | `taper-engine.js` |

Suspected source discrepancies are kept in the owner’s private notes and never published; lessons state the correct result without commenting on the source.

## 2. Roadmap (in priority order)

Each item needs its own issue, acceptance criteria and PR, within the limit of three substantial
unmerged PRs. Instructor coverage must be confirmed from the exact source before it is cited.

1. **P2, linear prediction: Levinson–Durbin recursion.** Order-by-order reflection
   coefficients, prediction-error power, |k_m| < 1 ⇔ positive definite Toeplitz, and the
   failure when a non-PSD (1/(N−k)) autocorrelation is used. Reuse `acf-engine.js` and
   `prediction-engine.js`.
2. **P2, parametric spectral estimation.** Yule–Walker AR fits, model order and mismatch,
   compared with the nonparametric estimates already published.
3. **P2, nonparametric variance reduction.** Blackman–Tukey lag windows (and when they keep
   the estimate nonnegative) and non-overlapping segment averaging. Overlapped-segment averaging
   stays out of scope because it is tied to an assignment.
4. **P2, multirate.** Decimation and interpolation filters and polyphase structures, after a
   verified source audit (#2, #3).
5. **P1, consolidation (after review).** Spectral engines duplicate an FFT, seeded generators,
   AR autocorrelation (Yule–Walker) and taper definitions (`periodogram-engine.js`,
   `periodogram-frequency-engine.js`, `taper-engine.js`, `acf-engine.js`), and lessons carry
   separate stylesheets. Tracked in #40. Consolidate stylesheets only for a demonstrated
   maintenance benefit. Anything that belongs in `learning-core` goes through an issue for
   infrastructure review, not a direct change.
6. **P1, infrastructure:** CI static-site, accessibility and publication checks (#9), source
   and figure audit registry (#8), syllabus guide (#5), concept map (#4).
7. **Future (coverage unverified):** sparsity-aware signal processing.

## 3. Mathematical acceptance criteria for ENEE 630 lessons

These add to MATHEMATICAL-VALIDATION.md. A lesson is not implementation-complete until each
applicable item holds and has a test.

**Conventions**
- Frequency is in cycles/sample on [−½, ½].
- r[k] = E{x[n+k]x*[n]}.
- Periodogram P̂(f) = (1/N)|Σ h[n]x[n]e^{−j2πfn}|².
- Taper normalization must be stated: energy, Σh² = N; or coherent gain, Σh = N. Where a textbook omits or moves a factor, say how the conversion is made.

**Exact versus asymptotic**
- Label every result as exact for finite N (for example, E P̂ as a kernel-smoothed PSD, or the Gaussian identity Var P̂ = (E P̂)² + |Q|²) or as asymptotic.
- Give the assumptions of every asymptotic statement:
  - Gaussian or linear process;
  - stationarity;
  - continuous PSD;
  - summable autocorrelation;
  - fixed frequency away from 0 and ½.
- Treat f = 0 and f = ½ separately for real data.

**Variance and consistency**
- Never claim that a variance decreases with record length, or that an estimator is consistent, from wide-sense stationarity alone. Name the ergodicity or mixing condition it needs.
- Use the random-phase sinusoid at f₀ = 0 or ½ as the standard counterexample: it is WSS but not ergodic in correlation.
- State periodogram variance with the full applicable covariance terms, not as P² or (E P̂)² alone. Write X(f) = N^(−1/2) Σ h[n]x[n]e^{−j2πfn}, so P̂ = |X|². For zero-mean Gaussian data:
  - Var P̂(f) = |E{X(f)X*(f)}|² + |E{X(f)X(f)}|² = (E P̂(f))² + |Q(f)|², exact for finite N.
  - The first term comes from the covariance E{XX*} = E P̂. The second comes from the complementary covariance (pseudo-covariance) Q(f) = E{X(f)²}, which is generally nonzero for real data. At f = 0 and ½, X is real, so |Q| = E P̂ and the variance doubles; near those frequencies Q is not negligible.
  - Between frequencies, Cov(P̂(f₁), P̂(f₂)) = |E{X(f₁)X*(f₂)}|² + |E{X(f₁)X(f₂)}|².
  - For non-Gaussian i.i.d. data with fourth cumulant κ₄, add κ₄ Σ h⁴[n] / N² at every frequency.
  - "Var P̂ ≈ P²" is an asymptotic statement only. It needs the assumptions above, a frequency away from 0 and ½, and negligible bias and leakage. Where those fail, (E P̂)² + |Q|² can differ from P² by orders of magnitude.

**Validity checks**
- A finite frequency grid or computed eigenvalues are numerical evidence, never proof, of nonnegativity or positive semidefiniteness.
- Thresholds must scale with the data. For example, use a tolerance proportional to the l1 norm of the lags.
- Keep theorems, such as "the 1/N correlogram equals the periodogram, which is nonnegative", separate from these numerical checks.

**Lines and edges**
- Spectral lines carry stated powers: A²/4 at ±f₀, or one line of power A²/2 at 0 or ½.
- Sinusoid models state their allowed f₀ range and phase law.

**Simulation**
- Seed every simulation and keep it reproducible.
- Ensemble bands are not confidence intervals.
- Give standard errors of Monte Carlo summaries from the right distribution. For example, the ratio Var/E² has standard error near √(8/R) for a χ²₂ spread.

**Independent validation**
- Test against closed forms (white noise, AR(1)), brute-force DTFT sums, simulation with justified tolerances, and degenerate or counterexample cases. A test must not repeat the engine's own formula.

**Course sources**
- Pages carry no dates and no lecture, lesson or slide numbers; cite the textbook section where a page already names one, plus an open source.
- Suspected source discrepancies are kept in the owner’s private notes and never published; lessons state the correct result without commenting on the source.
- Never publish homework-specific solutions or restricted examples.

## 4. Checkpoint and recovery

**Where checkpoints live.** Post a publication-safe checkpoint comment on #25 after each substantial step, before switching repositories, and before stopping. Each checkpoint records:
- timestamp;
- branch, issue, PR and latest commit;
- acceptance criteria met and outstanding;
- tests actually run, with counts;
- CI and deployment state;
- blockers;
- the next concrete action.

**To resume after an interruption:**
1. `git status` and `git fetch`. Never discard uncommitted work you did not create; ask first.
2. Read CLAUDE.md, AGENTS.md, this file, and the latest checkpoint on #25.
3. `gh pr list` and `gh issue list`. Check each open PR's head, CI and mergeability.
4. Check out the branch named in the checkpoint, merge `origin/main` if it is behind, and run `npm test`.
5. Continue from the checkpoint's next action. Never treat a historical checkpoint as proof of the current state; GitHub and `main` are canonical.

**States to report separately:** implemented, locally validated, PR open, remote checks passed, merged, deployed, live verified.

**Restrictions while recovering:**
- Merging requires the owner's review or explicit, PR-specific integration authority.
- Never force-push a published branch or rewrite `main`.
- Never weaken the publication gate or Gitleaks to clear a failure.
