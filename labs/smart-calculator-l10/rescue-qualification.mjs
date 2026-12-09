// Independent compiled reader and writer fixture; switch artifacts at the same isolated origin.
import assert from 'node:assert/strict';
import {build} from 'vite';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,writeFile,mkdir,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),origin='http://127.0.0.1:4189';
assert.ok(['chromium','webkit'].includes(engine));
const root=await mkdtemp(join(tmpdir(),'factea-sc-rescue-test-')),writer=join(root,'writer'),reader=join(root,'reader');
const headerConfig=JSON.parse(await readFile('vercel.json','utf8')),headers=Object.fromEntries(headerConfig.headers[0].headers.map(h=>[h.key,h.value]));
let phase='writer',browser,server,wrongServer,readerModules=[];
async function compile(mode,outDir,entry,fileName){
 const readerMode=mode==='sc-rescue-qualification';
 await build({mode,publicDir:false,plugins:readerMode?[{name:'rescue-no-writer-graph',generateBundle(_options,bundle){
  readerModules=Object.values(bundle).filter(c=>c.type==='chunk').flatMap(c=>Object.keys(c.modules));
  assert.ok(!readerModules.some(id=>/\/(?:archiveRepository|simulationLabRepository|archiveLabRepository)\.ts$/.test(id.replaceAll('\\','/'))),'Writer module in rescue graph');
 }}]:[],build:{outDir,emptyOutDir:true,lib:{entry,formats:['es'],fileName},rollupOptions:{output:{manualChunks:undefined}}},logLevel:'error'});
}
try{
 process.env.VITE_FACTEA_SC_QUAL_ORIGIN=origin;
 await compile('sc-qualification',writer,fileURLToPath(new URL('./rescueWriterFixture.ts',import.meta.url)),'fixture');
 await compile('sc-rescue-qualification',reader,fileURLToPath(new URL('../../src/data/simulationRescue.ts',import.meta.url)),'rescue');
 assert.ok(readerModules.length>0);
 const serve=async(req,res)=>{
  try{
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
   const pathname=new URL(req.url,origin).pathname;
   if(pathname==='/'){res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end('<!doctype html><meta charset="utf-8"><title>SC isolated rescue test</title>');return;}
   const dir=phase==='writer'?writer:reader,p=resolve(dir,'.'+decodeURIComponent(pathname));
   if(!p.startsWith(dir+sep)||!/\.(js|mjs)$/.test(p)||!(await stat(p)).isFile()){res.writeHead(404);res.end();return;}
   const b=await readFile(p);res.writeHead(200,{...headers,'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(b);
  }catch{res.writeHead(404);res.end();}
 };
 const listen=async(s,port)=>new Promise((ok,bad)=>{s.once('error',bad);s.listen(port,'127.0.0.1',ok)});
 server=createServer(serve);await listen(server,4189);
 browser=await pw[engine].launch();const context=await browser.newContext(),external=[],errors=[];
 context.on('request',r=>{if(!r.url().startsWith(origin+'/')||!['GET','HEAD'].includes(r.method()))external.push(r.url());});
 const newPage=async()=>{const p=await context.newPage();p.on('pageerror',e=>errors.push(String(e)));return p;};
 let page=await newPage();await page.goto(origin+'/');const fixture=await page.evaluate(async()=>{const w=await import('/fixture.js');return w.seed();});
 assert.match(fixture.fingerprint,/^[0-9a-f]{64}$/);await page.close();
 phase='reader';assert.equal((await fetch(origin+'/fixture.js')).status,404);
 page=await newPage();
 await page.addInitScript(()=>{
  const modes=[],opens=[],writes=[];
  const original=IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction=function(names,mode,...rest){modes.push(mode??'readonly');if(mode&&mode!=='readonly')throw Error('Test refused write transaction');return original.call(this,names,mode,...rest)};
  const open=IDBFactory.prototype.open;
  IDBFactory.prototype.open=function(name,...rest){opens.push({name,explicitVersion:rest.length>0});if(rest.length)throw Error('Test refused versioned open');return open.call(this,name,...rest)};
  for(const [proto,methods] of [[IDBFactory.prototype,['deleteDatabase']],[IDBDatabase.prototype,['createObjectStore','deleteObjectStore']],[IDBObjectStore.prototype,['add','put','delete','clear','createIndex','deleteIndex']],[IDBCursor.prototype,['update','delete']]])for(const name of methods){
   const fn=proto[name];if(typeof fn==='function')proto[name]=function(){writes.push(name);throw Error('Test refused mutation '+name)};
  }
  window.__rescueTrace={modes,opens,writes};
 });
 await page.goto(origin+'/');
 const result=await page.evaluate(async(f)=>{
  const m=await import('/rescue.js'),reject=async(fn)=>{try{await fn();return false}catch{return true}};
  const names=Object.keys(m).sort(),before=(await indexedDB.databases()).sort((a,b)=>a.name.localeCompare(b.name));
  const inspect=await m.inspectSimulationRescue(f.name),exported=await m.exportEncryptedSimulationRescue(f.name,f.secret),verified=await m.verifyEncryptedSimulationRescue(exported.bytes,f.secret);
  const original=await m.verifyEncryptedSimulationRescue(Uint8Array.from(f.bytes),f.secret);
  const tampered=exported.bytes.slice();tampered[tampered.length-1]^=1;
  const negative={wrongPassword:await reject(()=>m.verifyEncryptedSimulationRescue(exported.bytes,'wrong')),tamper:await reject(()=>m.verifyEncryptedSimulationRescue(tampered,f.secret)),predecessor:await reject(()=>m.verifyEncryptedSimulationRescue(Uint8Array.from(f.v14),f.secret)),oldDB:await reject(()=>m.inspectSimulationRescue(f.old)),missing:await reject(()=>m.inspectSimulationRescue(f.name+'-missing')),outside:await reject(()=>m.inspectSimulationRescue('facture-pwa-production-r9'))};
  const after=(await indexedDB.databases()).sort((a,b)=>a.name.localeCompare(b.name));
  const trace=window.__rescueTrace;
  return {names,inspect,exported:exported.summary,verified,original,negative,trace,before,after,bytes:Array.from(exported.bytes),envelope:exported.envelope};
 },fixture);
 assert.deepEqual(result.names,['exportEncryptedSimulationRescue','inspectSimulationRescue','verifyEncryptedSimulationRescue']);
 assert.equal(result.inspect.contentSha256,fixture.fingerprint);for(const v of [result.exported,result.verified,result.original])assert.deepEqual(v,result.inspect);
 assert.deepEqual(result.inspect.receipts,{quote:1,catalog:1,cost:1,project:1});assert.equal(result.inspect.archives,1);assert.equal(result.inspect.simulations,1);assert.equal(result.inspect.validatedVersions,1);
 assert.ok(Object.values(result.negative).every(Boolean));assert.deepEqual(result.before,result.after);
 assert.deepEqual(result.trace.modes,['readonly','readonly']);assert.deepEqual(result.trace.opens,[{name:fixture.name,explicitVersion:false},{name:fixture.name,explicitVersion:false}]);assert.deepEqual(result.trace.writes,[]);
 // Cached loaded module verifies authenticated bytes without network; no DB access during file verification.
 await context.setOffline(true);
 try{
  const offline=await page.evaluate(async({bytes,secret})=>{const m=await import('/rescue.js');return m.verifyEncryptedSimulationRescue(Uint8Array.from(bytes),secret)}, {bytes:result.bytes,secret:fixture.secret});
  assert.deepEqual(offline,result.inspect);
 }finally{await context.setOffline(false);}
 await page.close();
 // Same bytes at another secure origin cannot open or inspect the rescue data.
 wrongServer=createServer(serve);await listen(wrongServer,4187);
 const wrongContext=await browser.newContext(),wrongPage=await wrongContext.newPage();await wrongPage.goto('http://127.0.0.1:4187/');
 const wrong=await wrongPage.evaluate(async(f)=>{const m=await import('/rescue.js');const rejects=async(fn)=>{try{await fn();return false}catch(e){return String(e).includes('Secours SC qualification isolée requis')}};return {origin:location.origin,read:await rejects(()=>m.inspectSimulationRescue(f.name)),file:await rejects(()=>m.verifyEncryptedSimulationRescue(Uint8Array.from(f.bytes),f.secret)),databases:(await indexedDB.databases()).length};},fixture);
 assert.deepEqual(wrong,{origin:'http://127.0.0.1:4187',read:true,file:true,databases:0});
 await wrongContext.close();await new Promise(ok=>wrongServer.close(ok));wrongServer=undefined;
 // Explicit return to writer artifact only to restore in a fresh synthetic DB.
 phase='writer';assert.equal((await fetch(origin+'/rescue.js')).status,404);page=await newPage();await page.goto(origin+'/');
 const recovered=await page.evaluate(async(bytes)=>{const w=await import('/fixture.js');return w.restore(bytes)},result.bytes);
 assert.deepEqual(recovered,{fingerprint:fixture.fingerprint,source:fixture.fingerprint,oldReaderRefused:true});
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 const report={engine,summary:result.inspect,envelope:result.envelope,negative:result.negative,trace:result.trace,unchanged:true,restoredExactly:true,wrongOrigin:wrong,offlineVerification:true,writerModulesAbsent:true,physical:false,production:false};
 const out='sc-l10-ui/'+engine;await mkdir(out,{recursive:true});await writeFile(out+'/sc-rescue-proof.json',JSON.stringify(report,null,2));console.log('SC_L12_RESCUE_PASS',JSON.stringify(report));
}finally{
 if(browser)await browser.close();
 if(wrongServer?.listening)await new Promise(ok=>wrongServer.close(ok));
 if(server?.listening)await new Promise(ok=>server.close(ok));
 await rm(root,{recursive:true,force:true});
}
