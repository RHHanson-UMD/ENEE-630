export function attrs(text) {
  const result={};
  for(const m of text.matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))result[m[1].toLowerCase()]=m[2]??m[3]??m[4]??'';
  return result;
}
export function html(text) {
  text=text.replace(/<!--[\s\S]*?-->/g,'');
  const scripts=[...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].map(m=>({attributes:attrs(m[1]),body:m[2]}));
  const tags=[];let labelDepth=0;
  const structural=text.replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1\s*>/gi,'<$1$2></$1>');
  for(const m of structural.matchAll(/<(\/)?([a-z][\w:-]*)\b([^>]*)>/gi)) {
    const tag=m[2].toLowerCase();
    if(m[1]){if(tag==='label')labelDepth=Math.max(0,labelDepth-1);continue;}
    const a=attrs(m[3]);if(tag==='label')labelDepth++;tags.push({tag,attributes:a,enclosed:labelDepth>0});
  }
  return {tags,scripts};
}
