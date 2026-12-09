// Actual compiled archive-release fence, executed only on local loopback; not a deploy.
import assert from 'node:assert/strict';
import {build,preview} from 'vite';
import {createRequire} from 'node:module';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),origin='http://127.0.0.1:4188';
assert.ok(['chromium','webkit'].includes(engine));
const dir=await mkdtemp(join(tmpdir(),'factea-sc-prod-fence-'));
let server,browser;
try{
 process.env.VITE_FACTEA_ARCHIVE_ORIGIN=origin;
 await build({mode:'archive-release',build:{outDir:dir,emptyOutDir:true,lib:{entry:fileURLToPath(new URL('./productionFenceEntry.ts',import.meta.url)),formats:['es'],fileName:'fence'},rollupOptions:{output:{manualChunks:undefined}}},logLevel:'error'});
 await writeFile(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><title>SC production fence</title>');
 server=await preview({mode:'archive-release',build:{outDir:dir},preview:{host:'127.0.0.1',port:4188,strictPort:true},logLevel:'error'});
 browser=await pw[engine].launch();
 const context=await browser.newContext(),external=[],errors=[];
 context.on('request',r=>{if(!r.url().startsWith(origin+'/')||!['GET','HEAD'].includes(r.method()))external.push(r.url())});
 await context.route('**/*',r=>r.request().url().startsWith(origin+'/')&&['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto(origin+'/');
 const result=await page.evaluate(async()=>{const m=await import('/fence.js');return m.checkProductionFence()});
 assert.deepEqual(result,{mode:'archive-release',dev:false,refused:8,dbCreated:false});
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log('SC_L11B_PRODUCTION_FENCE_PASS',JSON.stringify({engine,...result}));
}finally{
 if(browser)await browser.close();
 if(server)await new Promise(resolve=>server.httpServer.close(resolve));
 await rm(dir,{recursive:true,force:true});
}
