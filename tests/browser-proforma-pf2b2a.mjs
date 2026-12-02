import fs from 'node:fs';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {createRequire} from 'node:module';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
assert(['chromium','webkit'].includes(engine));const origin='http://127.0.0.1:18765';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18765','--strictPort'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite unavailable');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const ctx=await browser.newContext(),a=await ctx.newPage(),b=await ctx.newPage();
 for(const page of [a,b]){await page.route(origin+'/pf2-test.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>PF2 qualification</title>'}));await page.goto(origin+'/pf2-test.html');await page.evaluate(async()=>{
 const D=await import('/src/domain/documents.ts'),B=await import('/src/data/backup.ts'),R=await import('/src/data/repository.ts'),S=await import('/src/data/rescue.ts'),L=await import('/src/data/legacy.ts'),E=await import('/src/data/encryptedBackup.ts'),C=await import('/src/domain/contracts.ts'),P=await import('/src/domain/proforma.ts');
 const names=Object.keys(R.STORE_KEYS),open=(name,v)=>new Promise((res,rej)=>{const q=indexedDB.open(name,v);q.onupgradeneeded=()=>{for(const n of names)if(!q.result.objectStoreNames.contains(n))q.result.createObjectStore(n,R.STORE_KEYS[n]===null?undefined:{keyPath:R.STORE_KEYS[n]})};q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});
 const write=async(db,entries)=>new Promise((res,rej)=>{const tx=db.transaction(names,'readwrite');tx.oncomplete=()=>res();tx.onabort=()=>rej(tx.error);for(const [store,value,key] of entries)tx.objectStore(store).put(value,key)});
 const snapshot=async(db)=>new Promise((res,rej)=>{const tx=db.transaction(names,'readonly'),out={};tx.oncomplete=()=>res(out);tx.onabort=()=>rej(tx.error);for(const n of names){const r=tx.objectStore(n).getAll();r.onsuccess=()=>out[n]=r.result}});
 const day='2026-12-01',now=new Date(day+'T12:00:00Z'),company={...D.defaultCompany(2026),name:'Synthetic PF migration',address:'Rabat'};
 company.numberingPrefixes.DEVIS='PF';company.numberingBaseline.lastUsed.FACTURE=19;
 const client={id:'client',name:'Atlas',company:'Atlas',address:'Rabat',ice:'',ifNumber:'',phone:'',email:'',usageCount:1,createdAt:now.toISOString(),updatedAt:now.toISOString()};
 const q=D.newDocument('DEVIS',20,'',now);q.client='Atlas';q.clientId=client.id;q.object='Historical';q.lines[0].designation='Chaises';q.lines[0].unitPriceHT=100;q.status='FINALIZED';q.number='PF2-2026-003';q.finalizedAt=now.toISOString();
 const refs={clients:[client]},r=C.appendContractCommand(C.emptyContractRegistry(),0,{kind:'ENABLE',enabled:true},refs,day),contracts=C.appendContractCommand(r,1,{kind:'CREATE',id:'contract',clientId:client.id,schedule:{version:1,startDate:'2026-12-31',endDate:null,frequency:'MONTHLY'},terms:{title:'Maintenance',object:'Service',lines:[{id:'l1',designation:'Service',unit:'Mois',quantity:1,unitPriceHT:100,vatRate:20,discountPercent:0}],globalDiscountPercent:0,paymentDelayDays:30},renewsId:null},refs,day);
 const CK=(await import('/src/data/contractRegistry.ts')).CONTRACTS_KEY;
 window.lab={D,B,R,S,L,E,P,open,write,snapshot,company,client,q,contracts,CK,seed:async(name,version=10,malformed=false)=>{
 const db=await open(name,version);const c=structuredClone(company);if(malformed)c.numberingBaseline.lastUsed.FACTURE=-1;
 await write(db,[['settings',c,'company'],['settings',1,'release-r9-verified'],['settings',contracts,CK],['documents',q],['clients',client],['counters',{key:'FACTURE:2026',last:42}],['counters',{key:'DEVIS:2026',last:3}],['counters',{key:'BC:2026',last:0}],['counters',{key:'BL:2026',last:0}]]);return db
 }};
 })} 
 const report=[];
 const run=async(name,fn)=>{try{await fn();report.push({name,pass:true});console.log('PASS',engine,name)}catch(e){report.push({name,pass:false,error:String(e.stack??e)});console.error('FAIL',name,e)}};
 await run('V10 to V11 exact raw records, populated contracts and old connection fence',async()=>{
 const before=await a.evaluate(async()=>{const l=window.lab,db=await l.seed('facture-pwa-production-r9');window.__pf2OldConnection=db;window.__pf2VersionChanges=[];db.onversionchange=e=>{window.__pf2VersionChanges.push({oldVersion:e.oldVersion,newVersion:e.newVersion});db.close()};return l.snapshot(db)});
 const after=await b.evaluate(async()=>{const l=window.lab,repo=new l.R.Repository('facture-pwa-production-r9'),db=await repo.open();const records=await l.snapshot(db),version=db.version;db.close();return{records,version}});
 assert.equal(after.version,11);assert.deepEqual(after.records,before);const fence=await a.evaluate(()=>{let rejected='';try{const tx=window.__pf2OldConnection.transaction('documents','readonly');tx.abort()}catch(e){rejected=e.name}return{events:window.__pf2VersionChanges,rejected,pageClosed:window.closed}});assert.deepEqual(fence.events,[{oldVersion:10,newVersion:11}]);assert.equal(fence.rejected,'InvalidStateError');assert.equal(fence.pageClosed,false);assert.equal(await a.evaluate(async()=>{try{const db=await window.lab.open('facture-pwa-production-r9',10);db.close();return 'OPEN'}catch(e){return e.name}}),'VersionError');
 });
 await run('old and upgraded rescue preserve actual backup and crypto',async()=>{
 const x=await a.evaluate(async()=>{const l=window.lab,repo=new l.R.Repository('facture-pwa-production-r9'),raw=await l.B.exportBackup(repo),r=await l.S.readRescueBackup(),enc=await l.E.encryptBackup(r.backup,'synthetic passphrase only'),dec=await l.E.decryptBackup(enc,'synthetic passphrase only');const sort=b=>({...b,exportedAt:null,counters:[...b.counters].sort((a,b)=>a.key.localeCompare(b.key))});return{version:r.dbVersion,exported:sort(l.B.parseBackup(raw)),rescue:sort(r.backup),decoded:sort(dec),contracts:l.contracts}});
 assert.equal(x.version,11);assert.equal(x.rescue.version,10);assert.deepEqual(x.rescue.contracts,x.contracts);assert.deepEqual(x.rescue,x.exported);assert.deepEqual(x.decoded,x.rescue);
 });
 await run('legacy V3 V6 V10 upgrade exact records; fresh DB11 empty',async()=>{
 const x=await a.evaluate(async()=>{const l=window.lab,results=[];for(const v of [3,6,10]){const name='old-'+v,db=await l.seed(name,v),before=await l.snapshot(db);db.close();const next=await new l.R.Repository(name).open(),after=await l.snapshot(next);results.push({v:next.version,before,after});next.close()}const db=await new l.R.Repository('fresh').open();const fresh=await l.snapshot(db);db.close();return{results,fresh}});
 for(const r of x.results){assert.equal(r.v,11);assert.deepEqual(r.before,r.after)}assert(Object.values(x.fresh).every(a=>a.length===0));
 });
 await run('historical prefix collision accounted for; dormant data not changed',async()=>{
 const x=await a.evaluate(async()=>{const l=window.lab,repo=new l.R.Repository('facture-pwa-production-r9'),c=await repo.company(),docs=await repo.listDocuments(),planned=l.P.withProformaNumbering(c,docs.map(d=>d.number.replace(/-\d{4}-\d+$/,'')));return{original:c,planned}});
 assert.equal(x.original.numberingPrefixes.PROFORMA,undefined);assert.equal(x.planned.numberingPrefixes.PROFORMA,'PF3');assert.equal(x.planned.numberingPrefixes.DEVIS,'PF');assert.equal(x.planned.numberingBaseline.lastUsed.FACTURE,19);
 });
 await run('malformed counter/company migration rolls back to V10 unchanged',async()=>{
 const x=await a.evaluate(async()=>{const l=window.lab,db=await l.seed('malformed',10,true),before=await l.snapshot(db);db.close();let error='';try{await new l.R.Repository('malformed').open()}catch(e){error=String(e)}const old=await l.open('malformed',10),after=await l.snapshot(old),version=old.version;old.close();return{error,before,after,version}});
 assert.match(x.error,/Numérotation historique/);assert.equal(x.version,10);assert.deepEqual(x.before,x.after);
 });
 await run('blocked upgrade aborts; explicit retry succeeds',async()=>{
 await a.evaluate(async()=>{window.blocker=await window.lab.seed('blocked');window.blocker.onversionchange=()=>{}});
 const error=await b.evaluate(async()=>{try{await new window.lab.R.Repository('blocked').open();return 'OPEN'}catch(e){return String(e)}});assert.match(error,/bloquée/);
 await a.evaluate(()=>window.blocker.close());const v=await a.evaluate(async()=>{const db=await window.lab.open('blocked',10),v=db.version;db.close();return v});assert.equal(v,10);
 const next=await b.evaluate(async()=>{const db=await new window.lab.R.Repository('blocked').open(),v=db.version;db.close();return v});assert.equal(next,11);
 });
 await run('read-only legacy V10 then V11 same backup; no implicit upgrade',async()=>{
 const x=await a.evaluate(async()=>{const l=window.lab,db=await l.seed('facture-pwa');db.close();const before=await l.L.readLegacyBackup(),raw=await l.open('facture-pwa',10),oldVersion=raw.version;raw.close();const next=await new l.R.Repository('facture-pwa').open();next.close();const after=await l.L.readLegacyBackup();return{before:{...before,exportedAt:null},after:{...after,exportedAt:null},oldVersion}});
 assert.equal(x.oldVersion,10);assert.deepEqual(x.before,x.after);assert.equal(x.after.version,10);
 });
 await run('dormant PF writes and restoration fail without touching historical data',async()=>{
 const x=await a.evaluate(async()=>{const l=window.lab,repo=new l.R.Repository('facture-pwa-production-r9'),before=await l.B.exportBackup(repo),d=l.D.newDocument('PROFORMA',20),pf=l.P.withProformaNumbering(before.company),v11={...before,version:11,baseVersion:before.version,company:pf};let rejected=0;
 for(const op of [()=>repo.saveDraft(d),()=>repo.finalize(d,pf),()=>repo.put('documents',d),()=>repo.saveCompany(pf),()=>l.B.restoreBackup(repo,v11,before)])try{await op()}catch(e){if(/non activée/.test(String(e)))rejected++}
 const after=await l.B.exportBackup(repo);return{rejected,before:{...before,exportedAt:null},after:{...after,exportedAt:null}}});
 assert.equal(x.rejected,5);assert.deepEqual(x.before,x.after);
 });
 fs.writeFileSync('pf2b2a-'+engine+'.json',JSON.stringify({engine,report},null,2));console.log('PF2B2A RESULT',engine,report.filter(x=>x.pass).length,'/',report.length);if(report.some(x=>!x.pass))process.exitCode=1;
}finally{if(browser)await browser.close();server.kill()}
