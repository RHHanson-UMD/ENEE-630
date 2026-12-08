// Desktop, for every site page with SVG figures: at 1280 px no two visible SVG text labels in the same figure overlap
// (any overlap area counts; edges that only touch pass), and every visible label renders at 10 px or more (font size
// times the SVG's on-screen scale, and its box height) unless its figure is in SMALL_OK. Checked at the default state, at every option of
// every select in main (the others at their defaults), after each preset button, and at each stepper's final state.
// The page list is read from the filesystem, so a new page with figures is covered without editing this file.
import {test,expect} from '@playwright/test';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join,dirname,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const TOL=0,MIN=10;
/** Figures allowed to render labels below MIN at 1280 px because they must shrink to fit their column. Key: "page #svg-id";
 *  each entry gives its rendered size and the reason. Empty: every figure meets MIN. */
const SMALL_OK=new Map([]);
const SITE=fileURLToPath(new URL('../site/',import.meta.url));

/** Every site page whose HTML has an <svg> or creates SVG, or whose own local scripts mention SVG. */
export function figurePages(){
 const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):e.name.endsWith('.html')?[join(d,e.name)]:[]);
 return walk(SITE).filter(f=>{
  const html=readFileSync(f,'utf8');
  if(/<svg|createElementNS/.test(html))return true;
  return [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]).filter(s=>!/^[a-z]+:|^\/\//i.test(s))
   .map(s=>join(dirname(f),s.split(/[?#]/)[0])).some(p=>existsSync(p)&&/createElementNS|<svg|\bsvg\b/i.test(readFileSync(p,'utf8')));
 }).map(f=>relative(SITE,f).split(sep).join('/')).sort();
}
const PAGES=figurePages();

const settle=async page=>{await page.waitForLoadState('networkidle');await page.waitForTimeout(200);};

/** Overlapping label pairs and labels below MIN in the current state. */
const measure=page=>page.evaluate(({TOL,MIN})=>{
 const shown=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||parseFloat(s.opacity)===0)return false;}return e.getClientRects().length>0;};
 const name=svg=>svg.id?`#${svg.id}`:`svg[${[...document.querySelectorAll('svg')].indexOf(svg)}]`;
 const overlaps=[],small=[];let min=Infinity;
 for(const svg of [...document.querySelectorAll('main svg')].filter(shown)){
  const labels=[...svg.querySelectorAll('text')].filter(t=>t.textContent.trim()&&shown(t)).map(t=>{const r=t.getBoundingClientRect();
   const m=t.getScreenCTM(),size=parseFloat(getComputedStyle(t).fontSize)*(m?Math.hypot(m.a,m.b):1);
   return {text:t.textContent.trim().slice(0,24),size:Math.min(size,r.height),r:{l:r.left,t:r.top,rt:r.right,b:r.bottom}};});
  for(const l of labels){min=Math.min(min,l.size);if(l.size<MIN-0.05)small.push({fig:name(svg),text:l.text,size:l.size});}
  for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i].r,b=labels[j].r;
   if(a.l<b.rt-TOL&&b.l<a.rt-TOL&&a.t<b.b-TOL&&b.t<a.b-TOL)overlaps.push(`${name(svg)} "${labels[i].text}" × "${labels[j].text}"`);}
 }
 return {overlaps,small,min};
},{TOL,MIN});

/** Preset buttons: a data-*preset* attribute, a preset/presets class on the button or its group, a group labelled
 *  as presets or examples, a "Presets" fieldset, or a button after a "Presets:"/"Examples:" label in the same row. */
const markPresets=page=>page.evaluate(()=>{
 const isLabel=e=>/preset-label/.test(e.className||'')||/^(presets|examples)\s*:?$/i.test(e.textContent.trim());
 const out=[];
 [...document.querySelectorAll('main button')].forEach(b=>{
  const attr=[...b.attributes].some(a=>/^data-.*preset/.test(a.name));
  const cls=/(^|\s)presets?(\s|$)|preset/.test(b.className||'')||!!b.closest('.preset, .presets, [class*="-presets"], [class*="preset-row"]');
  const grp=b.closest('[role="group"]'),grpL=grp&&/preset|example/i.test(grp.getAttribute('aria-label')||'');
  const fs=b.closest('fieldset'),fsL=fs&&/preset/i.test(fs.querySelector('legend')?.textContent||'');
  let after=false;for(let s=b.previousElementSibling;s;s=s.previousElementSibling)if(isLabel(s)){after=true;break;}
  if(attr||cls||grpL||fsL||after){b.dataset.sweepPreset=String(out.length);out.push(b.textContent.trim().slice(0,40));}
 });
 return out;
});

/** Visible, enabled selects in main: id or index, default value and option values with their labels. */
const selects=page=>page.evaluate(()=>[...document.querySelectorAll('main select')].map((s,i)=>{s.dataset.sweepSelect=String(i);
 return {i,name:s.id||`select[${i}]`,usable:!s.disabled&&s.getClientRects().length>0,def:s.value,options:[...s.options].filter(o=>!o.disabled).map(o=>({v:o.value,t:o.textContent.trim().slice(0,32)}))};}));
