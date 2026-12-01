import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;fs.mkdirSync(out,{recursive:true});const port=18760,origin='http://127.0.0.1:'+port;const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const context=await browser.newContext(),page=await context.newPage(),errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',r=>{if(r.request().url().startsWith(origin)||/^(data:|blob:)/.test(r.request().url()))return r.continue();external.push(r.request().url());return r.abort()});await page.goto(origin);
 const report=await page.evaluate(async()=>{
  const {Repository,DB_VERSION,STORE_KEYS}=await import('/src/data/repository.ts'),{readAccountingSnapshot}=await import('/src/data/accountingSnapshot.ts'),{LEDGER_KEY}=await import('/src/data/expenseLedger.ts'),{MODULE_SETTINGS_KEY}=await import('/src/data/moduleSettings.ts'),{CONTRACTS_KEY}=await import('/src/data/contractRegistry.ts'),{defaultCompany,newDocument}=await import('/src/domain/documents.ts'),{captureIssuer}=await import('/src/domain/issuer.ts');
  const check=(v,m)=>{if(!v)throw Error(m)},eq=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m),day='2026-11-30',from='2026-11-01',to=day;
  const name='r23-b-'+crypto.randomUUID(),repo=new Repository(name);
  const current={...defaultCompany(2026),name:'CURRENT',ice:'000000000000001',ifNumber:'00001',rib:'PRIVATE-RIB',email:'private@example.invalid'};
  const old={...current,name:'HISTORICAL',ice:'000000000000002',ifNumber:'00002'};
  const invoice=(id,date,snapshot)=>{const d=newDocument('FACTURE',20,'',new Date('2026-11-01T12:00:00Z'));return{...d,id,date,number:'F-2026-'+id,status:'FINALIZED',client:'Atlas',object:'Service',lines:[{id:id+'-l',designation:'Service',unit:'Pièce',quantity:1,unitPriceHT:100,vatRate:20,discountPercent:0}],...(snapshot?{issuerSnapshot:captureIssuer(old)}:{})}};
  const a=invoice('a',from,true),b={...invoice('b','2026-10-01',false),payments:[{id:'p1',date:from,amount:40,method:'CASH',note:'PRIVATE NOTE',createdAt:from+'T12:00:00Z'}]};
  const ledger={version:1,revision:1,suppliers:[{id:'s',name:'Fournisseur',ice:'',phone:'PRIVATE PHONE',email:''}],expenses:[{id:'e',date:from,label:'Achat',category:'PURCHASE',supplierId:'s',supplierName:'Fournisseur',reference:'REF',status:'RECORDED',totalCents:12000,htCents:null,payments:[{id:'ep',date:to,amountCents:1000,method:'CASH'}]}]};
  const db=await repo.open();check(db.version===10&&DB_VERSION===10,'Hardening DB10 fence');check(db.objectStoreNames.length===5,'five stores');
  await new Promise((res,rej)=>{const tx=db.transaction(['documents','settings'],'readwrite'),s=tx.objectStore('settings'),d=tx.objectStore('documents');d.put(a);d.put(b);s.put(current,'company');s.put(ledger,LEDGER_KEY);s.put({version:1,revision:1,enabled:{finance:false,expenses:false,assistant:false}},MODULE_SETTINGS_KEY);s.put({version:1,revision:0,events:[]},CONTRACTS_KEY);tx.oncomplete=res;tx.onabort=()=>rej(tx.error)});db.close();
  const all=()=>repo.transaction(Object.keys(STORE_KEYS),'readonly',(tx,set)=>{const data={};let n=Object.keys(STORE_KEYS).length*2;for(const k of Object.keys(STORE_KEYS)){const s=tx.objectStore(k),a=s.getAll(),b=s.getAllKeys();data[k]={};a.onsuccess=()=>{data[k].values=a.result;if(!--n)set(data)};b.onsuccess=()=>{data[k].keys=b.result;if(!--n)set(data)}}});
  const before=await all(),calls=[],observed={transaction:(stores,mode,fn)=>{calls.push({stores,mode});return repo.transaction(stores,mode,fn)}};
  const snap=await readAccountingSnapshot(observed,day,from,to);
  eq(calls,[{stores:['documents','settings'],mode:'readonly'}],'one readonly transaction');
  eq(snap.currentCompany,{name:'CURRENT',ice:current.ice,ifNumber:current.ifNumber},'minimal current identity');
  eq(snap.historicalIssuers,[{documentId:'a',source:'ISSUED_SNAPSHOT',identity:{name:'HISTORICAL',ice:old.ice,ifNumber:old.ifNumber}},{documentId:'b',source:'UNKNOWN_LEGACY',identity:null}],'historical not substituted');
  check(snap.ledgerPresent&&snap.pack.sales.length===1&&snap.pack.receipts.length===1&&snap.pack.purchases.length===1&&snap.pack.disbursements.length===1,'OFF modules do not erase history');
  check(snap.pack.totals.receiptsCents===4000&&snap.pack.totals.disbursementsCents===1000&&snap.pack.totals.purchasesHTCents===null,'exact totals');
  check(!/PRIVATE|private@example/.test(JSON.stringify(snap)),'private non-export fields excluded');eq(await all(),before,'all five stores unchanged');
  let rejected=false;try{await readAccountingSnapshot(repo,day,to,from)}catch{rejected=true}check(rejected,'invalid period rejected');eq(await all(),before,'invalid export no write');
  const fresh=new Repository(name+'-fresh'),empty=await readAccountingSnapshot(fresh,day,from,to);check(!empty.ledgerPresent&&empty.currentCompany===null&&empty.pack.sales.length===0,'absent ledger distinguished');
  return{pass:true,oneReadonlyTransaction:true,allFiveStoresUnchanged:true,historicalIdentity:true,legacyUnknown:true,privateFieldsExcluded:true,offHistoryRetained:true,invalidPeriodRejected:true,absentLedgerDistinguished:true};
 });
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);fs.writeFileSync(out+'/report.json',JSON.stringify({...report,errors,external},null,2));console.log('R23_B_SNAPSHOT_PASS',engine,report);
}finally{if(browser)await browser.close();server.kill()}
