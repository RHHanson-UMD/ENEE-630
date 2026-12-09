import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {relative,resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
import {htmlFiles,applyHeader} from '../scripts/build-navigation.mjs';import {COURSE} from '../scripts/lib/course-map.mjs';const {SUBTOPICS}=COURSE;import {checkLinks,checkUniqueIds} from './static-checks.mjs';import {externalSources,resourceGroups} from '../scripts/build-resources.mjs';
const root=fileURLToPath(new URL('../site/',import.meta.url)),read=f=>readFileSync(root+f,'utf8');
test('every page has the same generated primary navigation and study tools, with local paths',()=>{
 let expected;
 for(const file of htmlFiles()){
  const page=relative(root,file),html=readFileSync(file,'utf8');const blocks=[...html.matchAll(/<!-- site-nav -->([\s\S]*?)<!-- \/site-nav -->/g)];assert.equal(blocks.length,1,page);assert.equal(applyHeader(html,page),html,page);
  const primary=blocks[0][1].match(/<nav class="site-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];assert.deepEqual([...primary.matchAll(/<a[^>]*>([^<]+)<\/a>/g)].map(m=>m[1]),['Topics','Study guide','Resources','Search','All courses']);assert.doesNotMatch(primary,/href="#/);
  const tools=blocks[0][1].match(/<nav class="study-tools[^\"]*"[^>]*>([\s\S]*?)<\/nav>/)[1];assert.deepEqual([...tools.matchAll(/<a[^>]*>([^<]+)<\/a>/g)].map(m=>m[1]),['Mixed review','Reference sheet','Mastery checks']);
  const normalized=blocks[0][1].replace(/ aria-current="page"/g,'').replace(/href="([^"]+)"/g,(_,href)=>{if(/^https?:/.test(href))return `href="${href}"`;const u=new URL(href,'https://local/'+page);return `href="${u.pathname}${u.hash}"`;});if(!expected)expected=normalized;assert.equal(normalized,expected,page);
  assert.doesNotMatch(html,/Learning path|href="#path"|id="path"/i);assert.doesNotMatch(html,/https:\/\/rhhanson-umd.github.io\/(?:resources.html|#resources)/);
 }
 assert.deepEqual(checkLinks(root),[]);assert.deepEqual(checkUniqueIds(root),[]);
});
test('study guide follows index topic order and keeps source overview and reasoning',()=>{
 const index=read('index.html'),guide=read('study-guide.html');const ids=[...guide.matchAll(/class="study-topic" data-topic="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(ids,SUBTOPICS.map(s=>s.id));assert.deepEqual([...index.matchAll(/<section class="subtopic(?: subtopic-outline)?" id="([^"]+)"/g)].map(m=>m[1]),ids);
 for(const s of SUBTOPICS){if(s.status==='outline'){assert.ok(guide.includes(`<a href="./topics/${s.id}.html">Outline: ${s.title}</a> · <a href="./reference.html#ref-${s.id}">Reference</a>`),s.id);assert.doesNotMatch(guide,new RegExp(`mastery.html#mastery-${s.id}"`));continue;}assert.match(guide,new RegExp(`mastery.html#mastery-${s.id}`));for(const l of s.lessons)assert.ok(guide.includes(`href="./visualizations/${l.page}.html"`));}
 assert.match(guide,/Four subject pillars/);assert.match(guide,/One original reasoning exercise/);assert.match(guide,/variance falls by about a factor of 1\/K/);
});
test('mastery preserves all distinct moved prompts and local storage IDs',()=>{
 const checks=JSON.parse(readFileSync(new URL('../content/mastery-checks.json',import.meta.url),'utf8')).checks;const html=read('mastery.html');for(const c of checks)assert.ok(html.includes(c.label),c.anchor);
 for(const s of SUBTOPICS)assert.equal(html.includes(`id="mastery-${s.id}"`),s.status==='lesson',s.id);assert.doesNotMatch(read('reference.html'),/data-mastery=/);assert.match(html,/enee630-mastery-v1/);assert.match(read('learning-guide.html'),/fragment==='#mastery'\?'\.\/mastery.html'/);assert.match(read('learning-guide.html'),/http-equiv="refresh"/);assert.match(read('learning-guide.html'),/rel="canonical"/);
});
test('every source is registered and appears in page-grouped Resources',()=>{
 const registry=JSON.parse(readFileSync(new URL('../content/open-sources.json',import.meta.url),'utf8')).sources;const resources=read('resources.html');const urls=new Set(registry.map(s=>s.url));
 for(const file of htmlFiles())if(!file.endsWith('/resources.html'))for(const source of externalSources(readFileSync(file,'utf8')))assert.ok(urls.has(source.url),source.url);
 for(const group of resourceGroups()){assert.ok(resources.includes(`href="./${group.page}"`));for(const s of group.sources){assert.ok(resources.includes(s.url.replaceAll('&','&amp;')));assert.ok(s.license);}}
});
test('generator check covers the whole navigation, Resources and search and remains idempotent',()=>{
 const before=new Map(htmlFiles().map(f=>[f,readFileSync(f,'utf8')]));execFileSync(process.execPath,['scripts/build-sequence.mjs'],{cwd:resolve(root,'..')});execFileSync(process.execPath,['scripts/build-sequence.mjs'],{cwd:resolve(root,'..')});execFileSync(process.execPath,['scripts/build-sequence.mjs','--check'],{cwd:resolve(root,'..')});for(const [file,text] of before)assert.equal(readFileSync(file,'utf8'),text,file);
});
