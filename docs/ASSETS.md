# Published image assets: provenance and review

Every image published from `site/` has an entry here. These rules follow the Learning Lab figure provenance standard (`docs/standards/FIGURE-PROVENANCE.md` in the portal repository): provenance, publication rights and the accuracy of any displayed mathematics must be reviewed before an image is published.

Interactive figures computed by this site's own code are covered by the lesson tests and do not need an entry here. Every published figure, this cover included, also has a machine-checked provenance record in `content/figures.json`.

## `site/assets/enee-630-cover.png`

| Field | Record |
| --- | --- |
| Used on | `site/index.html` (course cover, with descriptive alt text) |
| Basis | Owner-created artwork. Created by the site owner with an AI image tool (ChatGPT) from the owner's own prompts; reviewed by the owner. It is not derived from course materials, textbook figures or other third-party images. |
| Rights | The owner confirmed on 2026-12-06 that it is owner-created. |
| Displayed mathematics | Reviewed 2026-12-06. Three suspected issues are listed for the owner below; the image is unchanged. |

Mathematics shown on the cover, reviewed on 2026-12-06:
- **Multirate branches.** x[n] passes through ↑L, H₀(z), ↓M and through ↑L, H₁(z), ↓M, and the branch outputs combine into y[n]. Each branch is a standard rational-rate (L/M) structure. Correct as a cover-level diagram; the summing point is implied rather than drawn.
- **Spectral estimation.** The PSD S_xx(ω) is sketched nonnegative against ω, as a power spectrum must be. Correct.
- **Linear prediction.** A(z) = 1 + Σ_{k=1}^{p} a_k z^{−k} and x[n] + Σ_{k=1}^{p} a_k x[n−k] = e[n] agree with each other: A(z)X(z) = E(z). Correct. Note: this is the opposite sign convention for a_k from the site's AR lessons, which write x[n] = a₁x[n−1] + … + e[n]. Both conventions are standard.
- **Estimation.** θ̂ = argmin_θ ‖y − Xθ‖² + λ‖θ‖² is ridge-regularised least squares (λ ≥ 0). Correct.
- **h[n] stem plot.** A causal, decaying, nonnegative impulse response, such as aⁿu[n] with 0 < a < 1. Correct.
- The waveform x[n] and the surrounding glow and grid are decorative, not plotted data.

Suspected issues for the owner (not changed here):
1. **Adaptive-filter sign.** Both inputs to the summing junction are unmarked "+", so as drawn e[n] = d[n] + (w ∗ x)[n]. The usual convention is e[n] = d[n] − y[n], with a minus sign on the filter-output input.
2. **H(z) panel frequency axis.** The axis is ω in rad/sample on a log scale from 10⁻¹ to 10¹. A discrete-time frequency response is 2π-periodic, so only 0 ≤ ω ≤ π is meaningful, and values above π (about 3.14) repeat the response. The panel also plots a magnitude in dB, which would be written 20 log₁₀|H(e^{jω})| rather than H(z).
3. **Y(e^{jω}) panel.** The panel shows a time–frequency spectrogram (Frequency against Time). Y(e^{jω}) is a single DTFT with no time axis; a spectrogram is the short-time Fourier transform magnitude, |Y(m, ω)|² for frame m.
