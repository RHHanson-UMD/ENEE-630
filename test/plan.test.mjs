// content/course-plan.json: schema, wording, outline pages and the generator, from the course template's plan tests,
// adapted to this course's page formats (lesson pages under visualizations/, the course header and Builds on / Next bar,
// the reference sheet grouped by area).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GENERATED_MARKER,loadPlan,loadSources,outlineHref,planTopics,validatePlan} from '../scripts/lib/plan.mjs';
import {COURSE,escape,textbookText} from '../scripts/lib/course-map.mjs';
import {buildSequence} from '../scripts/build-sequence.mjs';
import {readSite} from '../scripts/build-navigation.mjs';
import {outlineWording} from './lib/no-dates.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const plan=loadPlan(root),sources=loadSources(root),files=readSite(path.join(root,'site'));
const SOURCE=sources.sources[0].url;
const strings=value=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(strings):value&&typeof value==='object'?Object.values(value).flatMap(strings):[];
const isRedirect=text=>/http-equiv="refresh"/i.test(text);

test('the committed plan passes the schema with existing lesson pages and registered sources',()=>{
 validatePlan(plan,{files,sources});
 const pages=planTopics(plan).filter(t=>t.status==='lesson').flatMap(t=>t.pages.map(p=>typeof p==='string'?p:p.href));
 assert.equal(new Set(pages).size,pages.length,'each lesson page belongs to exactly one topic');
});

test('schema rejects unsafe, duplicate, empty, unknown and unregistered entries',()=>{
 // The prediction part holds both lesson topics and an outline topic.
 const base=()=>structuredClone(plan),part=p=>p.parts.find(x=>x.topics.some(t=>t.status==='outline')&&x.topics.some(t=>t.status==='lesson')),topics=p=>part(p).topics,
  outline=p=>topics(p).find(t=>t.status==='outline'),lesson=p=>topics(p).find(t=>t.status==='lesson');
 assert.ok(part(plan),'a part with lesson and outline topics');
 const cases={
  'unsafe topic id':p=>{topics(p)[0].id='Bad Id';},
  'duplicate topic id':p=>{topics(p)[1].id=topics(p)[0].id;},
  'duplicate part id':p=>{p.parts.push(structuredClone(p.parts[0]));for(const t of p.parts.at(-1).topics)t.id+='-copy';},
  'no parts':p=>{p.parts=[];},
  'empty part':p=>{p.parts.push({id:'empty',title:'Empty',topics:[]});},
  'unknown status':p=>{topics(p)[0].status='draft';},
  'missing summary':p=>{delete topics(p)[0].summary;},
  'unknown key':p=>{topics(p)[0].week='3';},
  'no sources':p=>{topics(p)[0].sources=[];},
  'unregistered source':p=>{topics(p)[0].sources=['https://open.example/unregistered'];},
  'unknown textbook':p=>{topics(p)[0].textbook={id:'missing',section:'1.2'};},
  'textbook without section':p=>{p.textbooks.push({id:'main',citation:'Author, Title (2009).'});topics(p)[0].textbook={id:'main',section:''};},
  'missing lesson page':p=>{lesson(p).pages=['missing.html'];},
  'lesson without pages':p=>{lesson(p).pages=[];},
  'page in two topics':p=>{topics(p)[1].pages=[...topics(p)[0].pages];},
  'lesson page in the outline folder':p=>{lesson(p).pages=['topics/x.html'];},
  'outline with pages':p=>{outline(p).pages=[...lesson(p).pages];},
  'outline with mastery':p=>{outline(p).mastery='x';},
  'unsafe mastery id':p=>{lesson(p).mastery='Bad id';},
 };
 for(const [name,change] of Object.entries(cases)){const p=base();change(p);assert.throws(()=>validatePlan(p,{files,sources}),/course-plan/,name);}
 const ok=base();ok.textbooks.push({id:'main',citation:'Author, A Title, 2nd ed. Publisher (2009).',short:'Author'});lesson(ok).textbook={id:'main',section:'1.2'};lesson(ok).review='practice-title';lesson(ok).mastery='equally-likely-outcomes';
 assert.doesNotThrow(()=>validatePlan(ok,{files,sources}));
});

