import {readFileSync,writeFileSync} from 'node:fs';import {relative} from 'node:path';import {fileURLToPath} from 'node:url';
import {SEQUENCE} from '../site/visualizations/course-sequence.js';import {htmlFiles,text,escape,block} from './build-navigation.mjs';
const SITE=fileURLToPath(new URL('../site/',import.meta.url));
export function externalSources(html){
 const body=html.replace(/<header\b[\s\S]*?<\/header>|<footer\b[\s\S]*?<\/footer>|<nav\b[\s\S]*?<\/nav>|<script\b[\s\S]*?<\/script>/gi,'');
 return [...body.matchAll(/<a\b[^>]*href="(https?:\/\/[^\"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m=>({url:m[1].replaceAll('&amp;','&'),title:text(m[2])})).filter(s=>!/^https:\/\/(?:github.com\/RHHanson-UMD\/|academiccatalog\.umd\.edu\/|app\.testudo\.umd\.edu\/)/.test(s.url)&&!/^https:\/\/rhhanson-umd.github.io\/(?:$|open-library.html$|resources.html$)/.test(s.url));
}
export function resourceGroups(){
 const registry=JSON.parse(readFileSync(new URL('../content/open-sources.json',import.meta.url),'utf8')).sources;const by=new Map();
 for(const s of registry){if(!s.url.startsWith('https://')||!s.title||!s.license||by.has(s.url))throw new Error('Invalid source record');if(/&(?:[a-z]+|#\d+);/i.test(s.title+s.license))throw new Error(`open-sources.json stores plain text; decode the entity in: ${s.title}`);by.set(s.url,s);}
 const order=SEQUENCE.map(l=>`visualizations/${l.page}.html`);return htmlFiles().map(file=>({file,page:relative(SITE,file)})).filter(p=>p.page!=='resources.html'&&!/http-equiv="refresh"/i.test(readFileSync(p.file,'utf8'))).sort((a,b)=>(order.includes(a.page)?order.indexOf(a.page):100)-(order.includes(b.page)?order.indexOf(b.page):100)||a.page.localeCompare(b.page)).flatMap(({file,page})=>{
 const html=readFileSync(file,'utf8');const urls=[...new Set(externalSources(html).map(s=>s.url))];if(!urls.length)return [];
 for(const url of urls)if(!by.has(url))throw new Error(`${page}: missing open-sources.json entry: ${url}`);
 return [{page,title:decode(text(html.match(/<title>([\s\S]*?)<\/title>/)?.[1]||page)).replace(/ \| ENEE 630 Learning Lab$/,''),sources:urls.map(u=>by.get(u))}];});
}
/** Page titles are HTML source; decode their entities so escape() writes each one exactly once. */
const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(m,e)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[e]));
export function buildResources(check=false){const file=new URL('../site/resources.html',import.meta.url),before=readFileSync(file,'utf8');const body=resourceGroups().map(g=>`<section class="resource-group"><h3><a href="./${g.page}">${escape(g.title)}</a></h3><ul>`+g.sources.map(s=>`<li><a href="${escape(s.url)}">${escape(s.title)}</a><p class="source-url">${escape(s.url)}</p><p>Licence: ${escape(s.license)}</p></li>`).join('')+'</ul></section>').join('\n');const after=block(before,'open-sources',body);if(before===after)return [];if(!check)writeFileSync(file,after);return ['resources.html'];}
