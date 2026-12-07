// Live site verification (scripts/verify-live.mjs), tested offline against a local server that stands in for
// GitHub Pages: a faithful copy passes, and a stale page, a missing page or a site served at the wrong base path fail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { sitePages, pageUrl, verify } from '../scripts/verify-live.mjs';

const site = mkdtempSync(join(tmpdir(), 'live-site-'));
mkdirSync(join(site, 'visualizations'));
writeFileSync(join(site, 'index.html'), '<!doctype html><title>Home</title><a href="visualizations/a.html">A</a>');
writeFileSync(join(site, 'visualizations/a.html'), '<!doctype html><title>A</title>');
writeFileSync(join(site, 'visualizations/b.html'), '<!doctype html><title>B</title>');

/** Serves `root` under `base`, with optional per-page overrides: a string body, or a status number. */
async function pages(root, base, overrides = {}) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith(base)) { res.writeHead(404).end('not here'); return; }
    let rel = path.slice(base.length);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    rel = normalize(rel).replace(/^\/+/, '');
    if (rel in overrides) { const o = overrides[rel]; typeof o === 'number' ? res.writeHead(o).end() : res.writeHead(200).end(o); return; }
    const file = join(root, rel);
    if (!existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200).end(readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => server.close(r)) };
}
const once = { attempts: 1, waitMs: 0 };

test('pages are discovered in a stable order and index pages are requested as directories', () => {
  assert.deepEqual(sitePages(site), ['index.html', 'visualizations/a.html', 'visualizations/b.html']);
  assert.equal(pageUrl('https://h/ENEE-1/', 'index.html'), 'https://h/ENEE-1/');
  assert.equal(pageUrl('https://h/ENEE-1', 'reviews/index.html'), 'https://h/ENEE-1/reviews/');
  assert.equal(pageUrl('https://h/ENEE-1/', 'visualizations/a.html'), 'https://h/ENEE-1/visualizations/a.html');
});

test('a faithful deployment under the base path passes', async () => {
  const s = await pages(site, '/ENEE-1/');
  try { const r = await verify({ root: site, baseUrl: `${s.url}/ENEE-1/`, ...once }); assert.deepEqual(r.problems, []); assert.equal(r.pages, 3); }
  finally { await s.close(); }
});

test('a stale page and a missing page each fail', async () => {
  const s = await pages(site, '/ENEE-1/', { 'visualizations/a.html': '<!doctype html><title>A, older</title>', 'visualizations/b.html': 404 });
  try {
    const r = await verify({ root: site, baseUrl: `${s.url}/ENEE-1/`, ...once });
    assert.deepEqual(r.problems.map(p => p.split(' at ')[0]), ['visualizations/a.html: live copy differs from this commit', 'visualizations/b.html: HTTP 404']);
  } finally { await s.close(); }
});

test('the site served at the wrong base path fails on every page', async () => {
  const s = await pages(site, '/');
  try {
    const r = await verify({ root: site, baseUrl: `${s.url}/ENEE-1/`, ...once });
    assert.equal(r.problems.length, 3);
  } finally { await s.close(); }
});

test('a deployment that catches up between attempts passes on a later attempt', async () => {
  let calls = 0;
  const fetch = async url => ({ status: ++calls <= 3 && url.endsWith('a.html') ? 404 : 200, body: readFileSync(join(site, url.replace(/^.*ENEE-1\//, '') || 'index.html')) });
  const r = await verify({ root: site, baseUrl: 'https://h/ENEE-1/', fetch, attempts: 3, waitMs: 0 });
  assert.deepEqual(r.problems, []);
  assert.equal(r.attempt, 2);
});
