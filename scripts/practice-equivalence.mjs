// Practice equivalence check: the lesson pages render, solve and grade their practice problems exactly as they did at a
// base commit. Each lesson page is driven through a minimal fake DOM, once from the base tree and once from the working
// tree, for seeds 1–200 and 14 answer sets per seed. The current engine's solutionText and grade must also agree with
// what its page shows, and so must problemText where the page shows the prompt in a single element.
// Lessons are found automatically: every page script that imports practiceProblem from an engine. Unvalued <option>s
// take their text, MutationObserver is stubbed, and the clock is fixed so clock-seeded pages are reproducible.
//   usage: node scripts/practice-equivalence.mjs [base-ref] [controller-slug ...]        (default base: de7a153)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const SEEDS = 200;

if (process.argv[2] === '--record') await record(...process.argv.slice(3));
else await main(process.argv[2] ?? 'de7a153', process.argv.slice(3));

async function main(base, only) {
  const vis = join(repo, 'site/visualizations');
  const lessons = readdirSync(vis).filter(f => f.endsWith('.js') && !f.endsWith('-engine.js')).map(f => f.slice(0, -3)).flatMap(slug => {
    const code = readFileSync(join(vis, `${slug}.js`), 'utf8').replace(/\s+/g, ' ');
    const m = code.match(/import \{[^}]*\bpracticeProblem\b[^}]*\} from '\.\/([a-z-]+-engine)\.js'/); if (!m) return [];
    const page = readdirSync(vis).find(h => h.endsWith('.html') && readFileSync(join(vis, h), 'utf8').includes(`src="./${slug}.js"`));
    return page ? [{ slug, engine: m[1], page: page.slice(0, -5) }] : [];
  }).filter(L => !only.length || only.includes(L.slug));
  const dir = mkdtempSync(join(tmpdir(), 'practice-eq-'));
  try {
    execFileSync('git', ['-C', repo, 'archive', '-o', join(dir, 'base.tar'), base, 'site']);
    execFileSync('tar', ['-xf', 'base.tar'], { cwd: dir });
    let failed = 0;
    for (const L of lessons) {
      const key = join(repo, `site/visualizations/${L.engine}.js`);
      const run = root => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--record', join(root, 'site/visualizations'), L.slug, key, L.page], { maxBuffer: 1 << 28 }).toString());
      const a = run(dir), b = run(repo), J = JSON.stringify;
      let bad = 0;
      for (let i = 0; i < a.length; i++) {
        const x = a[i], y = b[i];
        if (x.text !== y.text || J(x.sol) !== J(y.sol)) bad++;
        if ((y.single && y.engText !== y.text) || J(y.engSol) !== J(y.sol)) bad++;
        x.grades.forEach((g, k) => { const h = y.grades[k]; if (J(g.dom) !== J(h.dom) || g.fb !== h.fb || J(h.eng) !== J(h.dom)) bad++; });
      }
      console.log(`${bad ? 'MISMATCH' : 'same    '} ${L.slug} (${a.length} seeds, ${a[0].grades.length} answer sets each, ${bad} differences)`);
      failed += bad ? 1 : 0;
    }
    console.log(failed ? `${failed} lesson(s) differ from ${base}` : `all ${lessons.length} lessons match ${base}`);
    process.exitCode = failed ? 1 : 0;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function record(visDir, slug, keyEngine, page) {
  const html = readFileSync(join(visDir, `${page}.html`), 'utf8');
  const anyFake = () => new Proxy(function () { return anyFake(); }, { get(t, p) { if (p === Symbol.toPrimitive) return h => (h === 'string' ? '' : 0); if (p === Symbol.iterator) return function* () {}; if (p === 'then') return undefined; if (p === 'length') return 0; return anyFake(); }, set: () => true });
  class FakeEl {
    constructor(tag = 'div', id = '') { Object.assign(this, { tagName: tag.toUpperCase(), nodeName: tag, id, textContent: '', value: '', attrs: {}, children: [], listeners: {}, style: {}, dataset: {}, hidden: false, disabled: false, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }); this.childNodes = this.children; }
    setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return k in this.attrs; }
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); } removeEventListener() {}
    replaceChildren(...c) { this.children.length = 0; this.children.push(...c); } append(...c) { this.children.push(...c); } appendChild(c) { this.children.push(c); return c; } prepend(...c) { this.children.unshift(...c); } remove() {}
    querySelectorAll() { return []; } querySelector() { return wrap(new FakeEl()); }
    fire(t) { for (const f of this.listeners[t] || []) f({ preventDefault() {}, target: this, currentTarget: this }); }
  }
  const wrap = el => new Proxy(el, { get(t, p) { if (p in t) return t[p]; if (typeof p === 'symbol') return undefined; return anyFake(); } });
  const byId = new Map();
  for (const m of html.matchAll(/<(input|select|textarea|output|button)\b([^>]*)>/g)) {
    const attrs = Object.fromEntries([...m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] ?? '']));
    if (!attrs.id) continue;
    const e = new FakeEl(m[1], attrs.id);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('data-')) e.dataset[k.slice(5)] = v; else if (!['id', 'class', 'style'].includes(k)) e[k] = v; e.attrs[k] = v; }
    if (m[1] === 'select') { const body = html.slice(m.index, html.indexOf('</select>', m.index)); const opts = [...body.matchAll(/<option\b([^>]*)>([^<]*)/g)].map(o => ({ v: (o[1].match(/value="([^"]*)"/) || [])[1] ?? o[2], sel: /\bselected\b/.test(o[1]) })); e.value = (opts.find(o => o.sel) || opts[0] || { v: '' }).v; }
    byId.set(attrs.id, wrap(e));
  }
  const doc = {
    getElementById(id) { if (!byId.has(id)) byId.set(id, wrap(new FakeEl('div', id))); return byId.get(id); },
    querySelectorAll: () => [], querySelector: () => wrap(new FakeEl()), createElement: t => wrap(new FakeEl(t)), createElementNS: (_, t) => wrap(new FakeEl(t)),
    createTextNode: t => ({ textContent: t, nodeName: '#text' }), createDocumentFragment: () => wrap(new FakeEl()), documentElement: wrap(new FakeEl('html')), body: wrap(new FakeEl('body')), addEventListener() {},
  };
  Object.assign(globalThis, { document: doc, window: globalThis, getComputedStyle: () => ({ getPropertyValue: () => '' }), matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), requestAnimationFrame: () => 0, MutationObserver: class { observe() {} disconnect() {} } });
  // Pages that seed practice from the clock use (Date.now() + n·7919): with the clock fixed at 0, problem n is seed n·7919.
  Date.now = () => 0;
  const clockSeeded = /practiceProblem\(\(Date\.now\(\) \+ practiceN \* 7919\) >>> 0\)/.test(readFileSync(join(visDir, `${slug}.js`), 'utf8'));
  await import(pathToFileURL(join(visDir, `${slug}.js`)));
  const E = await import(pathToFileURL(keyEngine)), $ = id => doc.getElementById(id);
  const p = html.match(/<form id="([a-z]+(?:-[a-z]+)*)-form"[^>]*>/g)?.map(f => f.match(/id="(.+)-form"/)[1]).find(x => html.includes(`id="${x}-new"`));
  const ids = E.PRACTICE_FIELDS.map(f => f.id), fixed = ['form', 'new', 'check', 'show', 'solution', 'feedback', 'id', 'title', 'hint', 'hints'].map(s => `${p}-${s}`);
  const prompts = [...html.matchAll(new RegExp(`id="(${p}-[a-z0-9-]+)"`, 'g'))].map(m => m[1]).filter(id => !fixed.includes(id) && !ids.includes(id));
  const single = prompts.length === 1;
  const flatten = n => (n.children && n.children.length ? n.children.map(flatten).join('') : String(n.textContent ?? ''));
  const num = (k, f) => (/^-?[\d.]/.test(k) ? String(f(Number(k))) : k), rec = [];
  for (let s = 1; s <= SEEDS; s++) {
    if (s > 1) $(`${p}-new`).fire('click');
    const P = E.practiceProblem(clockSeeded ? s * 7919 : s), key = E.answerKey(P), r = { s, single, text: prompts.map(id => flatten($(id))).join(' | ') };
    $(`${p}-show`).fire('click'); r.sol = $(`${p}-solution`).children.map(flatten);
    const sets = [key, ids.map(() => ''), key.map(k => num(k, v => v * 1.004)), key.map(k => num(k, v => v * 1.02)), key.map(k => num(k, v => v + 0.006)), key.map(k => num(k, v => v + 0.004)), key.map(k => num(k, v => v * 0.993)),
      key.map(k => (k === 'yes' ? 'no' : k === 'no' ? 'yes' : ` ${k} `)), key.map(() => '1/2'), key.map(() => '−0.5'), key.map(() => '2 × 10^-2'), key.map(() => 'abc'), key.map(() => '0'), key.map(() => '1')];
    r.grades = sets.map(vals => { ids.forEach((id, i) => { $(id).value = vals[i]; }); $(`${p}-form`).fire('submit'); const dom = ids.map(id => $(id).getAttribute('aria-invalid') === 'false'); return { dom, eng: E.grade(P.answers, vals), fb: $(`${p}-feedback`).textContent }; });
    r.engText = E.problemText(P); r.engSol = E.solutionText(P); rec.push(r);
  }
  process.stdout.write(JSON.stringify(rec));
}
