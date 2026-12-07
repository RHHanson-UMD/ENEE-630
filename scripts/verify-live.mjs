#!/usr/bin/env node
// Live site verification: after a Pages deploy, every page in site/ must return HTTP 200 under the course's
// base path and be byte-identical to the committed copy, which shows the live site serves this commit and not
// an older one. Node built-ins and curl only. Run by the verify-live job in .github/workflows/deploy.yml; locally: npm run verify:live.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const run = promisify(execFile);
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** Every .html page under root, as sorted site-relative paths. */
export const sitePages = root => walk(root).filter(f => f.endsWith('.html')).map(f => relative(root, f).split(sep).join('/')).sort();

/** The public URL of a site-relative page: index.html files are requested as their directory. */
export const pageUrl = (baseUrl, page) => baseUrl.replace(/\/?$/, '/') + page.replace(/(^|\/)index\.html$/, '$1');

/** Fetches a URL with curl (which honours the usual proxy variables): HTTP status and body bytes. */
export async function curlFetch(url) {
  const out = await run('curl', ['-sS', '-L', '--max-time', '30', '--noproxy', '127.0.0.1,localhost', '-w', '\n%{http_code}', url],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  const buf = out.stdout, cut = buf.lastIndexOf(10);
  return { status: Number(buf.subarray(cut + 1).toString()), body: buf.subarray(0, cut) };
}

/** One pass over the pages: a problem for each page that is not 200 or not identical to the committed copy. */
export async function checkOnce({ root, baseUrl, pages, fetch = curlFetch }) {
  const problems = [];
  for (const page of pages) {
    const url = pageUrl(baseUrl, page);
    let res;
    try { res = await fetch(url); } catch (err) { problems.push(`${page}: request failed (${String(err.message).split('\n')[0]})`); continue; }
    if (res.status !== 200) { problems.push(`${page}: HTTP ${res.status} at ${url}`); continue; }
    if (sha256(res.body) !== sha256(readFileSync(join(root, page)))) problems.push(`${page}: live copy differs from this commit at ${url}`);
  }
  return problems;
}

/** Repeats checkOnce until it passes or attempts run out, waiting between attempts for the Pages CDN to catch up. */
export async function verify({ root, baseUrl, pages = sitePages(root), fetch = curlFetch, attempts = 10, waitMs = 30000, log = () => {} }) {
  let problems = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    problems = await checkOnce({ root, baseUrl, pages, fetch });
    if (!problems.length) return { pages: pages.length, attempt, problems };
    log(`attempt ${attempt}/${attempts}: ${problems.length} problem(s); first: ${problems[0]}`);
    if (attempt < attempts) await new Promise(r => setTimeout(r, waitMs));
  }
  return { pages: pages.length, attempt: attempts, problems };
}

async function main() {
  const repo = fileURLToPath(new URL('..', import.meta.url));
  const { SITE } = await import(pathToFileURL(join(repo, 'browser/site.config.mjs')).href);
  const baseUrl = process.env.LIVE_BASE_URL || `https://rhhanson-umd.github.io${SITE.base}`;
  const sha = process.env.DEPLOYED_SHA || '';
  const result = await verify({ root: join(repo, 'site'), baseUrl, attempts: Number(process.env.LIVE_ATTEMPTS || 10),
    waitMs: Number(process.env.LIVE_WAIT_MS || 30000), log: m => console.log(m) });
  if (!result.problems.length) {
    console.log(`::notice title=Live site verified::${result.pages} pages at ${baseUrl} return 200 and match ${sha ? sha.slice(0, 7) : 'this checkout'} byte for byte (attempt ${result.attempt}).`);
    return;
  }
  // A later push may have deployed newer files; then this commit is no longer meant to be live.
  if (sha) {
    const { stdout } = await run('git', ['ls-remote', 'origin', 'refs/heads/main'], { cwd: repo });
    const head = stdout.split(/\s/)[0];
    if (head && head !== sha) {
      console.log(`::notice title=Live site superseded::main moved from ${sha.slice(0, 7)} to ${head.slice(0, 7)}; that deploy's own run verifies it. ${result.problems.length} difference(s) seen.`);
      return;
    }
  }
  const list = result.problems.slice(0, 40).join('%0A');
  console.log(`::error title=Live site verification failed::${result.problems.length} problem(s) at ${baseUrl}%0A${list}`);
  process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