const choose=(page,i,v)=>page.evaluate(({i,v})=>{const s=document.querySelector(`[data-sweep-select="${i}"]`);s.value=v;
 s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));},{i,v});

/** Steppers: Next/Step buttons (by id or label), clicked until disabled or hidden (at most 80 times); and stage
 *  groups (role="group" labelled as a stage or step), whose last button is the final state. */
const markSteppers=page=>page.evaluate(()=>{
 const out=[];
 [...document.querySelectorAll('main button')].forEach(b=>{
  const id=b.id||'',txt=b.textContent.trim();
  const next=/(^|-)next($|-)|^step$|-step-next$/.test(id)||/^(next\b|step\b)/i.test(txt);
  const grp=b.closest('[role="group"]'),stage=grp&&/stage|step/i.test(grp.getAttribute('aria-label')||'')&&[...grp.querySelectorAll('button')].pop()===b;
  if(next||stage){b.dataset.sweepStep=String(out.length);out.push({label:txt.slice(0,40),repeat:!!next&&!stage});}
 });
 return out;
});

/** Walks one page through its states at 375 px and returns {states, problems, min}. */
async function sweep(page,file){
 await page.setViewportSize({width:1280,height:900});
 await page.goto(file);
 await settle(page);
 const problems=[],states=[];let min=Infinity;
 const check=async state=>{const m=await measure(page);states.push(state);min=Math.min(min,m.min);for(const o of m.overlaps)problems.push(`${file} [${state}] overlap ${o}`);
  for(const l of m.small){if(!SMALL_OK.has(`${file} ${l.fig}`))problems.push(`${file} [${state}] small label ${l.fig} "${l.text}" ${l.size.toFixed(1)} px`);}};
 await check('default');
 for(const s of await selects(page)){
  if(!s.usable)continue;
  for(const o of s.options){if(o.v===s.def)continue;await choose(page,s.i,o.v);await settle(page);await check(`select ${s.name}=${o.t}`);}
  await choose(page,s.i,s.def);await settle(page);
 }
 const presets=await markPresets(page);
 for(let i=0;i<presets.length;i++){
  const b=page.locator(`[data-sweep-preset="${i}"]`);
  if(!(await b.isVisible())||!(await b.isEnabled()))continue;
  await b.click();await settle(page);await check(`preset ${presets[i]}`);
 }
 const steppers=await markSteppers(page);
 for(let i=0;i<steppers.length;i++){
  const b=page.locator(`[data-sweep-step="${i}"]`);
  let n=0;
  while(n<(steppers[i].repeat?80:1)&&(await b.isVisible())&&(await b.isEnabled())){await b.click();n++;}
  if(!n)continue;
  await settle(page);await check(`stepper ${steppers[i].label} final`);
 }
 return {states,problems,min};
}

test('the desktop sweep finds pages with figures',()=>{
 expect(PAGES.length).toBeGreaterThan(0);
});

for(const file of PAGES){
 test(`${file} at 1280 px in every select option, preset and final stepper state: SVG labels do not overlap and are at least ${MIN} px`,async({page})=>{
  test.setTimeout(240_000);
  const r=await sweep(page,file);
  const head=r.problems.length?`${file}: ${r.problems.length} problem(s) at 1280 px; first: ${r.problems[0].replace(`${file} `,'')}`:'';
  expect(r.problems,head).toEqual([]);
 });
}

// TEMPORARY report for the pull request: smallest label per figure below MIN at 1280 px, and overlaps.
test('desktop size report',async({page})=>{
 test.setTimeout(840_000);
 const lines=[];
 for(const file of PAGES){const r=await sweep(page,file);const figs=new Map();let ov=0;
  for(const p of r.problems){const m=p.match(/small label (\S+) "(.*)" ([\d.]+) px$/);if(!m){ov++;continue;}const v=+m[3],o=figs.get(m[1]);if(!o||v<o.v)figs.set(m[1],{v,t:m[2]});}
  const min=Math.min(...[...figs.values()].map(o=>o.v));
  lines.push(`${file.replace('visualizations/','')} smallest=${r.min.toFixed(1)} states=${r.states.length}${figs.size?` below=${min.toFixed(1)}`:''}${ov?` overlaps=${ov}`:''}`);
  for(const [k,o] of figs)lines.push(`  ${k} ${o.v.toFixed(1)} "${o.t}"`);}
 const esc=t=>t.replace(/%/g,'%25').replace(/\n/g,'%0A');
 let cur='';const chunks=[];for(const l of lines){if((cur+l).length>3800){chunks.push(cur);cur='';}cur+=l+'\n';}if(cur)chunks.push(cur);
 chunks.slice(0,9).forEach((c,i)=>console.log(`::warning title=desktop size report ${i+1}/${chunks.length}::${esc(c)}`));
 expect(lines.join('\n'),'REPORT').toBe('');
});
