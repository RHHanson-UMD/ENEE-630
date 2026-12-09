import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {relative,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {courseNavigation as config} from '../site/visualizations/course-sequence.js';
import {COURSE} from './lib/course-map.mjs';
const SITE=fileURLToPath(new URL('../site/',import.meta.url));
export const htmlFiles=(dir=SITE)=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?htmlFiles(`${dir}/${e.name}`):e.name.endsWith('.html')?[`${dir}/${e.name}`]:[]);
export const text=s=>s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
export const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function block(html,name,body){const begin=`<!-- ${name} -->`,end=`<!-- /${name} -->`;const a=html.indexOf(begin),b=html.indexOf(end);if(a<0||b<a)throw new Error('missing block '+name);return html.slice(0,a)+begin+'\n'+body+'\n'+html.slice(b);}
export function header(page){
 const local=href=>{const [file,fragment]=href.split('#');return './'+posix.relative(posix.dirname(page),file)+(fragment?'#'+fragment:'');};
 const links=items=>items.map(i=>`<a href="${local(i.href)}"${i.href.split('#')[0]===page?' aria-current="page"':''}>${i.label}</a>`).join('');
 return `<header class="site-header"><div class="container nav-row"><div class="brand"><a class="brand-mark" href="https://rhhanson-umd.github.io/" aria-label="RHH. Learning Lab home: all courses">RHH<span>.</span></a><a class="brand-label" href="${local(config.home)}"><strong>${escape(config.brand.split(' / ')[0])}</strong><small>Learning Lab · RHHanson / UMD</small></a></div><nav class="site-nav" aria-label="Primary">${links(config.primary)}<a href="https://rhhanson-umd.github.io/">All courses</a></nav><div class="nav-actions"><button class="theme-button" id="theme-toggle" type="button" aria-label="Toggle theme" title="Toggle theme">&#9790;</button><a class="nav-github" href="${config.source}" rel="noopener noreferrer">Source ↗</a></div></div></header>\n<nav class="study-tools container" aria-label="Study tools">${links(config.tools)}</nav>`;
}
export function applyHeader(html,page){const content=header(page);if(html.includes('<!-- site-nav -->'))return block(html,'site-nav',content);return html.replace(/<header\b[\s\S]*?<\/header>/,`<!-- site-nav -->\n${content}\n<!-- /site-nav -->`);}
export function guideRows(map=COURSE){return map.AREAS.map(a=>`<section class="guide-area" id="${a.id}"><h2>${a.title}</h2>`+a.subtopics.map(s=>{
 const alias=Object.entries(map.SUBTOPIC_ALIASES).filter(([,v])=>v===s.id).map(([k])=>`<span class="anchor-alias" id="${k}" aria-hidden="true"></span>`).join('');
 const links=s.status==='outline'?`<a href="./${s.href}">Outline: ${s.title}</a> · <a href="./reference.html#ref-${s.id}">Reference</a>`
  :s.lessons.map(l=>`<a href="./${l.href}">Lesson: ${l.title}</a>`).join(' · ')+` · <a href="./review.html?chapter=${s.id}">Practice</a> · <a href="./reference.html#ref-${s.id}">Reference</a> · <a href="./mastery.html#mastery-${s.id}">Mastery</a>`;
 return `<article class="study-topic" data-topic="${s.id}" id="${s.id}">${alias}<h3>${s.title}</h3><p>${links}</p></article>`;
 }).join('')+'</section>').join('\n');}
