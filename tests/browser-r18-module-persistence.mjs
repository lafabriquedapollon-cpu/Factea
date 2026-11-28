import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;
fs.mkdirSync(out,{recursive:true});const port=18758,origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const context=await browser.newContext(),page=await context.newPage();await page.goto(origin);
 const result=await page.evaluate(async()=>{
 const {Repository}=await import('/src/data/repository.ts'),{MODULE_SETTINGS_KEY,readModuleReview,mutateModuleSettings}=await import('/src/data/moduleSettings.ts'),{readLedger,mutateLedger}=await import('/src/data/expenseLedger.ts');
 const check=(v,m)=>{if(!v)throw Error(m)},eq=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m);
 const reject=async(fn,pattern)=>{try{await fn()}catch(e){check(pattern.test(String(e)),String(e));return}throw Error('Expected rejection')};
 const repo=new Repository('r18-b1-'+crypto.randomUUID()),other=new Repository(repo.name);
 const initial=await readModuleReview(repo);eq(initial.settings.enabled,{finance:true,expenses:true,assistant:true},'legacy ON');check(await repo.get('settings',MODULE_SETTINGS_KEY)===undefined,'no write on read');
 const s={id:'s',name:'Supplier',ice:'123',phone:'',email:''};
 const e={id:'e',date:'2026-11-01',label:'Purchase',category:'PURCHASE',supplierId:'s',supplierName:'',reference:'A',status:'RECORDED',totalCents:1200,htCents:1000,payments:[]};
 await mutateLedger(repo,0,{kind:'supplier',supplier:s});
 await reject(()=>mutateModuleSettings(other,initial,{id:'expenses',enabled:false}),/Dépenses modifiées/);
 await mutateLedger(repo,1,{kind:'expense',expense:e});
 const before=await readLedger(repo),review=await readModuleReview(repo);
 const disabled=await mutateModuleSettings(other,review,{id:'expenses',enabled:false});check(!disabled.enabled.expenses&&disabled.revision===1,'OFF persisted');
 eq((await readModuleReview(repo)).settings,disabled,'independent session sees OFF');
 await reject(()=>mutateLedger(repo,2,{kind:'pay',id:'e',payment:{id:'p1',date:'2026-11-02',amountCents:400,method:'CASH'}}),/Module désactivé/);
 await reject(()=>mutateLedger(repo,2,{kind:'void',id:'e'}),/Module désactivé/);
 await reject(()=>mutateLedger(repo,2,{kind:'supplier',supplier:{...s,id:'t',ice:'124'}}),/Module désactivé/);
 await reject(()=>mutateLedger(repo,2,{kind:'expense',expense:{...e,id:'f'}}),/Module désactivé/);
 eq(await readLedger(repo),before,'OFF retains complete ledger');
 await reject(()=>mutateModuleSettings(repo,review,{id:'assistant',enabled:false}),/actualisez/);
 await reject(()=>repo.put('settings',initial.settings,MODULE_SETTINGS_KEY),/commandes métier/);
 const enabled=await mutateModuleSettings(repo,await readModuleReview(repo),{id:'expenses',enabled:true});check(enabled.enabled.expenses&&enabled.revision===2,'ON persisted');
 eq(await readLedger(repo),before,'ON retains complete ledger');
 const raceReview=await readModuleReview(repo);
 const race=await Promise.allSettled([mutateModuleSettings(repo,raceReview,{id:'expenses',enabled:false}),mutateLedger(other,2,{kind:'pay',id:'e',payment:{id:'p2',date:'2026-11-02',amountCents:400,method:'CASH'}})]);
 check(race.filter(x=>x.status==='fulfilled').length===1,'disable/payment exactly one winner');
 const raced=await readModuleReview(repo),after=await readLedger(repo);check(raced.settings.enabled.expenses=== (after.revision===3),'race serialized and consistent');
 const parallel=await Promise.allSettled([mutateModuleSettings(repo,raced,{id:'finance',enabled:false}),mutateModuleSettings(other,raced,{id:'assistant',enabled:false})]);check(parallel.filter(x=>x.status==='fulfilled').length===1,'CAS exactly one writer');
 const final=await readModuleReview(repo);check(final.settings.enabled.finance!==final.settings.enabled.assistant,'only one changed');
 const db=await repo.open();check(db.version===5&&db.objectStoreNames.length===5,'unchanged DB schema');db.close();
 return {pass:true,legacyOn:true,offGuards:4,historyPreserved:true,staleReviewRejected:true,rawPutRejected:true,disablePaymentRace:true,casRace:true,stores:5,dbVersion:5};
 });assert(result.pass);fs.writeFileSync(out+'/'+engine+'.json',JSON.stringify(result,null,2));console.log('R18_B1_PASS',engine,result);
}finally{await browser?.close();server.kill()}
