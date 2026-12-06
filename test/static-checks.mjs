// Static site checks (issue #9): pure functions over a site directory, using Node built-ins only. Each returns a
// list of human-readable problems; an empty list means the check passes. test/static-site.test.mjs runs them on
// site/ and on deliberately broken fixtures (test/fixtures/static-fixtures.mjs) to prove each one can fail.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path, { join, dirname, resolve, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

export const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const pages = root => walk(root).filter(f => f.endsWith('.html'));
const rel = (root, f) => relative(root, f).split(sep).join('/');
/** True when target is not inside root. A name that merely starts with ".." ("..notes.html") is inside; a target
 *  on another Windows drive gives an absolute relative path and is outside. `p` is node:path, or path.win32 in tests. */
export const outside = (root, target, p = path) => { const r = p.relative(root, target); return r === '..' || r.startsWith(`..${p.sep}`) || p.isAbsolute(r); };
/** Markup with <script> and <style> bodies and comments removed, so their text is not read as attributes. */
const markup = html => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1>/gi, '<$1$2></$1>');
export const idsOf = html => [...markup(html).matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);

/** Every relative href/src resolves inside the site to an existing file, and every #anchor names an id on its target page. */
export function checkLinks(root) {
  const problems = [], idCache = new Map();
  const idsAt = f => { if (!idCache.has(f)) idCache.set(f, new Set(idsOf(readFileSync(f, 'utf8')))); return idCache.get(f); };
  for (const page of pages(root)) {
    for (const [, attr, raw] of markup(readFileSync(page, 'utf8')).matchAll(/\s(href|src)="([^"]*)"/g)) {
      const url = raw.replace(/&amp;/g, '&');
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) continue; // external: https:, mailto:, data:, protocol-relative
      const [beforeHash, anchor] = url.split('#'), path = decodeURIComponent(beforeHash.split('?')[0]);
      let target = path ? resolve(dirname(page), path) : page;
      if (outside(root, target)) { problems.push(`${rel(root, page)}: ${attr}="${raw}" leaves the site`); continue; }
      if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
      if (!existsSync(target)) { problems.push(`${rel(root, page)}: ${attr}="${raw}" points to a missing file`); continue; }
      if (anchor && target.endsWith('.html') && !idsAt(target).has(decodeURIComponent(anchor))) problems.push(`${rel(root, page)}: ${attr}="${raw}" names no id "${anchor}" on ${rel(root, target)}`);
    }
  }
  return problems;
}

/** Ids are unique within each page. */
export function checkUniqueIds(root) {
  const problems = [];
  for (const page of pages(root)) {
    const seen = new Map();
    for (const id of idsOf(readFileSync(page, 'utf8'))) seen.set(id, (seen.get(id) ?? 0) + 1);
    for (const [id, n] of seen) if (n > 1) problems.push(`${rel(root, page)}: id "${id}" appears ${n} times`);
  }
  return problems;
}

/** Literal ids a page script looks up with getElementById('x') or a $('x') helper exist on every page that loads it,
 *  unless the script creates that id itself (.id = 'x'). */
export function checkScriptIds(root) {
  const problems = [];
  for (const page of pages(root)) {
    const html = readFileSync(page, 'utf8'), ids = new Set(idsOf(html));
    for (const [, src] of html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)) {
      if (/^(?:[a-z]+:|\/\/)/i.test(src)) continue;
      const file = resolve(dirname(page), src.split('?')[0]); if (!existsSync(file)) continue; // reported by checkLinks
      const js = readFileSync(file, 'utf8'), made = new Set([...js.matchAll(/\.id\s*=\s*['"]([^'"]+)['"]/g)].map(m => m[1]));
      const helper = /const \$\s*=\s*\(?\s*id\s*\)?\s*=>\s*document\.getElementById\(\s*id\s*\)/.test(js);
      const refs = [...js.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]);
      if (helper) refs.push(...[...js.matchAll(/(?<![\w$.])\$\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]));
      for (const id of new Set(refs)) if (!ids.has(id) && !made.has(id)) problems.push(`${rel(root, page)}: ${rel(root, file)} looks up id "${id}", which the page does not have`);
    }
  }
  return problems;
}

/** Every <label for> names a labelable control, and every form control has a label: a <label for>, an enclosing
 *  <label>, or aria-label / aria-labelledby. */
export function checkLabels(root) {
  const problems = [];
  for (const page of pages(root)) {
    const html = markup(readFileSync(page, 'utf8'));
    const controls = [...html.matchAll(/<(input|select|textarea|button|meter|output|progress)\b([^>]*)>/g)].map(m => ({ tag: m[1], attrs: m[2], at: m.index, id: (m[2].match(/\sid="([^"]+)"/) || [])[1] }));
    const byId = new Map(controls.filter(c => c.id).map(c => [c.id, c]));
    const fors = new Set();
    for (const [, id] of html.matchAll(/<label\b[^>]*\sfor="([^"]+)"/g)) { fors.add(id); if (!byId.has(id)) problems.push(`${rel(root, page)}: <label for="${id}"> names no form control`); }
    const spans = [...html.matchAll(/<label\b[\s\S]*?<\/label>/g)].map(m => [m.index, m.index + m[0].length]);
    for (const c of controls) {
      if (!['input', 'select', 'textarea'].includes(c.tag) || /\stype="(?:hidden|submit|button|reset|image)"/.test(c.attrs)) continue;
      const labelled = (c.id && fors.has(c.id)) || spans.some(([a, b]) => c.at > a && c.at < b) || /\saria-label(?:ledby)?="[^"]+"/.test(c.attrs);
      if (!labelled) problems.push(`${rel(root, page)}: <${c.tag}${c.id ? ` id="${c.id}"` : ''}> has no label`);
    }
  }
  return problems;
}

/** Every JavaScript file under the directory parses. The source goes through stdin with an explicit input type,
 *  because `node --check file.js` on Node 22 accepts a file with ES-module syntax errors. */
export const isModule = js => /^\s*(?:import\s*[\w{*'"]|export\s)/m.test(js);
export function checkSyntax(root) {
  const problems = [];
  for (const f of walk(root).filter(f => f.endsWith('.js') || f.endsWith('.mjs'))) {
    const js = readFileSync(f, 'utf8'), type = f.endsWith('.mjs') || isModule(js) ? 'module' : 'commonjs';
    try { execFileSync(process.execPath, [`--input-type=${type}`, '--check'], { input: js, stdio: 'pipe' }); }
    catch (e) { problems.push(`${rel(root, f)}: ${String(e.stderr || e.message).split('\n').find(l => /Error/.test(l)) ?? 'does not parse'}`); }
  }
  return problems;
}