test('plan text and every outline page have no dates, numbering or schedule wording',()=>{
 for(const value of strings(plan))assert.deepEqual(outlineWording(`<p>${escape(value)}</p>`),[],value);
 const outlines=[...files].filter(([name,text])=>name.startsWith('topics/')&&name.endsWith('.html')&&!isRedirect(text));
 assert.ok(outlines.length>=1);
 for(const [name,text] of outlines){assert.ok(text.includes(GENERATED_MARKER),name);assert.deepEqual(outlineWording(text),[],name);}
 for(const name of ['index.html','study-guide.html','reference.html'])assert.doesNotMatch(files.get(name),/\bComing\b|Lesson coming/,name);
 for(const phrase of ['Planned','Coming soon','Not yet covered','Pending','Upcoming','TBD','To be added','Week 3','next week','later in the semester','the syllabus','Lecture 3','Sep 3'])
  for(const source of [`<p>${phrase}</p>`,`<title>${phrase}</title>`,`<a aria-label="${phrase}">x</a>`])assert.ok(outlineWording(source).length,source);
 assert.deepEqual(outlineWording('<p>Outline</p><p>Lesson</p><p>Author, Title (2009), section 3.1.</p>'),[]);
});

test('outline pages carry the label, summary, textbook, sources with licences, shared chrome and plan-order neighbours',()=>{
 const P=COURSE.PATH,rel=(from,to)=>{const r=path.posix.relative(path.posix.dirname(from),to);return r.startsWith('.')?r:'./'+r;};
 let count=0;
 for(const t of planTopics(plan)){
  if(t.status!=='outline')continue;count++;
  const name=outlineHref(t.id),text=files.get(name);assert.ok(text,t.id);
  assert.match(text,/<div class="topic-status">Outline<\/div><h1>/);assert.ok(text.includes(`<h1>${escape(t.title)}</h1>`));assert.ok(text.includes(escape(t.summary)));
  assert.ok(text.includes(`<title>${escape(t.title)} | ENEE 630 Learning Lab</title>`));
  for(const url of t.sources){const s=sources.sources.find(x=>x.url===url);assert.ok(text.includes(`href="${escape(url)}" rel="noopener noreferrer">${escape(s.title)}</a> · Licence: ${escape(s.license)}`),url);}
  if(t.textbook)assert.ok(text.includes(`<p class="source-citation">${escape(textbookText(plan,t))}</p>`),t.id);else assert.doesNotMatch(text,/Textbook:/);
  assert.match(text,/<nav class="on-this-page" aria-label="On this page"><a href="#summary">Summary<\/a><a href="#sources">Sources<\/a><\/nav>/);
  assert.match(text,/<nav class="study-tools container"/);assert.match(text,/Rights &amp; takedown/);
  const i=P.findIndex(x=>x.href===name);assert.ok(i>=0,name);
  const bar=text.match(/<nav class="lesson-sequence"[^>]*>([\s\S]*?)<\/nav>/)[1];
  if(i)assert.ok(bar.includes(`Builds on: <a href="${rel(name,P[i-1].href)}" rel="prev">${P[i-1].title}</a>`),name);else assert.doesNotMatch(bar,/Builds on/);
  if(i+1<P.length)assert.ok(bar.includes(`Next: <a href="${rel(name,P[i+1].href)}" rel="next">${P[i+1].title}</a>`),name);else assert.doesNotMatch(bar,/Next:/);
 }
 assert.equal(count,1,'exactly one outline topic');
});

/** A scratch copy of the site and content, with the plan replaced by change(plan) and the cards by changeCards(cards). */
function scratch(change,changeCards){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'enee630-plan-'));
 fs.cpSync(path.join(root,'site'),path.join(dir,'site'),{recursive:true});fs.cpSync(path.join(root,'content'),path.join(dir,'content'),{recursive:true});
 const p=structuredClone(plan);change?.(p);fs.writeFileSync(path.join(dir,'content/course-plan.json'),JSON.stringify(p,null,2));
 const cardsFile=path.join(dir,'content/course-cards.json'),c=JSON.parse(fs.readFileSync(cardsFile,'utf8'));changeCards?.(c);fs.writeFileSync(cardsFile,JSON.stringify(c,null,2));
 return dir;
}
const read=(dir,name)=>fs.readFileSync(path.join(dir,'site',name),'utf8');
const exists=(dir,name)=>fs.existsSync(path.join(dir,'site',name));

