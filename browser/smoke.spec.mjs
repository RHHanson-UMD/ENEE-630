// Real-browser smoke tests for every page in site/: loading, layout, keyboard, theme,
// accessibility (axe, serious and critical) and one interaction per interactive lesson.
// Pages are discovered from site/, so new pages are tested without registration.
import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SITE} from './site.config.mjs';

const root=fileURLToPath(new URL('../site/',import.meta.url));
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith('.html')?[path.join(dir,e.name)]:[]);
const isRedirect=file=>/http-equiv="refresh"/i.test(readFileSync(path.join(root,file),'utf8'));
const PAGES=walk(root).map(f=>path.relative(root,f).split(path.sep).join('/')).filter(f=>!isRedirect(f)).sort();
const LESSONS=PAGES.filter(p=>p.startsWith('visualizations/'));
const known=(kind,page)=>[...(SITE.known?.[kind]?.[page]??[])].sort();

/** Open a page and collect console errors, page errors and failed or 4xx/5xx local requests. */
async function open(page,baseURL,file,width){
 const origin=new URL(baseURL).origin,problems=[];
 page.on('console',m=>{if(m.type()==='error')problems.push('console error: '+m.text());});
 page.on('pageerror',e=>problems.push('page error: '+e.message));
 page.on('requestfailed',r=>{if(r.url().startsWith(origin))problems.push('request failed: '+r.url()+' '+(r.failure()?.errorText??''));});
 page.on('response',r=>{if(r.url().startsWith(origin)&&r.status()>=400)problems.push(`HTTP ${r.status()}: ${r.url()}`);});
 await page.setViewportSize({width,height:900});
 await page.goto(file,{waitUntil:'load'});
 await page.waitForLoadState('networkidle');
 return problems;
}
// Horizontal overflow in px, plus the outermost elements whose right edge passes the viewport so a
// failure names what to fix.
const overflow=page=>page.evaluate(()=>{
 const root=document.documentElement,w=root.clientWidth,px=root.scrollWidth-w;if(px<=0)return {px,culprits:[]};
 const name=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+[...e.classList].slice(0,2).map(c=>'.'+c).join('');
 // Content inside a box that scrolls or clips horizontally cannot widen the page, so it is never a culprit. Any
 // overshoot counts, even half a pixel: scrollWidth rounds it up to a whole pixel of overflow.
 const clipped=e=>{for(let a=e.parentElement;a&&a!==document.body;a=a.parentElement)if(/^(auto|scroll|hidden|clip)$/.test(getComputedStyle(a).overflowX))return true;return false;};
 const wide=[...document.body.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>w+0.01&&getComputedStyle(e).position!=='fixed'&&!clipped(e));
 const outer=wide.filter(e=>!wide.includes(e.parentElement));
 return {px,culprits:outer.slice(0,5).map(e=>`${name(e)} (right ${Math.round(e.getBoundingClientRect().right)})`)};
});

test('overflow helper names what widens the page, not content inside a scroll box',async({page})=>{
 await page.setViewportSize({width:375,height:600});
 await page.setContent('<!doctype html><html><body style="margin:0"><div style="overflow-x:auto;width:300px"><table id="scrolled" style="width:900px"><tr><td>wide</td></tr></table></div><p id="edge" style="width:375.5px;margin:0">half a pixel too wide</p></body></html>');
 const result=await overflow(page);
 expect(result.px,'page overflow').toBe(1);
 expect(result.culprits,'culprits').toEqual(['p#edge (right 376)']);
});

for(const file of PAGES){
 test(`${file} at 1280 px: loads cleanly, no overflow, aligned, accessible`,async({page,baseURL})=>{
  const problems=await open(page,baseURL,file,1280);
  expect(problems,`${file}: console errors or failed local requests`).toEqual([]);
  const wide1280=await overflow(page);
  expect(wide1280.px>0,`${file}: horizontal overflow of ${wide1280.px} px at 1280: ${wide1280.culprits.join(', ')}`).toBe(known('overflow',file).includes('1280'));

  // Left edges at 1280 px: brand, study-tools bar, on-this-page row and the main content must
  // line up within 1 px. The main content's edge is the outermost visible box (border, background
  // or shadow) inside main that holds the page's first heading, ignoring full-width bands; with
  // no such box it is the heading itself.
  const edges=await page.evaluate(()=>{
   const left=sel=>{const e=document.querySelector(sel);return e&&e.getClientRects().length?e.getBoundingClientRect().left:null;};
   const contentLeft=()=>{
    const h=document.querySelector('main h1');if(!h||!h.getClientRects().length)return null;
    const main=h.closest('main'),full=document.documentElement.clientWidth-1;let edge=h.getBoundingClientRect().left;
    for(let el=h.parentElement;el&&el!==main;el=el.parentElement){
     const cs=getComputedStyle(el),r=el.getBoundingClientRect();
     const boxed=(parseFloat(cs.borderLeftWidth)>0&&cs.borderLeftStyle!=='none')||!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor)||cs.boxShadow!=='none';
     if(boxed&&r.width<full)edge=r.left;
    }
    return edge;
   };
   return {brand:left('.site-header .brand'),studyTools:left('.study-tools a'),onThisPage:left('.on-this-page a'),main:contentLeft()};
  });
  expect(edges.brand,`${file}: header brand`).not.toBeNull();
  const off=Object.entries(edges).filter(([k,v])=>k!=='brand'&&v!==null&&Math.abs(v-edges.brand)>1).map(([k])=>k).sort();
  expect(off,`${file}: left edges not aligned with the brand at ${edges.brand}px: ${JSON.stringify(edges)}`).toEqual(known('align',file));

  const rowLinks=await page.locator('.on-this-page a').count();
  if(await page.locator('.on-this-page').count())expect(rowLinks,`${file}: on-this-page row links`).toBeGreaterThanOrEqual(2);

  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  const serious=result.violations.filter(v=>v.impact==='serious'||v.impact==='critical');
  const detail=serious.map(v=>`${v.id} (${v.impact}): ${v.nodes.slice(0,3).map(n=>n.target.join(' ')).join(' | ')}`).join('\n');
  expect(serious.map(v=>v.id).sort(),`${file}: axe serious/critical violations\n${detail}`).toEqual(known('axe',file));
 });

 test(`${file} at 375 px: loads cleanly, no horizontal overflow`,async({page,baseURL})=>{
  const problems=await open(page,baseURL,file,375);
  expect(problems,`${file}: console errors or failed local requests`).toEqual([]);
  const wide375=await overflow(page);
  expect(wide375.px>0,`${file}: horizontal overflow of ${wide375.px} px at 375: ${wide375.culprits.join(', ')}`).toBe(known('overflow',file).includes('375'));
 });
}

