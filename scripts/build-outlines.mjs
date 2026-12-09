// Outline pages generated from content/course-plan.json, from the course-template generator. Run through
// scripts/build-sequence.mjs, which also writes the shared header, the Builds on / Next bar and every other
// generated block; the reference-sheet entries for outline topics are written there too (applyReference).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GENERATED_MARKER,OUTLINE_DIR,outlineHref,pageOf,planTopics} from './lib/plan.mjs';
import {escape as e,textbookText} from './lib/course-map.mjs';
const template=name=>fs.readFileSync(fileURLToPath(new URL(`./templates/${name}`,import.meta.url)),'utf8');
const fill=(text,values)=>text.replace(/\{\{(\w+)\}\}/g,(_,k)=>{if(!(k in values))throw Error(`template value ${k} missing`);return values[k];});

/** Outline pages to write (text) or remove (null). An outline topic gets a page from scripts/templates/outline.html; a
 *  lesson topic whose generated outline page exists gets a redirect stub to its first lesson page; a generated page
 *  for a topic no longer in the plan is removed. Files without GENERATED_MARKER are never rewritten or removed. */
export function outlineOutput(files,plan,sources){
 const registry=new Map(sources.sources.map(s=>[s.url,s])),output=new Map(),names=new Set();
 for(const t of planTopics(plan)){
  const name=outlineHref(t.id),existing=files.get(name);names.add(name);
  if(existing!==undefined&&!existing.includes(GENERATED_MARKER)){
   if(t.status==='outline')throw Error(`site/${name} exists without the generated-file marker; rename it or remove it before the outline can be generated`);
   continue;
  }
  if(t.status==='outline'){
   const items=t.sources.map(url=>{const s=registry.get(url);if(!s)throw Error(`topic ${t.id}: unregistered source ${url}`);
    return `<li><a data-open-source href="${e(s.url)}" rel="noopener noreferrer">${e(s.title)}</a> · Licence: ${e(s.license)}</li>`;}).join('');
   const book=textbookText(plan,t);
   output.set(name,fill(template('outline.html'),{marker:GENERATED_MARKER,title:e(t.title),summary:e(t.summary),
    textbook:book?`<p class="source-citation">${e(book)}</p>`:'',sources:items}));
  }else if(existing!==undefined){
   const first=pageOf(t,t.pages[0]),target=path.posix.relative(OUTLINE_DIR,first.href);
   output.set(name,fill(template('redirect.html'),{marker:GENERATED_MARKER,title:e(t.title),target:e(target),targetTitle:e(first.title)}));
  }
 }
 for(const [name,text] of files)if(name.startsWith(OUTLINE_DIR+'/')&&name.endsWith('.html')&&!names.has(name)&&text.includes(GENERATED_MARKER))output.set(name,null);
 return output;
}
