// Manual Windows qualification only. No deployment, no LAN exposure, no automatic database initialization.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname,basename} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]??''),origin='http://127.0.0.1:4189';
assert.ok(basename(root).startsWith('factea-sc-pwa-qualification-'),'Provide the exact fresh SC qualification build directory');
const config=JSON.parse(await readFile('vercel.json','utf8')),headers=Object.fromEntries(config.headers[0].headers.map(h=>[h.key,h.value]));
const manifest=JSON.parse(await readFile(resolve(root,'precache.json'),'utf8')),pwa=JSON.parse(await readFile(resolve(root,'manifest.webmanifest'),'utf8'));
assert.equal(pwa.name,'FACTEA SC Qualification locale');assert.equal(pwa.start_url,'/');assert.equal(pwa.scope,'/');
const files=new Set(manifest.manifest.map(f=>f.url));assert.ok(files.has('/index.html'));
for(const f of manifest.manifest){
 const p=resolve(root,'.'+f.url);assert.ok(p.startsWith(root+sep));
 const bytes=await readFile(p),hash=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
 assert.equal(hash,f.sha256,'Build integrity '+f.url);
}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
const server=createServer(async(req,res)=>{
 try{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
  const url=new URL(req.url,origin),pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  if(!files.has(pathname)&&!['/sw.js','/precache.json'].includes(pathname)){res.writeHead(404);res.end();return;}
  const p=resolve(root,'.'+pathname);if(!p.startsWith(root+sep)||!(await stat(p)).isFile()){res.writeHead(404);res.end();return;}
  const bytes=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end();}
});
await new Promise((ok,bad)=>{server.once('error',bad);server.listen(4189,'127.0.0.1',ok)});
console.log('SC_MANUAL_LOCAL_READY '+origin+' | '+manifest.manifest.length+' verified files | synthetic data only | Ctrl+C to stop');
