// Math Concepts refresher links (issue #29). Lessons link only to published
// concept pages on the main site; a planned page or a mistyped slug must not slip in.
// PUBLISHED lists the slugs verified live (HTTP 200) on 2026-12-05; the first two were added on 2026-12-06. Add a slug here only after
// opening its page at https://rhhanson-umd.github.io/math/<slug>/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const PUBLISHED = new Set(['periodogram-welch', 'stft-spectrogram', 'autocorrelation', 'power-spectral-density', 'least-squares', 'fourier-transform', 'z-transform', 'roots-of-unity', 'covariance', 'positive-semidefinite-matrices', 'determinants-inverses', 'quadratic-forms', 'convexity', 'eigenvalues-eigenvectors', 'orthogonal-projection', 'orthogonal-matching-pursuit', 'restricted-isometry-compressed-sensing', 'subgradients-proximal', 'iterative-shrinkage-ista']);
const site = fileURLToPath(new URL('../site/', import.meta.url));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);

test('every Math Concepts link targets a published concept page in canonical form', () => {
  const found = [];
  for (const file of walk(site).filter(f => f.endsWith('.html'))) {
    const html = readFileSync(file, 'utf8');
    for (const [, href] of html.matchAll(/href="([^"]*rhhanson-umd\.github\.io\/math[^"]*)"/g)) {
      const m = href.match(/^https:\/\/rhhanson-umd\.github\.io\/math\/([a-z0-9-]+)\/$/);
      assert.ok(m, `non-canonical Math Concepts link ${href} in ${file}`);
      assert.ok(PUBLISHED.has(m[1]), `${m[1]} is not in the verified published list (${file})`);
      found.push(m[1]);
    }
  }
  assert.ok(found.length >= 13, 'refresher links present');
  for (const slug of PUBLISHED) assert.ok(found.includes(slug), `${slug} is listed but no longer linked; remove it from PUBLISHED`);
});
