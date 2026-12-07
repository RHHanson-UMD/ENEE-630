import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {htmlFiles,placeOnPage,onPageProblems} from '../scripts/build-navigation.mjs';

const root=fileURLToPath(new URL('../site/',import.meta.url));
const pages=htmlFiles().map(f=>[relative(root,f).split('\\').join('/'),readFileSync(f,'utf8')]);

test('every on-this-page row sits in the header-aligned container after the study tools, with at least 2 links',()=>{
 let rows=0;
 for(const [page,html] of pages){
  assert.deepEqual(onPageProblems(html,page),[]);
  const navs=[...html.matchAll(/<nav class="on-this-page"[^>]*>([\s\S]*?)<\/nav>/g)];
  assert.ok(navs.length<=1,page);
  for(const [whole,body] of navs){
   rows++;
   const at=html.indexOf(whole),before=html.slice(0,at);
   assert.ok(before.endsWith('</nav>\n<!-- /site-nav -->\n<!-- on-this-page --><div class="container">'),page);
   const hrefs=[...body.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
   assert.ok(hrefs.length>=2,page);
   for(const h of hrefs){assert.ok(h.startsWith('#'),page+' '+h);assert.ok(html.includes(`id="${h.slice(1)}"`),page+' '+h);}
  }
 }
 assert.ok(rows>=20);
});

test('the index has no on-this-page row',()=>{
 const index=pages.find(([p])=>p==='index.html')[1];
 assert.doesNotMatch(index,/class="on-this-page"/);
});

test('rows with fewer than 2 links are dropped and rows move out of page wrappers',()=>{
 const head='<!-- site-nav -->\n<header></header>\n<nav class="study-tools container" aria-label="Study tools"></nav>\n<!-- /site-nav -->\n';
 const one=head+'<main class="lab-shell container" id="main">\n<nav class="on-this-page" aria-label="On this page"><a href="#a">A</a></nav>\n<h1 id="a">A</h1></main>';
 assert.doesNotMatch(placeOnPage(one),/on-this-page/);
 const two=head+'<main class="lab-shell container" id="main">\n<nav class="on-this-page" aria-label="On this page"><a href="#a">A</a><a href="#b">B</a></nav>\n<h2 id="a">A</h2><h2 id="b">B</h2></main>';
 const out=placeOnPage(two);
 assert.ok(out.includes('<!-- /site-nav -->\n<!-- on-this-page --><div class="container"><nav class="on-this-page" aria-label="On this page"><a href="#a">A</a><a href="#b">B</a></nav></div><!-- /on-this-page -->\n<main'));
 assert.equal(placeOnPage(out),out);
 assert.deepEqual(onPageProblems(out),[]);
});

test('the row uses muted links with an accent hover and is hidden in print',()=>{
 const css=readFileSync(new URL('../site/assets/styles.css',import.meta.url),'utf8');
 assert.match(css,/\.on-this-page\{[^}]*color:var\(--muted\)[^}]*border-bottom:1px solid var\(--line\)/);
 assert.match(css,/\.on-this-page a:hover,\.on-this-page a:focus-visible\{color:var\(--mint\)\}/);
 assert.match(css,/@media print\{\.study-tools,\.on-this-page\{display:none!important\}\}/);
});