test('theme toggle switches the theme, and the choice persists across reloads and pages',async({page})=>{
 await page.goto('index.html');
 const html=page.locator('html'),before=await html.getAttribute('data-theme');
 await page.locator('#theme-toggle').click();
 const after=await html.getAttribute('data-theme');
 expect(after).not.toBe(before);
 await page.reload();
 await expect(html).toHaveAttribute('data-theme',after);
 if(LESSONS.length){await page.goto(LESSONS[0]);await expect(html).toHaveAttribute('data-theme',after);}
});

for(const file of ['index.html',LESSONS[0]].filter(Boolean)){
 test(`${file}: Tab reaches the skip link and the primary navigation with visible focus`,async({page})=>{
  await page.goto(file);
  await page.keyboard.press('Tab');
  if(await page.locator('.skip-link').count())expect(await page.evaluate(()=>document.activeElement?.classList.contains('skip-link'))).toBe(true);
  let inNav=false;
  for(let i=0;i<30&&!inNav;i++){await page.keyboard.press('Tab');inNav=await page.evaluate(()=>!!document.activeElement?.closest('.site-nav'));}
  expect(inNav,'Tab never reached .site-nav').toBe(true);
  const focus=await page.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e);return {visible:e.matches(':focus-visible'),outline:s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0,shadow:s.boxShadow!=='none'};});
  expect(focus.visible&&(focus.outline||focus.shadow),`focus indicator: ${JSON.stringify(focus)}`).toBe(true);
 });
}

// One interaction per interactive lesson: change a slider, number, select or button in main
// and require a visible change (text, outputs, SVG or canvas), with no new errors.
const CONTROLS='main input[type=range]:visible, main input[type=number]:visible, main select:visible, main button:visible:not([disabled])';
for(const file of LESSONS){
 test(`${file}: one interaction changes what is shown`,async({page,baseURL})=>{
  const problems=await open(page,baseURL,file,1280);
  const controls=page.locator(CONTROLS);
  const count=await controls.count();
  test.skip(count===0,'no interactive controls on this page');
  const snapshot=()=>page.evaluate(()=>{
   const m=document.querySelector('main')??document.body;let s=m.innerText;
   for(const e of m.querySelectorAll('output,[aria-live]'))s+='|'+e.textContent;
   for(const e of m.querySelectorAll('svg'))s+='|'+e.innerHTML;
   for(const c of m.querySelectorAll('canvas')){try{s+='|'+c.toDataURL();}catch{}}
   let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h+':'+s.length;
  });
  const tried=[];
  for(let i=0;i<Math.min(count,8);i++){
   const c=controls.nth(i),before=await snapshot();
   const kind=await c.evaluate(e=>e.tagName==='INPUT'?e.type:e.tagName.toLowerCase());
   tried.push(kind+' '+(await c.getAttribute('id')??await c.textContent()??'').trim().slice(0,30));
   if(kind==='range'||kind==='number')await c.evaluate(e=>{const lo=e.min===''?0:+e.min,hi=e.max===''?(+e.value||0)+10:+e.max;const v=+e.value===hi?lo:hi;e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
   else if(kind==='select'){const n=await c.locator('option').count();if(n<2)continue;const cur=await c.evaluate(e=>e.selectedIndex);await c.selectOption({index:(cur+1)%n});}
   else await c.click();
   const changed=await expect.poll(snapshot,{timeout:2000}).not.toBe(before).then(()=>true,()=>false);
   if(changed){expect(problems,`${file}: errors during the interaction`).toEqual([]);return;}
  }
  throw new Error(`${file}: no control changed what is shown; tried ${tried.join('; ')}`);
 });
}
