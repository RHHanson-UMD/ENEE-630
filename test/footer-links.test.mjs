// Every page footer links to the portal's rights-review and takedown process exactly once, with the same wording,
// and the References link points to the portal's resources page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../site/', import.meta.url));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const RIGHTS = '<a href="https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/main/docs/RIGHTS.md" rel="noopener noreferrer">Rights &amp; takedown</a>';
const pages = walk(site).filter(f => f.endsWith('.html'));

test('every page with a footer has the rights link exactly once, inside its footer links', () => {
  let footers = 0;
  for (const page of pages) {
    const html = readFileSync(page, 'utf8'), footer = html.match(/<footer>[\s\S]*?<\/footer>/g) ?? [];
    if (!footer.length) continue;
    footers++;
    assert.equal(footer.length, 1, page);
    assert.equal(html.split('RIGHTS.md').length - 1, 1, `${page}: one rights link on the page`);
    const links = footer[0].match(/<div class="footer-links">([\s\S]*?)<\/div>/);
    assert.ok(links && links[1].includes(RIGHTS), `${page}: rights link inside footer-links, same wording`);
  }
  assert.ok(footers >= 2, 'footers found');
});

test('footer References links go to the local course resources page', () => {
  for (const page of pages) {
    const html = readFileSync(page, 'utf8'), footer = (html.match(/<footer>[\s\S]*?<\/footer>/) ?? [''])[0];
    assert.ok(!html.includes('https://rhhanson-umd.github.io/#resources'), page);
    for (const [, href] of footer.matchAll(/<a href="([^"]+)"[^>]*>References<\/a>/g)) assert.equal(href, page.slice(site.length).includes('/') ? '../resources.html' : './resources.html', page);
  }
});
