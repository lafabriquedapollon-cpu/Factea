import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;fs.mkdirSync(out,{recursive:true});const port=18759,origin='http://127.0.0.1:'+port;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});let browser;
try{for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}browser=await(engine==='webkit'?webkit:chromium).launch();const context=await browser.newContext(),page=await context.newPage();await page.goto(origin);const result=await page.evaluate(async()=>{
 const {Repository,DB_NAME}=await import('/src/data/repository.ts'),{readModuleReview,mutateModuleSettings}=await import('/src/data/moduleSettings.ts'),{exportBackup,restoreBackup,reviewBackupRestore,parseBackup}=await import('/src/data/backup.ts'),{encryptBackup,decryptBackup}=await import('/src/data/encryptedBackup.ts'),{initializeRelease,releaseReady,RELEASE_DB}=await import('/src/data/release.ts'),{readLegacyBackup}=await import('/src/data/legacy.ts'),{readRescueBackup}=await import('/src/data/rescue.ts'),{defaultCompany}=await import('/src/domain/documents.ts'),{mutateBusinessProfile,emptyBusinessState}=await import('/src/data/businessState.ts'),{mutateLedger}=await import('/src/data/expenseLedger.ts');
 const check=(v,m)=>{if(!v)throw Error(m)},eq=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m),stable=b=>({...b,exportedAt:''});
 const reject=async(fn,pattern)=>{try{await fn()}catch(e){check(pattern.test(String(e)),String(e));return}throw Error('Expected rejection')};
 const repo=new Repository('r18-b2-'+crypto.randomUUID());await repo.put('settings',defaultCompany(2026),'company');
 const legacy=await exportBackup(repo);check(legacy.version===3,'legacy v3');
 await mutateLedger(repo,0,{kind:'supplier',supplier:{id:'s',name:'Supplier',ice:'',phone:'',email:''}});
 await mutateBusinessProfile(repo,0,0,{kind:'CONFIGURE',activity:'TRADE',activityDetail:'',stockEnabled:true});
 const v5=await exportBackup(repo);check(v5.version===5,'existing v5');
 const off=await mutateModuleSettings(repo,await readModuleReview(repo),{id:'expenses',enabled:false});
 const v6=await exportBackup(repo);check(v6.version===6,'v6');eq(v6.modules,off,'flags');
 for(const k of ['documents','company','clients','catalog','counters','ledger','business'])eq(v6[k],v5[k],'unchanged '+k);
 const bytes=await encryptBackup(v6,'synthetic test secret only'),decoded=await decryptBackup(bytes,'synthetic test secret only');eq(decoded,parseBackup(v6),'encrypted roundtrip');await reject(()=>decryptBackup(bytes,'wrong password'),/incorrecte|altérée/);
 const fresh=new Repository(RELEASE_DB);await initializeRelease(decoded,fresh);check(await releaseReady(fresh),'fresh ready');eq((await readModuleReview(fresh)).settings,off,'fresh flags');const rescued=await readRescueBackup();eq(rescued.backup.modules,off,'rescue flags');
 const old=new Repository(DB_NAME);await initializeRelease(decoded,old);eq((await readLegacyBackup()).modules,off,'legacy read preserves flags');
 const current=await exportBackup(repo);await restoreBackup(repo,v5,current);eq((await readModuleReview(repo)).settings,off,'v5 preserves flags');
 const reviewed=await exportBackup(repo);const next=await mutateModuleSettings(repo,await readModuleReview(repo),{id:'finance',enabled:false});
 const before=await exportBackup(repo);await reject(()=>restoreBackup(repo,v5,reviewed),/modifiées depuis la vérification/);eq(stable(await exportBackup(repo)),stable(before),'stale review atomic');
 await reject(()=>restoreBackup(repo,v6),/ancienne ou en conflit/);eq(stable(await exportBackup(repo)),stable(before),'older v6 atomic');
 const conflicting={...before,modules:{...next,enabled:{...next.enabled,assistant:false}}};await reject(()=>restoreBackup(repo,conflicting),/ancienne ou en conflit/);eq(stable(await exportBackup(repo)),stable(before),'conflict atomic');
 const review=reviewBackupRestore(await exportBackup(fresh),before);check(review.ok&&review.effects.modulesChanged,'review change');await restoreBackup(fresh,before,await exportBackup(fresh));eq((await readModuleReview(fresh)).settings,next,'newer restore exact');
 return {pass:true,v3v5Preserved:true,v6Roundtrip:true,encrypted:true,wrongSecretRejected:true,freshReady:true,rescuePreserved:true,legacyReaderPreserved:true,stalePreviewRejected:true,olderRejected:true,conflictRejected:true,atomic:true,newerRestored:true};
 });assert(result.pass);fs.writeFileSync(out+'/'+engine+'.json',JSON.stringify(result,null,2));console.log('R18_B2_PASS',engine,result);
}finally{await browser?.close();server.kill()}
