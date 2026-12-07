import {test,expect} from '@playwright/test';
test('DIAG levinson 375',async({page})=>{
 await page.setViewportSize({width:375,height:900});await page.goto('visualizations/levinson-durbin.html');await page.waitForLoadState('networkidle');
 const d=await page.evaluate(()=>{const w=document.documentElement.clientWidth;
  const clipped=e=>{for(let p=e.parentElement;p;p=p.parentElement){const o=getComputedStyle(p).overflowX;if(o!=='visible'&&p!==document.documentElement&&p!==document.body)return true;}return false;};
  const name=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+[...e.classList].slice(0,3).map(c=>'.'+c).join('');
  const all=[...document.body.querySelectorAll('*')].filter(e=>e.getClientRects().length&&!clipped(e)).map(e=>({n:name(e),r:e.getBoundingClientRect().right,l:e.getBoundingClientRect().left,w:e.scrollWidth,cw:e.clientWidth}));
  return {w,sw:document.documentElement.scrollWidth,bodySW:document.body.scrollWidth,wide:all.filter(x=>x.r>w+0.01||x.l<-0.01).slice(0,15).map(x=>`${x.n} l=${x.l.toFixed(2)} r=${x.r.toFixed(2)}`)};});
 expect(JSON.stringify(d,null,1)).toBe('DIAG');
});
