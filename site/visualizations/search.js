import {rankIndexes,loadIndexes,escapeHtml as e} from './search-engine.js';
export async function start(fetchJson=async url=>{const response=await fetch(url);if(!response.ok)throw new Error(response.status);return response.json();}){
 const q=document.getElementById('sr-q'),scope=document.getElementById('sr-scope'),count=document.getElementById('sr-count'),note=document.getElementById('sr-note'),results=document.getElementById('sr-results');
 const params=new URLSearchParams(location.search);q.value=params.get('q')||'';scope.value=params.get('scope')==='all'?'all':'course';let local;
 try{local=await fetchJson('./search-index.json');}catch{count.textContent='The search index could not be loaded. Use Topics or Study guide instead.';return;}
 let revision=0;async function render(){const current=++revision;const loaded=await loadIndexes(fetchJson,local,{all:scope.value==='all',hostname:location.hostname});if(current!==revision)return;const found=rankIndexes(loaded.indexes,q.value);note.textContent=loaded.note;count.textContent=q.value.trim()?`${found.length} match${found.length===1?'':'es'}.`:'Type a word or phrase to search.';
 results.innerHTML=found.map(r=>`<li><h2><a href="${e(r.url)}">${e(r.title)}</a></h2><p>${e(r.course)} · ${e(r.area)}</p><p>${e(r.text)}</p></li>`).join('');const state=new URLSearchParams();if(q.value.trim())state.set('q',q.value.trim());if(scope.value==='all')state.set('scope','all');history.replaceState(null,'',location.pathname+(state.size?'?'+state:''));}
 document.getElementById('sr-form').addEventListener('submit',event=>{event.preventDefault();render();});q.addEventListener('input',render);scope.addEventListener('change',render);await render();
}
if(typeof document!=='undefined'&&document.getElementById('sr-form'))start();