test('generator creates outline pages, flips a reached topic to a redirect stub and removes only marked pages',()=>{
 const book={id:'main',citation:'A. Author, An Example Text, 2nd ed. Example Press (2009).',short:'Author, An Example Text'};
 const last=COURSE.PATH.at(-1);
 const dir=scratch(p=>{p.textbooks.push(book);p.parts.push({id:'later-ideas',title:'Later ideas',topics:[{id:'independent-events',title:'Independent events',summary:'Two events are independent when knowing one occurred leaves the chance of the other unchanged.',textbook:{id:'main',section:'Ch. 2'},sources:[SOURCE],status:'outline'}]});},
  c=>{c.parts['later-ideas']={blurb:'Later ideas.',guideBlurb:'Later ideas.'};});
 try{
  const notes='<!-- site-nav -->\n<!-- /site-nav --><main><h1>Notes</h1><p>Hand-written notes.</p></main>';fs.writeFileSync(path.join(dir,'site/topics/notes.html'),notes);
  fs.writeFileSync(path.join(dir,'site/topics/retired.html'),'<p>Old</p>'+GENERATED_MARKER);
  assert.throws(()=>buildSequence(dir,{check:true}),/need rebuilding: .*topics\/independent-events.html/);
  buildSequence(dir);
  const page=read(dir,'topics/independent-events.html');
  assert.ok(page.includes(GENERATED_MARKER));assert.match(page,/<h1>Independent events<\/h1>/);
  assert.match(page,/<p class="source-citation">Textbook: Author, An Example Text, Ch\. 2\.<\/p>/);
  assert.ok(page.includes(`Builds on: <a href="../${last.href}" rel="prev">${last.title}</a>`));assert.doesNotMatch(page,/Next:/);
  assert.match(read(dir,'index.html'),/<a class="topic-lesson topic-outline" href="\.\/topics\/independent-events.html"><strong>Independent events<\/strong>/);
  assert.ok(read(dir,last.href).includes('Next: <a href="../topics/independent-events.html" rel="next">Independent events</a>'));
  assert.match(read(dir,'study-guide.html'),/<section class="guide-area" id="later-ideas"><h2>Later ideas<\/h2><article class="study-topic" data-topic="independent-events"/);
  assert.match(read(dir,'reference.html'),/<section class="ref-topic" id="ref-later-ideas" aria-labelledby="ref-later-ideas-title">\n<h2 id="ref-later-ideas-title">Later ideas<\/h2>\n<h3 class="ref-subtopic" id="ref-independent-events">Independent events<\/h3>\n<article class="ref-entry ref-outline" id="ref-independent-events-outline" data-outline>/);
  assert.doesNotMatch(read(dir,'mastery.html'),/mastery-later-ideas|mastery-independent-events/);
  assert.ok(read(dir,'resources.html').includes('href="./topics/independent-events.html"'));
  assert.ok(JSON.parse(read(dir,'search-index.json')).entries.some(e=>e.url==='topics/independent-events.html'&&e.area==='Later ideas'));
  assert.match(read(dir,'visualizations/course-plan.js'),/"id":"independent-events","title":"Independent events","status":"outline","lessons":\[\]/);
  const kept=read(dir,'topics/notes.html');assert.ok(kept.endsWith('<main><h1>Notes</h1><p>Hand-written notes.</p></main>')&&!kept.includes(GENERATED_MARKER),'unmarked pages keep their content; only the shared header is refreshed');
  assert.equal(exists(dir,'topics/retired.html'),false,'marked pages for topics no longer planned are removed');
  assert.doesNotThrow(()=>buildSequence(dir,{check:true}));

  // The class reaches the topic: it becomes a lesson and its outline page becomes a redirect stub.
  const lesson=read(dir,'visualizations/prediction.html').replace(/<main[\s\S]*<\/main>/,'<main class="lab-shell container" id="main"><h1>Independent events</h1><p>Original lesson.</p></main>').replace(/\n?<!-- on-this-page -->[\s\S]*?<!-- \/on-this-page -->/,'');
  fs.writeFileSync(path.join(dir,'site/visualizations/independence.html'),lesson);
  const p=JSON.parse(fs.readFileSync(path.join(dir,'content/course-plan.json'),'utf8'));
  Object.assign(p.parts.at(-1).topics[0],{status:'lesson',pages:[{href:'visualizations/independence.html',title:'Independent events'}]});
  fs.writeFileSync(path.join(dir,'content/course-plan.json'),JSON.stringify(p,null,2));
  const c=JSON.parse(fs.readFileSync(path.join(dir,'content/course-cards.json'),'utf8'));
  c.pages['visualizations/independence.html']={line:'Original lesson.',guideTitle:'Independent events',guideLine:'Original lesson.'};
  fs.writeFileSync(path.join(dir,'content/course-cards.json'),JSON.stringify(c,null,2));
  assert.throws(()=>buildSequence(dir,{check:true}),/need rebuilding/);
  buildSequence(dir);
  const stub=read(dir,'topics/independent-events.html');
  assert.ok(stub.includes(GENERATED_MARKER));assert.match(stub,/<meta http-equiv="refresh" content="0; url=\.\.\/visualizations\/independence.html">/);
  assert.match(stub,/<link rel="canonical" href="\.\.\/visualizations\/independence.html">/);assert.match(stub,/<a href="\.\.\/visualizations\/independence.html">Independent events<\/a>/);
  assert.match(stub,/<!-- site-nav -->\n<header class="site-header">/);assert.doesNotMatch(stub,/lesson-sequence/);
  assert.match(read(dir,'index.html'),/<a class="topic-lesson" href="\.\/visualizations\/independence.html"><strong>Independent events<\/strong>/);
  assert.ok(read(dir,'visualizations/independence.html').includes(`Builds on: <a href="./${path.posix.basename(last.href)}" rel="prev">${last.title}</a>`));
  assert.match(read(dir,'mastery.html'),/<section id="mastery-independent-events"><h3>Independent events<\/h3>/);
  assert.ok(!JSON.parse(read(dir,'search-index.json')).entries.some(e=>e.url==='topics/independent-events.html'),'redirect stubs stay out of search');
  assert.doesNotThrow(()=>buildSequence(dir,{check:true}));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('generator refuses to overwrite an unmarked page or drop a hand-written reference entry',()=>{
 const outline=planTopics(plan).find(t=>t.status==='outline');
 const dir=scratch();
 try{
  const target=path.join(dir,'site',outlineHref(outline.id));fs.writeFileSync(target,'<p>Hand-written.</p>');
  assert.throws(()=>buildSequence(dir),/without the generated-file marker/);assert.equal(fs.readFileSync(target,'utf8'),'<p>Hand-written.</p>');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 const extra=scratch();
 try{
  const ref=path.join(extra,'site/reference.html'),original=fs.readFileSync(ref,'utf8');
  const heading=`<h3 class="ref-subtopic" id="ref-${outline.id}">`;assert.ok(original.includes(heading));
  fs.writeFileSync(ref,original.replace(heading,'<p>Loose note.</p>\n'+heading));
  assert.throws(()=>buildSequence(extra),/would be lost/);
  fs.writeFileSync(ref,original.replace(`<article class="ref-entry ref-outline" id="ref-${outline.id}-outline" data-outline>`,`<article class="ref-entry" id="ref-${outline.id}-1" data-lesson="${outline.id}">`));
  assert.throws(()=>buildSequence(extra),/hand-written entry/);
  fs.writeFileSync(ref,original.replace(`<article class="ref-entry ref-outline" id="ref-${outline.id}-outline" data-outline>`,`<article class="ref-entry" id="ref-${outline.id}-1">`));
  assert.throws(()=>buildSequence(extra),/would be lost/,'an entry that names no lesson is not dropped');
  fs.writeFileSync(ref,original);assert.doesNotThrow(()=>buildSequence(extra,{check:true}));
 }finally{fs.rmSync(extra,{recursive:true,force:true});}
});

test('the card file and the plan agree both ways; order comes only from the plan',()=>{
 const cards=JSON.parse(fs.readFileSync(path.join(root,'content/course-cards.json'),'utf8'));
 const lessonPages=planTopics(plan).filter(t=>t.status==='lesson').flatMap(t=>t.pages.map(p=>typeof p==='string'?p:p.href));
 assert.deepEqual(Object.keys(cards.pages).sort(),[...lessonPages].sort());
 assert.deepEqual(Object.keys(cards.parts).sort(),plan.parts.map(p=>p.id).sort());
 for(const [change,pattern] of [[c=>{delete c.pages[lessonPages[0]];},/needs line/],[c=>{c.pages['visualizations/gone.html']=c.pages[lessonPages[0]];},/no lesson topic lists/],
  [c=>{c.topics['kalman-smoothing']={note:'x'};},/not a lesson topic/],[c=>{c.parts.extra={blurb:'x',guideBlurb:'x'};},/unknown part/]]){
  const dir=scratch(null,change);
  try{assert.throws(()=>buildSequence(dir,{check:true}),pattern);}finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 assert.doesNotMatch(fs.readFileSync(path.join(root,'site/visualizations/course-sequence.js'),'utf8'),/AREAS|SEQUENCE|subtopics/,'course-sequence.js keeps only courseNavigation');
});
