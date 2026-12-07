// Per-figure checks (issue #26): for each interactive figure, one known input must give the expected displayed
// output, computed independently in browser/figures/*.mjs, and the figure's reset must restore the default display.
// A check may list `setup` actions (such as opening a closed <details>) that run before the default display is read.
// Assertions read displayed text, not screenshots.
import {test,expect} from '@playwright/test';
import {readdirSync} from 'node:fs';
import {FIGURES,NO_CONTROLS,NO_RESET} from './figures/index.mjs';

const pages=readdirSync(new URL('../site/visualizations/',import.meta.url)).filter(f=>f.endsWith('.html')).map(f=>`visualizations/${f}`).sort();
const norm=s=>String(s).replace(/\s+/g,' ').trim();

test('every visualization page has figure checks or is listed as having no controls',()=>{
 expect(pages.filter(p=>!(p in FIGURES)&&!(p in NO_CONTROLS)),'pages without figure checks').toEqual([]);
 expect([...Object.keys(FIGURES),...Object.keys(NO_CONTROLS)].filter(p=>!pages.includes(p)),'checks for pages that no longer exist').toEqual([]);
 expect(Object.keys(FIGURES).filter(p=>FIGURES[p].some(c=>!c.reset)).sort(),'pages whose checks skip reset must be listed in NO_RESET').toEqual([...NO_RESET].sort());
});

/** Runs one action: click (optionally several times), fill, select, check/uncheck, press, or set a range value. */
async function act(page,a){
 if(a.click){for(let i=0;i<(a.times??1);i++)await page.locator(a.click).first().click();}
 else if(a.fill){const l=page.locator(a.fill).first();await l.fill(String(a.value));await l.dispatchEvent('change');}
 else if(a.select)await page.locator(a.select).first().selectOption(String(a.value));
 else if(a.check)await page.locator(a.check).first().setChecked(a.value??true);
 else if(a.press)await page.locator(a.press).first().press(a.key);
 else if(a.range)await page.locator(a.range).first().evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},a.value);
 else throw new Error(`unknown action ${JSON.stringify(a)}`);
}

/** Readouts that do not match: a string must equal the normalised text, a RegExp must match it, and a function
 *  must return true for it. */
function mismatches(seen,want){
 return Object.entries(want).filter(([sel,m])=>{
  const t=seen[sel]??'';
  return typeof m==='string'?t!==norm(m):m instanceof RegExp?!m.test(t):m(t)!==true;
 }).map(([sel])=>`${sel}: ${JSON.stringify(seen[sel])}`);
}

for(const [file,checks] of Object.entries(FIGURES))for(const c of checks){
 test(`${file}: ${c.name}`,async({page})=>{
  await page.goto(file);
  await page.waitForLoadState('networkidle');
  const sels=[...new Set([...c.readouts,...Object.keys(c.expect)])];
  const read=async()=>Object.fromEntries(await Promise.all(sels.map(async s=>[s,norm(await page.locator(s).first().innerText())])));
  for(const a of c.setup??[])await act(page,a); // e.g. open a closed <details> so its readouts are visible
  const before=await read();
  expect(Object.values(before).some(t=>t!==''),`${file}: ${c.name}: at least one readout must be visible at load (empty: ${Object.keys(before).filter(k=>!before[k]).join(', ')})`).toBe(true);
  for(const a of c.input)await act(page,a);
  await expect.poll(async()=>mismatches(await read(),c.expect),{message:`${file}: ${c.name}: displayed output after the input`,timeout:5000}).toEqual([]);
  if(c.reset){
   for(const a of c.reset)await act(page,a);
   await expect.poll(read,{message:`${file}: ${c.name}: reset restores the default display`,timeout:5000}).toEqual(before);
  }
 });
}
