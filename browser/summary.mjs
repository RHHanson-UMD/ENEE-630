// Prints GitHub annotations listing every failed browser test, grouped by rule with the page and
// key detail, so failures are readable from the check run without downloading logs or artifacts.
import {readFileSync,existsSync} from 'node:fs';
const file='test-results/results.json';
if(!existsSync(file)){console.log('no results file');process.exit(0);}
const report=JSON.parse(readFileSync(file,'utf8')),failed=[];
const visit=suite=>{for(const s of suite.suites??[])visit(s);for(const spec of suite.specs??[])for(const t of spec.tests??[])for(const r of t.results??[])if(r.status==='failed'||r.status==='timedOut')failed.push({title:spec.title,error:String(r.error?.message??r.status).replace(/\u001b\[[0-9;]*m/g,'')});};
for(const s of report.suites??[])visit(s);
const rule=e=>/left edges/.test(e)?'alignment':/axe/.test(e)?'axe':/overflow/.test(e)?'overflow':/console errors|failed local/.test(e)?'errors':/no control changed/.test(e)?'interaction':/theme|data-theme/.test(e)?'theme':/Tab|focus/.test(e)?'keyboard':'other';
const detail=(r,e)=>{const first=e.split('\n')[0];if(r==='alignment')return (first.match(/\{.*\}/)??[''])[0];if(r==='overflow')return first.replace(/^.*?: /,'');if(r==='axe')return e.split('\n').slice(1).filter(l=>/\(serious\)|\(critical\)/.test(l)).map(l=>l.split(':')[0]).join(', ');return first.slice(0,200);};
const groups=new Map();
for(const f of failed){const r=rule(f.error);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(`${f.title.split(' ')[0]} ${detail(r,f.error)}`.replace(/"/g,''));}
const st=report.stats??{},head=`expected ${st.expected??0}, unexpected ${st.unexpected??0}, skipped ${st.skipped??0}, flaky ${st.flaky??0}`;
const lines=[head,...[...groups].flatMap(([r,items])=>[`[${r}] ${items.length}`,...items.map(i=>'  '+i)])];
const esc=s=>s.replace(/%/g,'%25').replace(/\r/g,'').replace(/\n/g,'%0A');
const chunks=[];let cur='';for(const l of lines){if((cur+l).length>3500){chunks.push(cur);cur='';}cur+=l+'\n';}if(cur)chunks.push(cur);
chunks.slice(0,9).forEach((c,i)=>console.log(`::${failed.length?'error':'notice'} title=Browser smoke tests ${i+1}/${Math.min(chunks.length,9)}::${esc(c)}`));
