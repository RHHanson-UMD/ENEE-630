// The ENEE 630 subject map, derived from content/course-plan.json (order, parts, topics, lesson pages) and
// content/course-cards.json (card text keyed by id, with no order of its own). Parts are the four subject areas and
// topics are their subtopics; a lesson topic lists its lesson pages, an outline topic has a generated page under
// site/topics/. The shapes below are the ones the course generators and the review page have always used.
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {coursePlan,loadSources,outlineHref,pageOf} from './plan.mjs';
const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const LESSON=/^visualizations\/([a-z0-9-]+)\.html$/;
/** HTML escape for plan text (plain text in the JSON). */
export const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const loadCards=(root=ROOT)=>JSON.parse(readFileSync(path.join(root,'content/course-cards.json'),'utf8'));

/** The textbook line for a topic, as plain text: "Textbook: <citation>, <section>." (empty without a textbook). */
export function textbookText(plan,t){
 if(!t.textbook)return '';
 const book=plan.textbooks.find(b=>b.id===t.textbook.id);
 return `Textbook: ${(book.short??book.citation).replace(/\.$/,'')}, ${t.textbook.section}.`;
}

/** Build the subject map. Throws when the card file and the plan disagree in either direction. */
export function courseMap(plan=coursePlan,cards=loadCards(),sources=loadSources()){
 const fail=m=>{throw new Error('course-cards: '+m);};
 const registry=new Map(sources.sources.map(s=>[s.url,s]));
 const source=url=>{
  const s=registry.get(url);if(!s)fail(`source not registered: ${url}`);
  const c=cards.sources?.[url];
  return {href:url,label:c?.label??escape(s.title),licence:c?.licence??s.license,title:s.title,license:s.license};
 };
 const parts=new Set(),topics=new Set(),pages=new Set();
 const AREAS=plan.parts.map(p=>{
  parts.add(p.id);
  const card=cards.parts?.[p.id];if(!card?.blurb||!card?.guideBlurb)fail(`part ${p.id} needs blurb and guideBlurb`);
  return {id:p.id,title:escape(p.title),blurb:card.blurb,guideBlurb:card.guideBlurb,subtopics:p.topics.map(t=>{
   topics.add(t.id);
   const lessons=t.status==='lesson'?t.pages.map(entry=>{
    const pg=pageOf(t,entry),m=LESSON.exec(pg.href);if(!m)fail(`${t.id}: lesson pages live in visualizations/: ${pg.href}`);
    pages.add(pg.href);
    const c=cards.pages?.[pg.href];if(!c?.line||!c?.guideTitle||!c?.guideLine)fail(`${pg.href} needs line, guideTitle and guideLine`);
    return {page:m[1],href:pg.href,title:escape(pg.title),line:c.line,guideTitle:c.guideTitle,guideLine:c.guideLine};
   }):[];
   const [first,further]=t.sources;
   return {id:t.id,title:escape(t.title),line:escape(t.summary),status:t.status,href:t.status==='lesson'?lessons[0].href:outlineHref(t.id),
    textbook:escape(textbookText(plan,t)),source:source(first),...(further?{further:source(further)}:{}),sources:t.sources.map(source),
    ...(cards.topics?.[t.id]?.note?{note:cards.topics[t.id].note}:{}),lessons};
  })};
 });
 for(const id of Object.keys(cards.parts??{}))if(!parts.has(id))fail(`unknown part ${id}`);
 for(const id of Object.keys(cards.topics??{}))if(!topics.has(id)||!AREAS.some(a=>a.subtopics.some(s=>s.id===id&&s.status==='lesson')))fail(`note for ${id}, which is not a lesson topic`);
 for(const href of Object.keys(cards.pages??{}))if(!pages.has(href))fail(`card for ${href}, which no lesson topic lists`);
 const partAliases=cards.partAliases??{},topicAliases=cards.topicAliases??{};
 for(const [old,to] of Object.entries(partAliases))if(!parts.has(to))fail(`part alias ${old} → unknown ${to}`);
 for(const [old,to] of Object.entries(topicAliases))if(!topics.has(to)||topics.has(old))fail(`topic alias ${old} → ${to}`);
 const SUBTOPICS=AREAS.flatMap(a=>a.subtopics.map(s=>({...s,area:a.id})));
 /** Lesson pages in plan order. */
 const SEQUENCE=SUBTOPICS.flatMap(s=>s.lessons.map(l=>({...l,subtopic:s.id,area:s.area})));
 /** The reading path in plan order: every lesson page and every outline page. */
 const PATH=SUBTOPICS.flatMap(s=>s.status==='lesson'?s.lessons.map(l=>({href:l.href,title:l.title,subtopic:s.id,area:s.area,status:'lesson'}))
  :[{href:s.href,title:s.title,subtopic:s.id,area:s.area,status:'outline'}]);
 return {plan,AREAS,SUBTOPICS,SEQUENCE,PATH,ALIASES:partAliases,SUBTOPIC_ALIASES:topicAliases};
}
export const COURSE=courseMap();
