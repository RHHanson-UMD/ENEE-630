import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ORDER, levinson, directSolve, determinant, compareDirect, toeplitzEigenvalues, filterZeros, signConventions,
  partialCorrelation, ar2Acf, makeSequence, analyze, derivationSteps, practiceProblem, checkNumeric,
} from '../site/visualizations/levinson-engine.js';

const close = (a, b, tol = 1e-10, msg = '') => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg} ${a} vs ${b}`);
const gammas = res => res.orders.slice(1).map(o => o.Gamma);

test('AR(1): closed form Γ1 = −ρ, P1 = σ² and every later Γ is zero', () => {
  for (const rho of [-0.9, -0.3, 0.5, 0.8]) {
    const r = Array.from({length: 9}, (_, k) => rho ** k / (1 - rho * rho)); // independent closed form
    const res = levinson(r, 8);
    assert.equal(res.status, 'valid');
    close(res.orders[1].Gamma, -rho, 1e-12, 'Γ1'); close(res.orders[1].P, 1, 1e-12, 'P1');
    for (const o of res.orders.slice(2)) { assert.ok(Math.abs(o.Gamma) < 1e-12, `Γ${o.m}`); close(o.P, 1, 1e-12); }
    // The engine's own AR(1) sequence agrees with the closed form.
    makeSequence({kind: 'ar1', rho}, 8).r.forEach((v, k) => close(v, r[k], 1e-12));
  }
});

test('AR(2): Γ2 = ρ² (= −c2), P2 = 1, later Γ = 0, and A2(z) has zeros at the poles ρe^{±j2πf}', () => {
  for (const [rho, f] of [[0.9, 0.15], [0.5, 0.05], [0.7, 0.4]]) {
    const c1 = 2 * rho * Math.cos(2 * Math.PI * f), c2 = -rho * rho;
    // Independent: Yule–Walker in closed form, r1/r0 = c1/(1 − c2); r0 from the variance identity.
    const res = levinson(ar2Acf(rho, f, 6).r, 6);
    close(res.orders[1].Gamma, -c1 / (1 - c2), 1e-12, 'Γ1');
    close(res.orders[2].Gamma, rho * rho, 1e-12, 'Γ2');
    close(res.orders[2].P, 1, 1e-12, 'P2');
    for (const o of res.orders.slice(3)) assert.ok(Math.abs(o.Gamma) < 1e-11);
    const z = filterZeros(res.orders[2].a);
    for (const zi of z) { close(zi.mag, rho, 1e-9, '|z|'); close(Math.abs(Math.atan2(zi.im, zi.re)), 2 * Math.PI * f, 1e-8, 'angle'); }
  }
});

test('MA(1): Γm matches the closed-form partial autocorrelation and never reaches zero', () => {
  for (const th of [0.8, -0.5, 1.3]) {
    const res = levinson(makeSequence({kind: 'ma1', theta: th}, 10).r, 10);
    assert.equal(res.status, 'valid');
    res.orders.slice(1).forEach(o => {
      const ref = (-th) ** o.m * (1 - th * th) / (1 - th ** (2 * o.m + 2)); // Γm = −(partial autocorrelation)
      close(o.Gamma, ref, 1e-10, `θ=${th} m=${o.m}`);
      assert.ok(Math.abs(o.Gamma) > 1e-4);
    });
  }
});

test('the recursion equals an independent Gaussian-elimination solve, and det R = P0⋯Pm', () => {
  let s = 12345; const u = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32 - 0.5;
  for (let trial = 0; trial < 20; trial++) {
    const x = Array.from({length: 14}, u);
    const r = makeSequence({kind: 'record', x, estimator: 'biased'}, 12).r;
    const res = levinson(r, 12), cmp = compareDirect(r, res);
    assert.equal(res.status, 'valid');
    for (const c of cmp) { assert.ok(c.coefDiff < 1e-9, `coef m=${c.m}`); assert.ok(c.powerDiff < 1e-9); assert.ok(c.detDiff < 1e-9); }
  }
  // 2×2 and 3×3 determinants written out by hand.
  const r = [2, 0.7, -0.4], res = levinson(r, 2);
  close(res.orders[0].P * res.orders[1].P, 4 - 0.49, 1e-12);
  const det3 = 2 * (4 - 0.49) - 0.7 * (1.4 + 0.28) + (-0.4) * (0.49 + 0.8);
  close(res.orders[0].P * res.orders[1].P * res.orders[2].P, det3, 1e-12);
  close(determinant([[2, 0.7, -0.4], [0.7, 2, 0.7], [-0.4, 0.7, 2]]), det3, 1e-12);
  // Direct solve by hand for order 1.
  close(directSolve(r, 1).c[0], 0.35, 1e-14);
});

test('r = [1, 0.9, 0.1]: |Γ2| > 1, P2 < 0, and the 3×3 Toeplitz matrix has a negative eigenvalue', () => {
  const r = [1, 0.9, 0.1], res = levinson(r, 2);
  assert.equal(res.status, 'invalid'); assert.equal(res.firstBad, 2);
  close(res.orders[1].Gamma, -0.9, 1e-14); close(res.orders[1].P, 0.19, 1e-14);
  close(res.orders[2].Delta, -0.71, 1e-14); close(res.orders[2].Gamma, 0.71 / 0.19, 1e-13);
  close(res.orders[2].P, 0.19 * (1 - (0.71 / 0.19) ** 2), 1e-13);
  // Eigenvalues by hand: [1,0,−1] gives 0.9; [x,y,x] gives λ² − 2.1λ − 0.52 = 0.
  const eig = toeplitzEigenvalues(r, 3), lam = (2.1 - Math.sqrt(2.1 ** 2 + 4 * 0.52)) / 2;
  close(eig[0], lam, 1e-9); close(eig[0], -0.2238, 1e-3);
  // The algebra still agrees with the direct solve of the same (indefinite) equations.
  const d = directSolve(r, 2), cLD = res.orders[2].a.slice(1).map(v => -v);
  d.c.forEach((v, i) => close(v, cLD[i], 1e-12));
  // The Schur-complement "partial correlation" exists but exceeds 1 in magnitude: impossible for a correlation.
  close(partialCorrelation(r, 2), -0.71 / 0.19, 1e-12);
});

test('pure sinusoid: Γ1 = −cos 2πf0, Γ2 = 1, singular, zeros on the unit circle at ±f0', () => {
  for (const f0 of [0.1, 0.23, 0.4]) {
    const A = analyze(makeSequence({kind: 'sinusoid', f0, noise: 0}, 6).r, 6), res = A.result;
    assert.equal(res.status, 'singular'); assert.equal(res.firstBad, 2);
    assert.equal(res.orders.length, 3, 'recursion stops at the singular order');
    close(res.orders[1].Gamma, -Math.cos(2 * Math.PI * f0), 1e-12);
    close(res.orders[1].P, Math.sin(2 * Math.PI * f0) ** 2, 1e-12);
    close(Math.abs(res.orders[2].Gamma), 1, 1e-10);
    assert.deepEqual(res.continuation.mismatches, []);
    for (const z of A.zeros) { close(z.mag, 1, 1e-8); close(Math.abs(Math.atan2(z.im, z.re)), 2 * Math.PI * f0, 1e-7); }
    assert.ok(Math.abs(A.minEig) < 1e-9, 'R is (numerically) singular, not indefinite');
  }
  // f0 = 0 is a constant process: singular already at order 1.
  const dc = levinson(makeSequence({kind: 'sinusoid', f0: 0, noise: 0}, 4).r, 4);
  assert.equal(dc.status, 'singular'); assert.equal(dc.firstBad, 1); close(dc.orders[1].Gamma, -1, 1e-14);
  // Adding white noise restores positive definiteness.
  const noisy = levinson(makeSequence({kind: 'sinusoid', f0: 0.1, noise: 0.1}, 8).r, 8);
  assert.equal(noisy.status, 'valid'); assert.ok(gammas(noisy).every(g => Math.abs(g) < 1));
});

test('after a singular order, a later lag that breaks the only admissible continuation is invalid', () => {
  const w = 2 * Math.PI * 0.1, r = [1, Math.cos(w), Math.cos(2 * w), Math.cos(3 * w) + 0.2];
  const res = levinson(r, 3);
  assert.equal(res.status, 'invalid'); assert.equal(res.continuation.mismatches[0].k, 3);
  assert.ok(toeplitzEigenvalues(r, 4)[0] < -1e-3, 'independent check: R4 is indefinite');
});

test('1/(N−k) estimate of a short record can be invalid; the 1/N estimate cannot', () => {
  const x = [1, 2, 3, 2, 1, -1];
  // Independent hand computation of the lag sums Σ x[n]x[n+k].
  const sums = [20, 15, 8, 1, -1, -1], N = 6;
  const ru = sums.map((v, k) => v / (N - k)), rb = sums.map(v => v / N);
  makeSequence({kind: 'record', x, estimator: 'unbiased'}).r.forEach((v, k) => close(v, ru[k], 1e-14));
  const bad = levinson(ru, 5);
  assert.equal(bad.status, 'invalid'); assert.equal(bad.firstBad, 2); close(bad.orders[2].Gamma, 1.1053, 1e-4);
  assert.ok(toeplitzEigenvalues(ru, 3)[0] < 0);
  const good = levinson(rb, 5);
  assert.equal(good.status, 'valid'); assert.ok(toeplitzEigenvalues(rb, 6)[0] > 0);
});

test('partial correlation from a Schur complement equals −Γm (independent route)', () => {
  const seqs = [makeSequence({kind: 'ar2', rho: 0.9, f: 0.15}, 6).r, makeSequence({kind: 'ma1', theta: 0.6}, 6).r, [3, 1, -0.5, 0.2, 0.4]];
  for (const r of seqs) {
    const res = levinson(r, r.length - 1);
    res.orders.slice(1).forEach(o => close(partialCorrelation(r, o.m), -o.Gamma, 1e-10, `m=${o.m}`));
  }
  assert.deepEqual(signConventions(0.3), {predictionError: 0.3, lastPredictor: -0.3, partialCorrelation: -0.3});
});

test('degenerate and invalid inputs', () => {
  assert.equal(levinson([0, 0, 0], 2).status, 'zero');
  assert.equal(levinson([0, 0.1], 1).status, 'invalid');
  assert.equal(levinson([-1, 0.2], 1).status, 'invalid');
  assert.throws(() => levinson([1], 1), RangeError);
  assert.throws(() => levinson([1, NaN], 1), RangeError);
  assert.throws(() => levinson([1, 0.5], 2), RangeError);
  assert.throws(() => levinson(Array(20).fill(0.1), MAX_ORDER + 1), RangeError);
  assert.throws(() => makeSequence({kind: 'ar1', rho: 1}), RangeError);
  assert.throws(() => makeSequence({kind: 'nope'}), RangeError);
  // White noise: Γ = 0 at every order, P = r0.
  const white = levinson([2, 0, 0, 0], 3);
  assert.ok(gammas(white).every(g => g === 0)); assert.ok(white.orders.every(o => o.P === 2));
  // Γ1 = 0 does not mean the recursion has converged.
  const late = levinson([1, 0, 0.5], 2);
  assert.equal(Math.abs(late.orders[1].Gamma), 0); close(late.orders[2].Gamma, -0.5, 1e-15);
  // A singular R_m makes the direct solve refuse, rather than return garbage.
  assert.equal(directSolve([1, 1, 1, 1], 2), null);
});

test('derivation steps carry the live numbers; practice answers match hand formulas', () => {
  const A = analyze([1, 0.9, 0.1], 2), steps = derivationSteps(A, 2);
  assert.equal(steps.length, 6);
  assert.match(steps[3].formula, /Γ_2 = −Δ_1\/P_1 = −\(−0\.7100\)\/\(0\.1900\) = 3\.7368/);
  assert.match(steps[5].formula, /> 1: P_2 < 0/);
  assert.match(derivationSteps(analyze(makeSequence({kind: 'sinusoid', f0: 0.1}, 4).r, 4), 2)[5].formula, /\|Γ_2\| ≈ 1/);
  assert.equal(derivationSteps(analyze([0, 0], 1), 1).length, 1);
  let nValid = 0;
  for (let seed = 0; seed < 200; seed++) {
    const p = practiceProblem(seed), [r0, r1, r2] = p.r, a = p.answers;
    const G1 = -r1 / r0, P1 = (1 - G1 * G1) * r0, G2 = -(r2 + G1 * r1) / P1, P2 = (1 - G2 * G2) * P1;
    close(a.G1, G1, 1e-12); close(a.P1, P1, 1e-12); close(a.G2, G2, 1e-12); close(a.P2, P2, 1e-12);
    assert.equal(a.valid, P1 > 0 && P2 >= 0 ? 'yes' : 'no');
    if (a.valid === 'yes') nValid++;
  }
  assert.ok(nValid > 20 && nValid < 200, `mix of valid and invalid problems (${nValid})`);
  assert.ok(checkNumeric(0.75, '3/4') && checkNumeric(-0.8, '-0.8') && !checkNumeric(1, '1.1') && !checkNumeric(1, '') && !checkNumeric(1, '1/0'));
  assert.throws(() => practiceProblem(-1), RangeError);
});

test('the numerical cutoff does not imply that the input is exactly singular', () => {
  const r = [1, 1 - 1e-12];
  assert.ok(1 - r[1] > 0, 'smaller 2×2 eigenvalue is positive');
  const A = analyze(r, 1);
  assert.equal(A.result.status, 'singular');
  assert.ok(A.result.orders[1].P > 0);
  assert.match(derivationSteps(A, 1).at(-1).formula, /numerical singularity cutoff/);
});

test('a rank-two PSD autocorrelation is a valid practice answer', () => {
  const p = practiceProblem(0);
  assert.deepEqual(p.r, [1, -0.5, -0.5]); // cos(2πk/3), block eigenvalues 0, 1.5, 1.5.
  assert.equal(p.answers.P2, 0);
  assert.equal(p.answers.valid, 'yes');
});

test('an inside-band coefficient after indefiniteness cannot restore validity', () => {
  const A = analyze([1, 2, 4], 2);
  assert.equal(Math.abs(A.result.orders[2].Gamma), 0);
  assert.equal(A.result.status, 'invalid');
  assert.match(derivationSteps(A, 2).at(-1).detail, /algebraic quantities/);
});

test('theta zero reduces MA(1) to white noise', () => {
  assert.ok(gammas(levinson(makeSequence({kind: 'ma1', theta: 0}, 4).r, 4)).every(g => g === 0));
});
