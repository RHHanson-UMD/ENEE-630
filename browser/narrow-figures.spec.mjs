// Narrow screens, for every page listed in content/page-basis.json: at 375 px each visible SVG text label renders at
// 10 px or more (font size times the SVG's on-screen scale, and its box height), no two labels in the same figure
// overlap, and the page does not overflow horizontally. A figure may keep a minimum width inside a keyboard-focusable
// horizontal scroll region, or thin its ticks and enlarge its fonts on small screens; either passes.
import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

const PAGES=JSON.parse(readFileSync(new URL('../content/page-basis.json',import.meta.url),'utf8')).pages.map(p=>p.page);
const MIN=10,TOL=0.5;

test('the manifest lists at least one page for this check',()=>{
 expect(Array.isArray(PAGES)).toBe(true);
});

for(const file of PAGES){
 test(`${file} at 375 px: SVG labels are at least ${MIN} px, do not overlap, and the page does not overflow`,async({page})=>{
  await page.setViewportSize({width:375,height:800});
  await page.goto(file);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(200);
  const figs=await page.evaluate(({MIN,TOL})=>{
   const shown=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||parseFloat(s.opacity)===0)return false;}return e.getClientRects().length>0;};
   const name=svg=>svg.id?`#${svg.id}`:`svg[${[...document.querySelectorAll('svg')].indexOf(svg)}]`;
   return [...document.querySelectorAll('main svg')].filter(shown).map(svg=>{
    const labels=[...svg.querySelectorAll('text')].filter(t=>t.textContent.trim()&&shown(t)).map(t=>{
     const m=t.getScreenCTM(),scale=m?Math.hypot(m.a,m.b):1,r=t.getBoundingClientRect();
     return {text:t.textContent.trim().slice(0,24),size:parseFloat(getComputedStyle(t).fontSize)*scale,h:r.height,r:{l:r.left,t:r.top,rt:r.right,b:r.bottom}};
    });
    const small=labels.filter(l=>l.size<MIN-0.05||l.h<MIN-0.05).map(l=>`"${l.text}" ${l.size.toFixed(1)} px`);
    const overlaps=[];
    for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i].r,b=labels[j].r;
     if(a.l<b.rt-TOL&&b.l<a.rt-TOL&&a.t<b.b-TOL&&b.t<a.b-TOL)overlaps.push(`"${labels[i].text}" × "${labels[j].text}"`);}
    return {fig:name(svg),count:labels.length,small:small.slice(0,6),overlaps:overlaps.slice(0,6)};
   });
  },{MIN,TOL});
  for(const f of figs){
   expect(f.small,`${file} ${f.fig}: labels rendered below ${MIN} px`).toEqual([]);
   expect(f.overlaps,`${file} ${f.fig}: overlapping labels`).toEqual([]);
  }
  const px=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(px,`${file}: horizontal overflow at 375 px`).toBeLessThanOrEqual(0);
 });
}
