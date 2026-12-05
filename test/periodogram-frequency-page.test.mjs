import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../site/visualizations/periodogram.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../site/visualizations/periodogram-frequency.js', import.meta.url), 'utf8');
const oldJs = readFileSync(new URL('../site/visualizations/periodogram.js', import.meta.url), 'utf8');

test('the original zero-frequency lesson is intact', () => {
  for (const id of ['blocks', 'length', 'sigma', 'seed', 'resample', 'reset', 'distribution', 'block-rows', 'next-step', 'single-result', 'average-result']) {
    assert.match(html, new RegExp(`id="${id}"`), `original #${id}`);
  }
  assert.match(html, /<script type="module" src="\.\/periodogram\.js"><\/script>/);
  assert.match(oldJs, /simulate\(p\.k,p\.l,p\.sigma,p\.seed,320\)/);
});

test('every element the new controller looks up exists exactly once', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map(m => m[1]));
  for (const k of js.matchAll(/'(pf-[a-z]+)': /g)) ids.add(k[1]);
  assert.ok(ids.size > 50);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, `#${id}`);
  for (const p of html.matchAll(/data-pf-preset="([a-z0-9]+)"/g)) assert.match(js, new RegExp(`\\b${p[1]}: \\{`), `preset ${p[1]}`);
});

test('controls are labelled and plots described; redraws keep accessible names', () => {
  const section = html.slice(html.indexOf('id="all-frequencies"'));
  for (const m of section.matchAll(/<(?:input|select) id="([a-z0-9-]+)"/g)) assert.match(section, new RegExp(`for="${m[1]}"`), `label for ${m[1]}`);
  for (const svg of ['pf-mean-plot', 'pf-var-plot']) assert.match(html, new RegExp(`id="${svg}"[^>]*role="img"[^>]*aria-labelledby="[^" ]+ [^"]+"`));
  assert.match(js, /function clear\(svg\)/);
  assert.doesNotMatch(js, /svg\.replaceChildren\(\)/);
});

test('the page separates exact from asymptotic results and states the assumptions', () => {
  assert.match(html, /Exact, any N/);
  assert.match(html, /Asymptotic, N → ∞/);
  assert.match(html, /continuous PSD/);
  assert.match(html, /stationarity/);
  assert.match(html, /<strong>Gaussian<\/strong>/);
  assert.match(html, /Energy: Σh² = N/);
  assert.match(html, /Coherent gain: Σh = N/);
  for (const effect of ['Leakage', 'Main-lobe broadening', 'Bias near peaks', 'Variance', 'Resolution']) assert.match(html, new RegExp(`<h3>${effect}</h3>`));
  assert.match(html, /2P²\(f\) at f = 0, ½/);
  assert.doesNotMatch(html, /course staff|flagged|not corrected/i);
});

test('scope and publication boundaries', () => {
  assert.doesNotMatch(html + js, /drive\.google|docs\.google|elms\.umd|instructure/i);
  assert.doesNotMatch(html + js, /\b(gh[opsu]_|github_pat_)[A-Za-z0-9]/);
  // no overlapped-segment (Welch) averaging: that is tied to a homework problem
  assert.doesNotMatch(html + js, /welch|overlapp?ed segment|50% overlap/i);
  assert.match(html, /no homework content/i);
});
