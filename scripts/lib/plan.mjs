// The course plan (content/course-plan.json) is the single source of teaching order: every planned topic, grouped
// into parts, each either a lesson (existing pages) or an outline (a generated page under site/topics/).
// courseSequence is derived from it here, in the shape the generators have always used.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=fileURLToPath(new URL('../../',import.meta.url));
export const SAFE_ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PAGE=/^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.html$/;
export const OUTLINE_DIR='topics';
/** Generated outline and redirect pages carry this marker; the generator never rewrites or removes a file without it. */
export const GENERATED_MARKER='<!-- generated-file: course-plan outline; edit content/course-plan.json and run npm run build:sequence -->';
export const outlineHref=id=>`${OUTLINE_DIR}/${id}.html`;
const KEYS={plan:['textbooks','parts'],textbook:['id','citation','short'],part:['id','title','topics'],
 topic:['id','title','summary','textbook','sources','status','pages','review','mastery'],reference:['id','section'],page:['href','title']};

export function loadPlan(root=ROOT){return JSON.parse(fs.readFileSync(path.join(root,'content/course-plan.json'),'utf8'));}
export function loadSources(root=ROOT){return JSON.parse(fs.readFileSync(path.join(root,'content/open-sources.json'),'utf8'));}

/** A lesson page entry is a path string or {href, title}; the title defaults to the topic title. */
export const pageOf=(topic,page)=>typeof page==='string'?{href:page,title:topic.title}:{href:page.href,title:page.title};

/** Throws on the first schema problem. With `files` (site path → text) lesson pages must exist; with `sources`
 *  (content/open-sources.json data) every topic source must be registered. */
export function validatePlan(plan,{files,sources}={}){
 const fail=m=>{throw new Error('course-plan: '+m);};
 const text=v=>typeof v==='string'&&v.trim().length>0;
 const object=(o,allowed,where)=>{
  if(!o||typeof o!=='object'||Array.isArray(o))fail(`${where} must be an object`);
  for(const k of Object.keys(o))if(!allowed.includes(k))fail(`${where}: unknown key "${k}"`);
 };
 object(plan,KEYS.plan,'plan');
 if(!Array.isArray(plan.textbooks))fail('textbooks must be a list (it may be empty)');
 const books=new Set();
 for(const b of plan.textbooks){
  object(b,KEYS.textbook,'textbook');
  if(!SAFE_ID.test(b.id??'')||books.has(b.id))fail(`textbook id "${b.id}" is unsafe or repeated`);
  if(!text(b.citation))fail(`textbook ${b.id}: citation is required`);
  if('short' in b&&!text(b.short))fail(`textbook ${b.id}: short citation is empty`);
  books.add(b.id);
 }
 const registry=sources?new Set(sources.sources.map(s=>s.url)):null;
 if(!Array.isArray(plan.parts)||!plan.parts.length)fail('parts must be a non-empty list');
 const partIds=new Set(),topicIds=new Set(),owner=new Map();
 for(const part of plan.parts){
  object(part,KEYS.part,'part');
  if(!SAFE_ID.test(part.id??'')||partIds.has(part.id))fail(`part id "${part.id}" is unsafe or repeated`);
  partIds.add(part.id);
  if(!text(part.title))fail(`part ${part.id}: title is required`);
  if(!Array.isArray(part.topics)||!part.topics.length)fail(`part ${part.id}: topics must be a non-empty list`);
  for(const t of part.topics){
   object(t,KEYS.topic,`topic in part ${part.id}`);
   if(!SAFE_ID.test(t.id??'')||topicIds.has(t.id))fail(`topic id "${t.id}" is unsafe or repeated`);
   topicIds.add(t.id);
   for(const k of ['title','summary'])if(!text(t[k]))fail(`topic ${t.id}: ${k} is required`);
   if(!['lesson','outline'].includes(t.status))fail(`topic ${t.id}: status must be "lesson" or "outline"`);
   if(!Array.isArray(t.sources)||!t.sources.length)fail(`topic ${t.id}: at least one source is required`);
   if(new Set(t.sources).size!==t.sources.length)fail(`topic ${t.id}: repeated source`);
   for(const url of t.sources){
    if(typeof url!=='string'||!/^https:\/\/\S+$/.test(url))fail(`topic ${t.id}: source must be an https URL`);
    if(registry&&!registry.has(url))fail(`topic ${t.id}: source is not registered in content/open-sources.json: ${url}`);
   }
   if('textbook' in t){
    object(t.textbook,KEYS.reference,`topic ${t.id} textbook`);
    if(!books.has(t.textbook.id))fail(`topic ${t.id}: unknown textbook id "${t.textbook.id}"`);
    if(!text(t.textbook.section))fail(`topic ${t.id}: textbook section is required`);
   }
   if(t.status==='outline'){
    for(const k of ['pages','review','mastery'])if(k in t)fail(`topic ${t.id}: an outline topic has no ${k}`);
    continue;
   }
   for(const k of ['review','mastery'])if(k in t&&!SAFE_ID.test(t[k]??''))fail(`topic ${t.id}: ${k} must be a safe anchor id`);
   if(!Array.isArray(t.pages)||!t.pages.length)fail(`topic ${t.id}: a lesson topic lists its pages`);
   for(const entry of t.pages){
    if(typeof entry!=='string')object(entry,KEYS.page,`topic ${t.id} page`);
    const page=pageOf(t,entry);
    if(typeof page.href!=='string'||!PAGE.test(page.href)||['index.html','resources.html'].includes(page.href)||page.href.startsWith(OUTLINE_DIR+'/'))fail(`topic ${t.id}: unsafe lesson page "${page.href}"`);
    if(!text(page.title))fail(`topic ${t.id}: page ${page.href} needs a title`);
    if(owner.has(page.href))fail(`page ${page.href} belongs to both ${owner.get(page.href)} and ${t.id}`);
    owner.set(page.href,t.id);
    if(files&&!files.has(page.href))fail(`topic ${t.id}: missing lesson page ${page.href}`);
   }
  }
 }
 return plan;
}

/** Every topic in plan order, with its part. */
export const planTopics=plan=>plan.parts.flatMap(part=>part.topics.map(topic=>({...topic,part})));
/** The page a topic opens on: its first lesson page, or its generated outline page. */
export const topicHref=t=>t.status==='lesson'?pageOf(t,t.pages[0]).href:outlineHref(t.id);
/** The reading path in plan order: each lesson page, and each outline page, grouped into parts. */
export function planSequence(plan){
 return plan.parts.map(p=>({id:p.id,title:p.title,lessons:p.topics.flatMap(t=>t.status==='lesson'
  ?t.pages.map(x=>({...pageOf(t,x),topic:t.id,status:'lesson'}))
  :[{href:outlineHref(t.id),title:t.title,topic:t.id,status:'outline'}])}));
}

export const coursePlan=validatePlan(loadPlan());
export const courseSequence=planSequence(coursePlan);
