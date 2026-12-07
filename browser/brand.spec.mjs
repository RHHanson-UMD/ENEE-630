// Header brand on every page: the "RHH." mark links to the Learning Lab home site, the course label links to this
// course's home, and the Primary nav has an "All courses" link to the home site. At 375 px the header fits the screen.
import {test,expect} from '@playwright/test';
import {readdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SITE} from './site.config.mjs';

const HOME='https://rhhanson-umd.github.io/';
const root=fileURLToPath(new URL('../site/',import.meta.url));
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith('.html')?[path.join(dir,e.name)]:[]);
const PAGES=walk(root).map(f=>path.relative(root,f).split(path.sep).join('/'))
 .filter(f=>!/http-equiv="refresh"/i.test(readFileSync(path.join(root,f),'utf8'))).sort();

for(const file of PAGES){
 test(`brand: ${file} links the RHH. mark to the home site and the label to the course home`,async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto(file);
  const mark=page.locator('.site-header .brand-mark');
  await expect(mark,`${file}: one header mark`).toHaveCount(1);
  expect((await mark.innerText()).replace(/\s+/g,''),`${file}: mark text`).toBe('RHH.');
  await expect(mark,`${file}: mark target`).toHaveAttribute('href',HOME);
  await expect(mark,`${file}: mark name`).toHaveAttribute('aria-label','RHH. Learning Lab home: all courses');
  const label=page.locator('.site-header .brand-label');
  const target=new URL(await label.getAttribute('href'),page.url()).pathname;
  expect([SITE.base,SITE.base+'index.html'],`${file}: course label target`).toContain(target);
  const all=page.locator('.site-header nav[aria-label="Primary"] a',{hasText:'All courses'});
  await expect(all,`${file}: All courses in the Primary nav`).toHaveAttribute('href',HOME);
 });
 test(`brand: ${file} header fits at 375 px with every Primary link shown`,async({page})=>{
  await page.setViewportSize({width:375,height:800});
  await page.goto(file);
  const out=await page.evaluate(()=>{const w=document.documentElement.clientWidth;
   return [...document.querySelectorAll('.site-header *')].filter(e=>e.getClientRects().length&&(e.getBoundingClientRect().right>w+0.5||e.getBoundingClientRect().left<-0.5))
    .slice(0,4).map(e=>`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} ${Math.round(e.getBoundingClientRect().left)}–${Math.round(e.getBoundingClientRect().right)}`);});
  expect(out,`${file}: header elements outside the 375 px screen`).toEqual([]);
  // Every Primary nav link stays visible on a phone; the shared header wraps the nav onto its own row instead.
  const hidden=await page.locator('.site-header nav[aria-label="Primary"] a').evaluateAll(as=>as.filter(a=>getComputedStyle(a).display==='none'||getComputedStyle(a).visibility==='hidden'||!a.getClientRects().length).map(a=>a.textContent.trim()));
  expect(hidden,`${file}: Primary nav links hidden at 375 px`).toEqual([]);
 });
}
