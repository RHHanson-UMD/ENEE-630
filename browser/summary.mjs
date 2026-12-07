// Prints one GitHub annotation listing every failed browser test with its first error line,
// so failures are readable from the check run without downloading logs or artifacts.
import {readFileSync,existsSync} from 'node:fs';
const file='test-results/results.json';
if(!existsSync(file)){console.log('no results file');process.exit(0);}
const failed=[];
const visit=suite=>{for(const s of suite.suites??[])visit(s);for(const spec of suite.specs??[])for(const t of spec.tests??[])for(const r of t.results??[])if(r.status==='failed'||r.status==='timedOut')failed.push(spec.title+' :: '+String(r.error?.message??r.status).replace(/\u001b\[[0-9;]*m/g,'').split('\n').filter(Boolean).slice(0,3).join(' / '));};
const report=JSON.parse(readFileSync(file,'utf8'));for(const s of report.suites??[])visit(s);
const st=report.stats??{};
const head=`expected ${st.expected??0}, unexpected ${st.unexpected??0}, skipped ${st.skipped??0}, flaky ${st.flaky??0}`;
const esc=s=>s.replace(/%/g,'%25').replace(/\r/g,'').replace(/\n/g,'%0A');
console.log(`::${failed.length?'error':'notice'} title=Browser smoke tests::${esc(head+(failed.length?'\n'+failed.join('\n'):''))}`);
