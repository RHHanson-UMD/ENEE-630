import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as E from '../site/visualizations/ar-estimation-engine.js';

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/ar-spectral-estimation.html');
const js = read('visualizations/ar-spectral-estimation.js');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const c of E.CRITERIA) ids.add(`pick-${c}`);
  assert.ok(ids.size > 25, `found ${ids.size} ids`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
  for (const [, key] of html.matchAll(/data-(?:preset|load)="([^"]+)"/g)) assert.ok(js.includes(`  ${key}: {`), key);
  for (const name of Object.keys(E.PROCESSES)) assert.match(html, new RegExp(`<option value="${name}"`), name);
  for (const N of E.LENGTHS) assert.match(html, new RegExp(`<option value="${N}"`), String(N));
});

test('sources, scope and publication boundaries', () => {
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_|[A-Z]:\\\\/i);
  assert.match(html, /ORIGINAL SYNTHETIC EXAMPLE/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /The exact maximum-likelihood fit is outside this page/);
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1);
  for (const s of ['this page uses', 'A(z) = 1 +', 'cycles/sample', 'r[k] = E']) assert.ok(notes[0].includes(s), s);
  assert.match(notes[0], /x\[n\] = −a<sub>1<\/sub>x\[n−1\] − … − a<sub>p<\/sub>x\[n−p\] \+ w\[n\]/);
  assert.match(html, /FPE\(p\) = \(N \+ p\)\/\(N − p\)/);
  assert.match(html, /not an official UMD course website/);
  // Homework-adjacent results stay off the page (see #45). The generated Builds on / Next bar is
  // navigation, not lesson content, so its link to the next lesson is left out of this check.
  assert.doesNotMatch(html.replace(/<!-- lesson-sequence -->.*?<!-- \/lesson-sequence -->/s, ''), /zero-pad(?:ded|ding) (?:data|record)|maximum[- ]entropy|MUSIC|min-norm|Welch|correlogram/i);
  assert.match(read('index.html'), /href="\.\/visualizations\/ar-spectral-estimation\.html"/);
  assert.match(read('learning-guide.html'), /href="\.\/visualizations\/ar-spectral-estimation\.html"/);
});

test('numbers printed in the worked examples match the engine', () => {
  assert.match(html, /<summary>Example 1: Yule–Walker by hand at order 2<\/summary>/);
  assert.match(html, /<summary>Example 2: a peaky AR\(4\) where Yule–Walker struggles<\/summary>/);
  assert.match(html, /differ a lot: see Example 2\./);
  // Example 1.
  const fit = E.yuleWalkerFromAcf([10, 2, -7], 2);
  // The engine's coefficients carry the plus sign; the page prints their negatives (A(z) = 1 + Σ a_k z^{−k}).
  assert.equal((-fit.a[0]).toFixed(4), '-0.3542'); assert.equal((-fit.a[1]).toFixed(4), '0.7708'); assert.equal(fit.sigma2.toFixed(4), '3.8958');
  assert.equal(fit.reflection[0], -0.2); assert.equal(fit.reflection[1].toFixed(4), '0.7708');
  assert.match(html, /a₁ = −r₁\(r₀ − r₂\)\/\(r₀² − r₁²\) = −2·17\/96 ≈ −0\.3542,  a₂ = \(r₁² − r₀r₂\)\/\(r₀² − r₁²\) = 74\/96 ≈ 0\.7708,  σ̂² = r₀ \+ a₁r₁ \+ a₂r₂ ≈ 3\.8958/);
  assert.equal(fit.reflection[1].toFixed(4), (-fit.a[1]).toFixed(4));
  // Example 2.
  const A = E.analyze({name: 'ar4', N: 1024, p: 4, seed: 7});
  assert.equal(A.fits.yw.errorDb.toFixed(2), '11.32'); assert.equal(A.fits.ls.errorDb.toFixed(2), '0.28'); assert.equal(A.kappa.toFixed(0), '1363');
  assert.match(html, /≈ 11\.32 dB \(Yule–Walker\) vs ≈ 0\.28 dB \(least squares\);  κ\(R̂₄\) ≈ 1363/);
  assert.ok(A.fits.yw.stable && A.fits.ls.stable);
  let lo = Infinity, hi = 0;
  for (let j = 0; j <= 20000; j++) { const v = E.truePsd('ar4', j / 40000); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const range = 10 * Math.log10(hi / lo);
  assert.ok(range > 62 && range < 68, `AR(4) dynamic range ${range} dB`); assert.match(html, /spans about 65 dB/);
  assert.ok(E.poleModuli([...E.PROCESSES.ar4.a]).every(m => m.toFixed(2) === '0.98')); assert.match(html, /radius 0\.98/);
  // Short-record misconception: high order on a short AR(2) record is worse than the right order.
  const S = E.analyze({name: 'ar2', N: 64, p: 12, seed: 7}), R = E.analyze({name: 'ar2', N: 64, p: 2, seed: 7});
  assert.ok(S.fits.yw.errorDb > R.fits.yw.errorDb && S.fits.ls.errorDb > R.fits.ls.errorDb);
  // MA(1): the chosen order grows with N.
  const m64 = E.orderCriteria(E.simulate('ma1', 64, 7), 12).best.mdl, m1024 = E.orderCriteria(E.simulate('ma1', 1024, 7), 12).best.mdl;
  assert.ok(m1024 > m64, `${m64} → ${m1024}`);
});
