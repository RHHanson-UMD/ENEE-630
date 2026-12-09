// Writes the ENEE 630 subject map from content/course-plan.json (the single source of order) into the course index,
// the study guide's accordion, the reference sheet's subtopic grouping, the Builds on / Next bar on every lesson and
// outline page, the outline pages themselves, and site/visualizations/course-plan.js for the review page; then
// refreshes navigation, Resources and search. Run with --check to verify only (exit 1 if anything is stale).
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {loadPlan,loadSources,validatePlan} from './lib/plan.mjs';
import {COURSE,courseMap,loadCards} from './lib/course-map.mjs';
import {navigationOutput,loadChecks,readSite} from './build-navigation.mjs';
import {resourcesOutput} from './build-resources.mjs';
import {buildIndex} from './build-search-index.js';
import {outlineOutput} from './build-outlines.mjs';
import {LESSONS} from '../site/visualizations/review-registry.js';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
/** Hidden anchors for earlier subtopic ids that now point at subtopic `id`, with an id prefix. */
const aliasSpans=(map,id,prefix)=>Object.entries(map.SUBTOPIC_ALIASES).filter(([,to])=>to===id).map(([old])=>`<span class="anchor-alias" id="${prefix}${old}" aria-hidden="true"></span>`).join('');
const pad=i=>String(i+1).padStart(2,'0');
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const source=(kind,s)=>`<p class="topic-status topic-source">${kind}: <a href="${s.href}" rel="noopener noreferrer">${s.label}</a> (${s.licence}).</p>`;
/** Subtopics with at least one lesson registered on the review page. */
export const reviewable=map=>new Set(map.SUBTOPICS.filter(s=>s.lessons.some(l=>LESSONS.some(R=>R.page===l.page))).map(s=>s.id));
export const REVIEWABLE=reviewable(COURSE);

function subtopic(map,s,guide){
 const id=(guide?'guide-':'')+s.id,outline=s.status==='outline';
 const cards=outline
  ?[`<a class="topic-lesson topic-outline" href="./${s.href}"><strong>${s.title}</strong><span>Outline: summary, textbook chapter and open source.</span></a>`]
  :s.lessons.map(l=>`<a class="topic-lesson" href="./${l.href}"><strong>${guide?l.guideTitle:l.title}</strong><span>${guide?l.guideLine:l.line}</span></a>`);
 return [
  `<section class="subtopic${outline?' subtopic-outline':''}" id="${id}" aria-labelledby="${id}-title">${aliasSpans(map,s.id,guide?'guide-':'')}<h3 class="subtopic-title" id="${id}-title">${s.title}${outline?' <span class="subtopic-badge">Outline</span>':''}</h3><p class="subtopic-line">${s.line}</p>`,
  ...cards,
  ...(s.note?[`<p class="topic-status">${s.note}</p>`]:[]),
  ...(outline&&s.textbook?[`<p class="topic-status topic-source">${s.textbook}</p>`]:[]),
  source('Open source',s.source),
  ...(s.further?[source('Further reading',s.further)]:[]),
  ...(!guide&&reviewable(map).has(s.id)?[`<p class="subtopic-review"><a class="small-link" href="./review.html?chapter=${s.id}">Review this subtopic &rarr;</a></p>`]:[]),
  '</section>',
 ].join('\n');
}

