import {attrs} from './html.mjs';
const decode=s=>s.replace(/&#(x[0-9a-f]+|\d+);?/gi,(_,n)=>String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n))).replace(/&(nbsp|sol|amp|quot|apos|lt|gt);/gi,(_,n)=>({nbsp:' ',sol:'/',amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[n.toLowerCase()]));
const month='(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const rules=[
  /\b(?:lecture|lesson)\s+\d+\b/i,
  /\blecture\s+of\b/i,
  new RegExp(`\\b${month}\\.?\\s+\\d{1,2}\\b`,'i'),
  new RegExp(`\\b\\d{1,2}\\s+${month}\\b`,'i'),
  /(?<![\d/])(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/(?:\d{4}|\d{2})(?![\d/])/,
  /\b\d{4}-\d{2}-\d{2}\b/,
];
export function inspectedText(source){
  source=source.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|template)\b([^>]*)>[\s\S]*?<\/\1\s*>/gi,'<$1$2></$1>');
  const fields=[];
  for(const match of source.matchAll(/<[a-z][\w:-]*\b([^>]*)>/gi)){
    const a=attrs(match[1]);
    for(const key of ['alt','title','aria-label'])if(key in a)fields.push(a[key]);
    if(a.name?.toLowerCase()==='description'&&'content' in a)fields.push(a.content);
  }
  for(const m of source.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi))fields.push(m[1]);
  source=source.replace(/<(script|style|template|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  const stack=[];let visible='';
  for(const m of source.matchAll(/<[^>]*>|[^<]+/g)){
    const token=m[0];
    if(token.startsWith('</')){const name=token.match(/^<\/\s*([\w:-]+)/)?.[1]?.toLowerCase();const n=stack.findLastIndex(t=>t.name===name);if(n>=0)stack.length=n;visible+=' ';}
    else if(token.startsWith('<')){
      const name=token.match(/^<\s*([\w:-]+)/)?.[1]?.toLowerCase();if(!name)continue;
      const a=attrs(token.slice(token.indexOf(name)+name.length,-1));
      const hidden=stack.at(-1)?.hidden||'hidden' in a||/display\s*:\s*none/i.test(a.style||'');
      if(!['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'].includes(name)&&!token.endsWith('/>'))stack.push({name,hidden});
      if(['br','p','div','section','li','h1','h2','h3'].includes(name))visible+=' ';
    }else if(!stack.at(-1)?.hidden)visible+=token;
  }
  return fields.concat(visible).map(s=>decode(s).replace(/\s+/g,' '));
}
export function prohibitedWording(source){return inspectedText(source).flatMap(text=>rules.flatMap(rule=>text.match(rule)?.[0]||[]));}
// Course-plan text and outline pages label a topic only "Outline" or "Lesson": no schedule or progress wording.
const statusRules=[
  /\bplanned\b/i,/\bcoming\s+soon\b/i,/\bnot\s+yet\b/i,/\bpending\b/i,/\bupcoming\b/i,/\bTBD\b|\bTBA\b/,
  /\bto\s+be\s+(?:added|written|covered|announced)\b/i,/\bweek\s+\d+\b/i,/\b(?:this|next|last)\s+(?:week|semester|term)\b/i,
  /\b(?:later|earlier)\s+in\s+the\s+(?:course|semester|term)\b/i,/\bsyllabus\b/i,
];
/** Schedule and status phrases found in visible text, accessible fields and the title, plus the date rules. */
export function outlineWording(source){return [...prohibitedWording(source),...inspectedText(source).flatMap(text=>statusRules.flatMap(rule=>text.match(rule)?.[0]||[]))];}
