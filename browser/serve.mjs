// Minimal static server for the browser tests: serves site/ under the GitHub Pages base path,
// so ES modules and relative links behave as they do on the published site.
import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../site/',import.meta.url));
const base=process.env.BASE_PATH||'/';
const port=Number(process.env.PORT)||4173;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain; charset=utf-8','.xml':'application/xml','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};

http.createServer(async(req,res)=>{
 let pathname;
 try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{res.writeHead(400).end();return;}
 if(!pathname.startsWith(base)){res.writeHead(404,{'content-type':'text/plain'}).end('outside the site base path');return;}
 let file=path.join(root,pathname.slice(base.length));
 if(!file.startsWith(root)){res.writeHead(403).end();return;}
 try{
  if((await stat(file)).isDirectory()){
   if(!pathname.endsWith('/')){res.writeHead(301,{location:pathname+'/'}).end();return;}
   file=path.join(file,'index.html');
  }
  const body=await readFile(file);
  res.writeHead(200,{'content-type':types[path.extname(file).toLowerCase()]||'application/octet-stream','cache-control':'no-store'}).end(body);
 }catch{res.writeHead(404,{'content-type':'text/plain'}).end('not found');}
}).listen(port,'127.0.0.1',()=>console.log(`serving ${root} at http://127.0.0.1:${port}${base}`));
