// Narrow screens, for every page with SVG figures that content/page-basis.json does not list (those are covered by
// narrow-figures.spec.mjs): at 375 px each visible SVG text label renders at 10 px or more (font size times the SVG's
// on-screen scale, and its box height), no two labels in the same figure overlap, and the page does not overflow
// horizontally. Checked at the default state, at every option of every select in main (the others at their
// defaults) and after each preset button. A figure may keep a minimum width inside a keyboard-focusable horizontal
// scroll region; content inside such a region does not count as page overflow.
// The page list is read from the filesystem, so a new page with figures is covered without editing this file.
import {test,expect} from '@playwright/test';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join,dirname,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const MIN=10,TOL=0.5;
const SITE=fileURLToPath(new URL('../site/',import.meta.url));
const BASIS=new Set(JSON.parse(readFileSync(new URL('../content/page-basis.json',import.meta.url),'utf8')).pages.map(p=>p.page));

/** Every site page whose HTML has an <svg> or creates SVG, or whose own local scripts mention SVG. */
export function figurePages(){
 const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):e.name.endsWith('.html')?[join(d,e.name)]:[]);
 return walk(SITE).filter(f=>{
  const html=readFileSync(f,'utf8');
  if(/<svg|createElementNS/.test(html))return true;
  return [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]).filter(s=>!/^[a-z]+:|^\/\//i.test(s))
   .map(s=>join(dirname(f),s.split(/[?#]/)[0])).some(p=>existsSync(p)&&/createElementNS|<svg|\bsvg\b/i.test(readFileSync(p,'utf8')));
 }).map(f=>relative(SITE,f).split(sep).join('/')).filter(p=>!BASIS.has(p)).sort();
}
const PAGES=figurePages();

const settle=async page=>{await page.waitForLoadState('networkidle');await page.waitForTimeout(200);};

/** Labels below MIN, overlapping label pairs, page overflow and the smallest label size, in the current state. */
const measure=page=>page.evaluate(({MIN,TOL})=>{
 const shown=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||parseFloat(s.opacity)===0)return false;}return e.getClientRects().length>0;};
 const name=svg=>svg.id?`#${svg.id}`:`svg[${[...document.querySelectorAll('svg')].indexOf(svg)}]`;
 let min=Infinity;const small=[],overlaps=[],figs=[];
 for(const svg of [...document.querySelectorAll('main svg')].filter(shown)){
  const labels=[...svg.querySelectorAll('text')].filter(t=>t.textContent.trim()&&shown(t)).map(t=>{
   const m=t.getScreenCTM(),scale=m?Math.hypot(m.a,m.b):1,r=t.getBoundingClientRect();
   return {text:t.textContent.trim().slice(0,24),size:parseFloat(getComputedStyle(t).fontSize)*scale,h:r.height,r:{l:r.left,t:r.top,rt:r.right,b:r.bottom}};
  });
  let fmin=Infinity;
  for(const l of labels){min=Math.min(min,l.size,l.h);fmin=Math.min(fmin,l.size,l.h);if(l.size<MIN-0.05||l.h<MIN-0.05)small.push(`${name(svg)} "${l.text}" ${Math.min(l.size,l.h).toFixed(1)} px`);}
  figs.push({fig:name(svg),min:fmin,w:svg.getBoundingClientRect().width});
  for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i].r,b=labels[j].r;
   if(a.l<b.rt-TOL&&b.l<a.rt-TOL&&a.t<b.b-TOL&&b.t<a.b-TOL)overlaps.push(`${name(svg)} "${labels[i].text}" × "${labels[j].text}"`);}
 }
 const d=document.documentElement;
 return {min:Number.isFinite(min)?min:null,small,overlaps,figs,overflow:d.scrollWidth-d.clientWidth};
},{MIN,TOL});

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

/** Walks one page through its states at 375 px and returns {states, problems, min}. */
async function sweep(page,file){
 await page.setViewportSize({width:375,height:800});
 await page.goto(file);
 await settle(page);
 const problems=[],states=[],figs=new Map();let min=Infinity;
 const check=async state=>{
  const m=await measure(page);states.push(state);
  if(m.min!==null)min=Math.min(min,m.min);
  for(const f of m.figs){const o=figs.get(f.fig)??{min:Infinity,w:f.w,ov:0,ex:''};o.min=Math.min(o.min,f.min);figs.set(f.fig,o);}
  for(const o of m.overlaps){const k=o.split(' ')[0],g=figs.get(k);if(g){g.ov++;if(!g.ex)g.ex=`[${state}] ${o}`;}}
  for(const s of m.small)problems.push(`${file} [${state}] small label ${s}`);
  for(const o of m.overlaps)problems.push(`${file} [${state}] overlap ${o}`);
  if(m.overflow>1)problems.push(`${file} [${state}] page overflows by ${m.overflow} px`);
 };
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
 return {states,problems,min,figs};
}

test('the sweep finds pages with figures',()=>{
 expect(PAGES.length).toBeGreaterThan(0);
});

for(const file of PAGES){
 test(`${file} at 375 px in every select option and preset: SVG labels are at least ${MIN} px, do not overlap, and the page does not overflow`,async({page})=>{
  test.setTimeout(180_000);
  const r=await sweep(page,file);
  const head=r.problems.length?`${file}: ${r.problems.length} problem(s), smallest label ${r.min?.toFixed(1)} px; first: ${r.problems[0].replace(`${file} `,'')}`:'';
  expect(r.problems,head).toEqual([]);
 });
}

// TEMPORARY report for the pull request: the smallest label size per page across all states.
test('sweep report: smallest label per page',async({page})=>{
 test.setTimeout(840_000);
 const lines=[];
 for(const file of PAGES){const r=await sweep(page,file);lines.push(`${file} min=${r.min?.toFixed(1)} states=${r.states.length} problems=${r.problems.length}${r.problems.some(p=>/overflows/.test(p))?' OVERFLOW':''}`);for(const [k,g] of r.figs)if(g.min<MIN-0.05||g.ov)lines.push(`  ${k} w=${Math.round(g.w)} min=${g.min.toFixed(1)} ov=${g.ov} ${g.ex.slice(0,90)}`);}
 const msg=lines.join('\n');
 console.log(`::warning title=sweep report::${msg.replace(/%/g,'%25').replace(/\n/g,'%0A')}`);
 expect(msg,`REPORT\n${msg}`).toBe('');
});