export const loadChecks=(root=fileURLToPath(new URL('../',import.meta.url)))=>JSON.parse(readFileSync(root+'/content/mastery-checks.json','utf8')).checks;
/** Mastery checks by area and lesson topic; outline topics have none. */
export function masteryRows(map=COURSE,checks=loadChecks()){
 const seen=new Set();
 return '<span id="mastery"></span>'+map.AREAS.filter(a=>a.subtopics.some(s=>s.status==='lesson')).map(a=>`<section class="mastery-area" id="mastery-${a.id}"><h2>${a.title}</h2>`+a.subtopics.filter(s=>s.status==='lesson').map(s=>{
 const mine=checks.filter(i=>i.topic===s.id||s.lessons.some(l=>l.page===i.lesson)).filter(i=>{const key=text(i.label.replace(/<input[^>]*>/g,''));if(seen.has(key))return false;seen.add(key);return true;});
 return `<section id="mastery-${s.id}"><h3>${s.title}</h3>`+mine.map(i=>`<p>${i.label}</p>`).join('')+'</section>';
 }).join('')+'</section>').join('\n');
}
// "On this page" row: generated once per page, right after the study-tools bar,
// inside its own .container so its left edge matches the brand at every width.
// The row lists the page's own in-page links and is emitted only with 2 or more.
export const ROW_OPEN='<!-- on-this-page -->',ROW_CLOSE='<!-- /on-this-page -->';
const NAV=/<nav class="on-this-page"[^>]*>([\s\S]*?)<\/nav>/;
export function onPageLinks(html){
 const m=html.match(NAV);
 return m?[...m[1].matchAll(/<a\b[^>]*href="(#[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(x=>({href:x[1],label:x[2]})):[];
}
export function renderOnPage(links){
 return links.length>=2?`${ROW_OPEN}<div class="container"><nav class="on-this-page" aria-label="On this page">${links.map(l=>`<a href="${l.href}">${l.label}</a>`).join('')}</nav></div>${ROW_CLOSE}`:'';
}
export function placeOnPage(html,page='page'){
 const links=onPageLinks(html);
 let out=html.includes(ROW_OPEN)?html.replace(/\n?<!-- on-this-page -->[\s\S]*?<!-- \/on-this-page -->/,''):html.replace(new RegExp(NAV.source+'\\n?'),'');
 if(out.match(NAV))throw new Error(page+': more than one on-this-page row');
 const row=renderOnPage(links);if(!row)return out;
 const close='<!-- /site-nav -->',at=out.indexOf(close);if(at<0)throw new Error(page+': missing site-nav block');
 return out.slice(0,at+close.length)+'\n'+row+out.slice(at+close.length);
}
/** Problems with a page's row: it must follow the study-tools bar inside a bare .container and hold at least 2 links. */
export function onPageProblems(html,page='page'){
 const rows=[...html.matchAll(/<nav class="on-this-page"/g)];if(!rows.length)return [];
 const problems=[];if(rows.length>1)problems.push(page+': more than one row');
 const block=html.match(/<!-- \/site-nav -->\n<!-- on-this-page --><div class="container"><nav class="on-this-page" aria-label="On this page">([\s\S]*?)<\/nav><\/div><!-- \/on-this-page -->/);
 if(!block)problems.push(page+': row is not a direct child of the header-aligned .container after the study tools');
 else if([...block[1].matchAll(/<a\b/g)].length<2)problems.push(page+': row has fewer than 2 links');
 return problems;
}
/** Every published HTML page under dir, plus the generated non-HTML files, as site path → text. */
export function readSite(dir=SITE){
 const files=new Map(htmlFiles(dir).map(f=>[relative(dir,f).split('\\').join('/'),readFileSync(f,'utf8')]));
 for(const name of ['search-index.json','visualizations/course-plan.js'])if(existsSync(`${dir}/${name}`))files.set(name,readFileSync(`${dir}/${name}`,'utf8'));
 return files;
}
/** Header, on-this-page row, study-guide topics and mastery checks for every HTML page in files (site path → text). */
export function navigationOutput(files,map=COURSE,checks=loadChecks()){const output=new Map();for(const [page,before] of files){
 if(!page.endsWith('.html'))continue;let after=before;
 if(page==='study-guide.html')after=block(after,'study-guide-topics',guideRows(map));if(page==='mastery.html')after=block(after,'mastery-topics',masteryRows(map,checks));
 after=placeOnPage(applyHeader(after,page),page);const problems=onPageProblems(after,page);if(problems.length)throw new Error(problems.join('\n'));output.set(page,after);
 }return output;}
export function updateNavigation(check=false){const stale=[];for(const [page,after] of navigationOutput(readSite())){
 const file=SITE+page;if(readFileSync(file,'utf8')!==after){stale.push(page);if(!check)writeFileSync(file,after);}
 }return stale;}
