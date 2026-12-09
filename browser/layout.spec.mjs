// Page layout (one 1180 px column): at 1280 px the header brand, the study-tools bar, the on-this-page row and the
// main content share one left edge (within 1 px), lesson and study pages use the header's full column, and prose
// lines stay near 75 characters. At 375 px nothing overflows horizontally. Runs on the home page, the study guide,
// every lesson and every outline page.
import {test,expect} from '@playwright/test';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {SITE} from './site.config.mjs';

const site=new URL('../site/',import.meta.url);
const lessons=existsSync(new URL('visualizations/',site))
 ?readdirSync(new URL('visualizations/',site)).filter(f=>f.endsWith('.html')).map(f=>`visualizations/${f}`).sort():[];
// Generated outline pages (site/topics/, from content/course-plan.json) get the same checks; redirect stubs are skipped.
const outlines=existsSync(new URL('topics/',site))
 ?readdirSync(new URL('topics/',site)).filter(f=>f.endsWith('.html')&&!/http-equiv="refresh"/i.test(readFileSync(new URL(`topics/${f}`,site),'utf8'))).map(f=>`topics/${f}`).sort():[];
const PAGES=['index.html',...['study-guide.html'].filter(p=>existsSync(new URL(p,site))),...lessons,...outlines];

/** Content-box left edges, the main column's content width, the header column's width, and prose lines wider than
 *  76 characters of their own font. On the home page main is full-bleed, so its first .container stands for it. */
const measure=page=>page.evaluate(()=>{
 const box=e=>{if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect(),cs=getComputedStyle(e);
  const l=r.left+parseFloat(cs.borderLeftWidth)+parseFloat(cs.paddingLeft);
  return {left:l,width:r.right-parseFloat(cs.borderRightWidth)-parseFloat(cs.paddingRight)-l};};
 const main=document.querySelector('main'),full=document.documentElement.clientWidth;
 const col=main&&main.getBoundingClientRect().width>=full-1?main.querySelector('.container'):main;
 const row=document.querySelector('.site-header .nav-row');
 const ctx=document.createElement('canvas').getContext('2d');
 const wide=[...(main?.querySelectorAll('p, li')??[])].filter(e=>e.getClientRects().length&&e.textContent.trim().length>80&&!e.closest('table, svg, nav, .on-this-page')).filter(e=>{
  ctx.font=getComputedStyle(e).font;return e.getBoundingClientRect().width>76*ctx.measureText('0').width;
 }).slice(0,3).map(e=>`${e.tagName.toLowerCase()} "${e.textContent.trim().slice(0,40)}…" ${Math.round(e.getBoundingClientRect().width)} px`);
 return {brand:box(document.querySelector('.site-header .brand'))?.left??null,studyTools:box(document.querySelector('.study-tools'))?.left??null,
  onThisPage:box(document.querySelector('.on-this-page'))?.left??null,main:box(col)?.left??null,mainWidth:box(col)?.width??null,
  header:box(row)?.width??null,wide};
});

for(const file of PAGES){
 test(`layout: ${file} at 1280 px shares the header's left edge and column`,async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto(file);
  const m=await measure(page);
  expect(m.brand,`${file}: header brand`).not.toBeNull();
  expect(m.main,`${file}: main content`).not.toBeNull();
  const edges={studyTools:m.studyTools,onThisPage:m.onThisPage,main:m.main};
  const off=Object.entries(edges).filter(([,v])=>v!==null&&Math.abs(v-m.brand)>1).map(([k,v])=>`${k} at ${v.toFixed(1)}`);
  expect(off,`${file}: left edges off the brand at ${m.brand.toFixed(1)} px`).toEqual([]);
  if(file!=='index.html')expect(Math.abs(m.mainWidth-m.header),`${file}: main column ${m.mainWidth.toFixed(1)} px vs header ${m.header.toFixed(1)} px`).toBeLessThanOrEqual(1);
  expect(m.wide,`${file}: prose lines wider than about 75 characters`).toEqual([]);
 });
 test(`layout: ${file} at 375 px has no horizontal overflow`,async({page})=>{
  await page.setViewportSize({width:375,height:800});
  await page.goto(file);
  const px=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  // A page listed in SITE.known.overflow is a known defect, checked by the smoke tests.
  if(!(SITE.known?.overflow?.[file]??[]).includes('375'))expect(px,`${file}: horizontal overflow at 375 px`).toBeLessThanOrEqual(0);
 });
}