export function renderAccordion(guide,map=COURSE){
 return map.AREAS.map((a,i)=>{
  const n=a.subtopics.reduce((k,s)=>k+s.lessons.length,0);
  const list=a.subtopics.map(s=>`<li><a href="#${guide?'guide-':''}${s.id}"><strong>${s.title}</strong></a>${s.status==='outline'?' <span class="subtopic-badge">Outline</span>':''}</li>`).join('');
  return [
   `<details class="topic-group" id="${guide?'guide-':''}${a.id}"><summary><span class="topic-index">${pad(i)}</span><span class="topic-heading"><strong>${a.title}</strong><small>${plural(a.subtopics.length,'subtopic')} · ${plural(n,'interactive')}</small></span></summary>`,
   `<div class="topic-content"><p>${guide?a.guideBlurb:a.blurb}</p>`,
   `<ul class="topic-subtopics">${list}</ul>`,
   ...(guide?[]:[`<p class="topic-review-row"><a class="small-link" href="./review.html?topic=${a.id}">Review this topic &rarr;</a></p>`]),
   ...a.subtopics.map(s=>subtopic(map,s,guide)),
   ...(guide?[]:['<a class="topic-link" href="./study-guide.html#topics">Study guide</a>']),
   '</div></details>',
  ].join('\n');
 }).join('\n');
}

/** Replace the inner HTML of the first <div> that starts with `open`, matching nested divs. */
function replaceDiv(html,open,inner){
 const a=html.indexOf(open);if(a<0||html.indexOf(open,a+1)>=0)throw new Error('need exactly one '+open);
 let depth=0;
 for(const m of html.slice(a).matchAll(/<div\b[^>]*>|<\/div>/g)){
  depth+=m[0]==='</div>'?-1:1;
  if(depth===0){const end=a+m.index;return html.slice(0,a+open.length)+'\n'+inner+'\n'+html.slice(end);}
 }
 throw new Error('unbalanced '+open);
}
export const applyIndex=(html,map=COURSE)=>replaceDiv(html,'<div class="topic-accordion" aria-label="ENEE 630 subject areas">',renderAccordion(false,map));
export const applyGuide=(html,map=COURSE)=>replaceDiv(html,'<div class="topic-accordion" aria-label="Course subject pillars">',renderAccordion(true,map));

/** Generated reference entry for an outline topic: its summary, textbook chapter and open source. */
const OUTLINE_ENTRY=/<article class="ref-entry ref-outline"[^>]*>[\s\S]*?<\/article>/g;
const outlineEntry=s=>`<article class="ref-entry ref-outline" id="ref-${s.id}-outline" data-outline>\n<p class="ref-statement"><span class="topic-status">Outline</span> ${s.line}</p>\n<p class="ref-meta"><a class="ref-lesson" href="./${s.href}" data-short="${s.id}">${s.title}</a>${s.textbook?` · <span class="ref-textbook">${s.textbook}</span>`:''} · <span class="ref-source">Open source: <a href="${s.source.href}" rel="noopener noreferrer">${s.source.label}</a></span></p>\n</article>`;

/** Reference sheet: group each area's entries under its subtopics, in lesson order, each citing the subtopic's open
 *  source. Every hand-written entry must map to a lesson topic of its area through its data-lesson page, and nothing
 *  else may sit in an area section, or the build fails rather than drop it. Outline topics get a generated entry. */
export function applyReference(html,map=COURSE){
 const outlineIds=new Set(map.SUBTOPICS.filter(s=>s.status==='outline').map(s=>s.id));
 map.AREAS.forEach((a,k)=>{
  const re=new RegExp(`(<section class="ref-topic" id="ref-${a.id}"[^>]*>\\n<h2[^>]*>[^<]*</h2>\\n)([\\s\\S]*?)(</section>)`);
  if(!re.test(html)){
   // A new part gets its own section, after the previous part's (or before the end of main for the first one).
   const fresh=`<section class="ref-topic" id="ref-${a.id}" aria-labelledby="ref-${a.id}-title">\n<h2 id="ref-${a.id}-title">${a.title}</h2>\n</section>`;
   const prev=k?html.match(new RegExp(`<section class="ref-topic" id="ref-${map.AREAS[k-1].id}"[^>]*>\\n<h2[^>]*>[^<]*</h2>\\n[\\s\\S]*?</section>`)):null;
   if(prev)html=html.slice(0,prev.index+prev[0].length)+'\n'+fresh+html.slice(prev.index+prev[0].length);
   else if(!k&&html.includes('</main>'))html=html.replace('</main>',fresh+'\n</main>');
   else throw new Error('reference section '+a.id);
  }
  const m=html.match(re);
  const body=m[2].replace(OUTLINE_ENTRY,'');
  const entries=[...body.matchAll(/<article class="ref-entry" id="[^"]+" data-lesson="([a-z0-9-]+)">[\s\S]*?<\/article>/g)].map(x=>({slug:x[1],body:x[0]}));
  for(const e of entries)if(outlineIds.has(e.slug))throw new Error(`reference.html: ${e.slug} is an outline topic but has a hand-written entry; mark it as a lesson or move the entry`);
  let rest=body;for(const e of entries)rest=rest.replace(e.body,'');
  rest=rest.replace(/(?:<span class="anchor-alias"[^>]*><\/span>)*<h3 class="ref-subtopic"[^>]*>[^<]*<\/h3>/g,'');
  if(rest.trim())throw new Error(`reference.html: content in ${a.id} outside a plan topic entry would be lost: `+rest.trim().slice(0,120));
  const out=[];
  for(const s of a.subtopics){
   if(s.status==='outline'){out.push(`${aliasSpans(map,s.id,'ref-')}<h3 class="ref-subtopic" id="ref-${s.id}">${s.title}</h3>`,outlineEntry(s));continue;}
   const pages=s.lessons.map(l=>l.page),mine=entries.filter(e=>pages.includes(e.slug));
   if(!mine.length)continue;
   mine.sort((x,y)=>pages.indexOf(x.slug)-pages.indexOf(y.slug));
   out.push(`${aliasSpans(map,s.id,'ref-')}<h3 class="ref-subtopic" id="ref-${s.id}">${s.title}</h3>`);
   for(const e of mine)out.push(e.body.replace(/<p class="ref-meta">[\s\S]*?<\/p>/,meta=>{
    const lesson=meta.match(/<a class="ref-lesson"[^>]*>[^<]*<\/a>/);if(!lesson)throw new Error('no lesson link in '+e.slug);
    return `<p class="ref-meta">${lesson[0]} · <span class="ref-source">Open source: <a href="${s.source.href}" rel="noopener noreferrer">${s.source.label}</a></span></p>`;
   }));
  }
  const placed=out.filter(x=>x.startsWith('<article class="ref-entry" ')).length;
  if(placed!==entries.length)throw new Error(`reference ${a.id}: ${entries.length-placed} entries have no lesson topic`);
  html=html.replace(re,(_,head,__,tail)=>head+(out.length?out.join('\n')+'\n':'')+tail);
 });
 return html;
}

/** "Builds on / Next" bar for a lesson or outline page, from its neighbours on the reading path (titles are HTML). */
export const NAV_OPEN='<!-- lesson-sequence -->',NAV_CLOSE='<!-- /lesson-sequence -->';
const rel=(from,to)=>{const r=path.posix.relative(path.posix.dirname(from),to);return r.startsWith('.')?r:'./'+r;};
export function renderNav(href,map=COURSE){
 const P=map.PATH,i=P.findIndex(x=>x.href===href);
 if(i<0)throw new Error(`${href} is not on the reading path`);
 const parts=[];
 if(i>0)parts.push(`<span>Builds on: <a href="${rel(href,P[i-1].href)}" rel="prev">${P[i-1].title}</a></span>`);
 if(i<P.length-1)parts.push(`<span>Next: <a href="${rel(href,P[i+1].href)}" rel="next">${P[i+1].title}</a></span>`);
 return `${NAV_OPEN}<nav class="lesson-sequence" aria-label="Lesson sequence">${parts.join('')}</nav>${NAV_CLOSE}`;
}
export function applyNav(html,href,map=COURSE){
 const block=renderNav(href,map),a=html.indexOf(NAV_OPEN);
 if(a>=0){const b=html.indexOf(NAV_CLOSE,a);return html.slice(0,a)+block+html.slice(b+NAV_CLOSE.length);}
 const m=html.indexOf('</main>');
 if(m<0||html.indexOf('</main>',m+1)>=0)throw new Error(`${href}: expected exactly one </main>`);
 return html.slice(0,m)+block+'\n'+html.slice(m);
}

/** site/visualizations/course-plan.js: the subject map the review page reads in the browser. */
export const MODULE='visualizations/course-plan.js';
export function sequenceModule(map=COURSE){
 const areas=map.AREAS.map(a=>({id:a.id,title:a.title,subtopics:a.subtopics.map(s=>({id:s.id,title:s.title,status:s.status,lessons:s.lessons.map(l=>({page:l.page}))}))}));
 return `// generated-file: edit content/course-plan.json and run npm run build:sequence\n`
  +`// The ENEE 630 subject map for the review page: areas, their subtopics and lesson pages, in plan order.\n`
  +`export const AREAS = ${JSON.stringify(areas)};\n`
  +`/** Every subtopic in order, with its area id. */\nexport const SUBTOPICS = AREAS.flatMap(a => a.subtopics.map(s => ({ ...s, area: a.id })));\n`
  +`/** Lesson pages in plan order. */\nexport const SEQUENCE = SUBTOPICS.flatMap(s => s.lessons.map(l => ({ ...l, subtopic: s.id, area: s.area })));\n`
  +`/** Earlier ?chapter= / ?topic= values and their current targets. */\nexport const ALIASES = ${JSON.stringify(map.ALIASES)};\n`
  +`/** Earlier subtopic ids and the subtopic that now holds their lessons; kept as anchors and ?chapter= values. */\nexport const SUBTOPIC_ALIASES = ${JSON.stringify(map.SUBTOPIC_ALIASES)};\n`;
}

/** The pages this file's own blocks are written into, with the function that writes them. */
export const filesFor=map=>[['index.html',h=>applyIndex(h,map)],['study-guide.html',h=>applyGuide(h,map)],['reference.html',h=>applyReference(h,map)],
 ...map.PATH.map(x=>[x.href,h=>applyNav(h,x.href,map)])];
export const FILES=filesFor(COURSE);

/** Every generated output for the site under root: site path → text, or null to remove. */
export function sequenceOutputs(root=ROOT){
 const files=readSite(path.join(root,'site')),plan=loadPlan(root),sources=loadSources(root);
 validatePlan(plan,{files,sources});
 const map=courseMap(plan,loadCards(root),sources),outputs=new Map();
 const apply=updates=>{for(const [name,text] of updates){if(text===null)files.delete(name);else files.set(name,text);outputs.set(name,text);}};
 apply(outlineOutput(files,plan,sources));
 apply(new Map(filesFor(map).map(([f,fn])=>{const text=files.get(f);if(text===undefined)throw new Error('missing '+f);return [f,fn(text)];})));
 apply(navigationOutput(files,map,loadChecks(root)));
 apply(resourcesOutput(files,sources,map));
 apply(new Map([['search-index.json',JSON.stringify(buildIndex(files,map),null,2)+'\n'],[MODULE,sequenceModule(map)]]));
 return outputs;
}
/** Writes (or with check, lists) every stale generated file; returns the stale site paths. */
export function buildSequence(root=ROOT,{check=false}={}){
 const stale=[];
 for(const [name,text] of sequenceOutputs(root)){
  const file=path.join(root,'site',name),exists=existsSync(file);
  if(text===null?!exists:exists&&readFileSync(file,'utf8')===text)continue;
  stale.push(name);if(check)continue;
  if(text===null)rmSync(file);else{mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,text);}
 }
 if(check&&stale.length)throw new Error('Generated files need rebuilding: '+stale.join(', ')+' (run node scripts/build-sequence.mjs)');
 return stale;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const check=process.argv.includes('--check');let stale;
 try{stale=buildSequence(ROOT,{check});}catch(err){console.error(err.message);process.exit(1);}
 console.log(check?`checked ${FILES.length} files`:`updated ${stale.length} file(s)`);
}
