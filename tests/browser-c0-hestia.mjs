import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF,origin='http://127.0.0.1:18771';
fs.mkdirSync(out,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18771','--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();
 const context=await browser.newContext(),page=await context.newPage(),errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',r=>{if(r.request().url().startsWith(origin)||/^(data:|blob:)/.test(r.request().url()))return r.continue();external.push(r.request().url());return r.abort()});
 await page.goto(origin);
 const result=await page.evaluate(async()=>{
 const {Repository,DB_VERSION}=await import('/src/data/repository.ts'),{defaultCompany,newDocument,localDate,currentInvoiceBalance}=await import('/src/domain/documents.ts'),{initializeRelease}=await import('/src/data/release.ts'),{parseBackup,exportBackup}=await import('/src/data/backup.ts'),{readProjects,mutateProjects}=await import('/src/data/projectRegistry.ts'),{readCostWorkspace,mutateCosts,emptyCostRegistry}=await import('/src/data/costRegistry.ts'),{readLedger,mutateLedger}=await import('/src/data/expenseLedger.ts'),{managementProfitability}=await import('/src/domain/managementProfitability.ts'),{readAccountingSnapshot}=await import('/src/data/accountingSnapshot.ts'),{accountingBundle}=await import('/src/domain/accountingBundle.ts'),{shareMessage,directWhatsApp,nativePdfShare,shareSubject}=await import('/src/domain/share.ts'),{renderPdf}=await import('/src/pdf/render.ts'),{encryptBackup,decryptBackup}=await import('/src/data/encryptedBackup.ts');
 const day=localDate(),ts=new Date().toISOString(),year=Number(day.slice(0,4)),check=(ok,m)=>{if(!ok)throw Error(m)},eq=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m+' '+JSON.stringify(a)+' != '+JSON.stringify(b));
 const started=performance.now(),steps=[],step=async(name,fn)=>{const t=performance.now();const v=await fn();steps.push({name,ms:Math.round((performance.now()-t)*100)/100});return v};
 const repo=new Repository('c0-hestia-'+crypto.randomUUID()),company={...defaultCompany(year),name:'HESTIA DEMO FICTIVE',address:'Adresse fictive',onboardingCompleted:true},client={id:'c0-client',name:'Client test',company:'',address:'Adresse test',ice:'',ifNumber:'',phone:'',email:'',usageCount:0,createdAt:ts,updatedAt:ts};
 const seed=parseBackup({version:8,exportedAt:ts,company,documents:[],clients:[client],catalog:[],counters:[],ledger:{version:1,revision:0,suppliers:[],expenses:[]},modules:{version:1,revision:1,enabled:{finance:true,expenses:true,assistant:false}},projects:{version:1,revision:0,enabled:false,state:{version:1,revision:0,projects:[],links:[]}},costs:emptyCostRegistry()});
 await step('initialize isolated fixture',()=>initializeRelease(seed,repo));check(DB_VERSION===10,'DB10');
 const project=async command=>mutateProjects(repo,(await readProjects(repo)).revision,command),cost=async command=>mutateCosts(repo,await readCostWorkspace(repo),command);
 await step('enable projects',()=>project({kind:'ENABLE',enabled:true}));
 await step('enable profitability',()=>cost({kind:'ENABLE',enabled:true}));
 await step('create dossier',()=>project({kind:'PROJECT',command:{kind:'CREATE',id:'salon',clientId:client.id,title:'Salon sur mesure fictif',description:'C0'}}));
 const link=d=>project({kind:'PROJECT',command:{kind:'LINK',projectId:'salon',documentId:d.id}});
 const draft=newDocument('DEVIS',20);draft.client=client.name;draft.clientId=client.id;draft.clientAddress=client.address;draft.object='Fabrication salon sur mesure';draft.lines[0].designation='Salon sur mesure';draft.lines[0].unit='Forfait';draft.lines[0].unitPriceHT=18000;
 const quote=await step('finalize quote',()=>repo.finalize(draft,company));await step('link quote',()=>link(quote));
 await step('manual forecast snapshot',()=>cost({kind:'HISTORY',command:{kind:'SNAPSHOT',id:'forecast',documentId:quote.id,reason:'Estimation fictive 7800+2800+2200+800+1000',reviewedComplete:true,lines:[{lineId:quote.lines[0].id,source:{kind:'MANUAL',certainty:'ESTIMATED',totalCents:1460000,note:'Cinq coûts agrégés manuellement'}}]}}));
 const report=async()=>{const w=await readCostWorkspace(repo);return managementProfitability(w.documents,w.refs,w.registry.history,w.registry.allocations,w.registry.reviews??[],day)};
 const estimate=(await report()).report.quoted;eq([estimate.revenueCents,estimate.projectedMarginCents,estimate.confirmedMarginCents],[1800000,340000,null],'estimated quote');
 const pdf=renderPdf(quote,company,company.pdfTemplate).pdf.output('blob');check(pdf.size>1000&&(await pdf.slice(0,5).text())==='%PDF-','PDF generated');
 const message=shareMessage(quote,company);check(message.includes(quote.number)&&message.includes(quote.object),'prefilled share');const wa=new URL(directWhatsApp(message));check(wa.hostname==='wa.me'&&wa.searchParams.get('text')===message,'text only link');
 const file=new File([pdf],'demo.pdf',{type:'application/pdf'});let intercepted=false;const share=await nativePdfShare({canShare:data=>data.files[0]===file,share:async data=>{intercepted=data.files[0]===file&&data.text===message}},file,shareSubject(quote,company),message);check(share==='shared'&&intercepted,'native share mocked');
 const blConversion=await step('convert quote to delivery',()=>repo.convert(quote.id,'BL'));check(blConversion.kind==='created','BL conversion');
 const bl=await step('finalize delivery',()=>repo.finalize(blConversion.document,company,blConversion.document));await step('link delivery',()=>link(bl));
 const conversion=await step('convert quote to invoice',()=>repo.convert(quote.id,'FACTURE'));check(conversion.kind==='created','invoice conversion');
 let invoice=await step('finalize invoice',()=>repo.finalize(conversion.document,company,conversion.document));await step('link invoice',()=>link(invoice));
 eq(currentInvoiceBalance(invoice,day),{total:2160000,paid:0,remaining:2160000},'invoice TTC');
 invoice=await step('first invoice receipt',()=>repo.payment(invoice.id,{amount:8640,date:day,method:'CASH'},invoice));eq(currentInvoiceBalance(invoice,day),{total:2160000,paid:864000,remaining:1296000},'partial receipt');
 const rows=[['Matières',8400,'PURCHASE'],['Main oeuvre imputable',2800,'SERVICES'],['Sous-traitance',2200,'SERVICES'],['Transport',800,'TRANSPORT'],['Charge directe justifiée',1000,'OTHER']];
 for(const [i,[label,amount,category]] of rows.entries()){const expense={id:'exp'+i,date:day,label,category,supplierId:'',supplierName:'',reference:'',status:'RECORDED',totalCents:amount*100,htCents:amount*100,payments:[]};await step('record expense '+i,async()=>mutateLedger(repo,(await readLedger(repo)).revision,{kind:'expense',expense}));await step('allocate expense '+i,()=>cost({kind:'ALLOCATION',command:{kind:'ALLOCATE',allocation:{id:'alloc'+i,expenseId:expense.id,target:{kind:'PROJECT',id:'salon'},amountCents:amount*100,note:'Fictif, coût direct imputable'}}}));}
 let beforeReview=(await report()).projects.find(x=>x.id==='salon').summary;eq(beforeReview.confirmedMarginCents,null,'no premature confirmed margin');
 invoice=await step('final invoice receipt',()=>repo.payment(invoice.id,{amount:12960,date:day,method:'BANK_TRANSFER'},invoice));check(invoice.status==='PAID','invoice paid');eq(currentInvoiceBalance(invoice,day),{total:2160000,paid:2160000,remaining:0},'settlement');
 await step('explicit completeness review',()=>cost({kind:'REVIEW',review:{id:'review',target:{kind:'PROJECT',id:'salon'},reason:'Cinq coûts réels synthétiques vérifiés'}}));
 const final=await report(),margin=final.projects.find(x=>x.id==='salon').summary;eq([margin.revenueCents,margin.confirmedCostCents,margin.confirmedMarginCents,margin.confirmedRateBps],[1800000,1520000,280000,1556],'project margin');eq(final.consolidated.summary.confirmedMarginCents,280000,'no double count consolidated');eq(final.report.invoiced.confirmedMarginCents,null,'invoice cost not fabricated');
 const snapshot=await step('accounting snapshot',()=>readAccountingSnapshot(repo,day,day,day)),t=snapshot.pack.totals;
 eq([t.salesHTCents,t.salesTTCCents,t.purchasesHTCents,t.purchasesTTCCents,t.receiptsCents,t.disbursementsCents],[1800000,2160000,1520000,1520000,2160000,0],'accounting totals');
 eq([snapshot.pack.sales.length,snapshot.pack.purchases.length,snapshot.pack.receipts.length],[1,5,2],'accounting counts');
 const bundle=await step('accounting ZIP',()=>accountingBundle(snapshot));check(bundle.bytes[0]===80&&bundle.bytes[1]===75&&bundle.manifest.files.length===6,'ZIP structure');
 const backup=await exportBackup(repo),secret='Synthetic C0 test secret 2026';const enc=await step('encrypted backup',()=>encryptBackup(backup,secret)),fresh=new Repository('c0-fresh-'+crypto.randomUUID());await step('restore fresh isolated database',async()=>initializeRelease(await decryptBackup(enc,secret),fresh));
 const restored=await exportBackup(fresh);const canon=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);for(const k of ['documents','projects','costs','ledger'])check(canon(backup[k])===canon(restored[k]),'restored '+k);
 return {syntheticOnly:true,quoteNumber:quote.number,deliveryNumber:bl.number,invoiceNumber:invoice.number,quoteHT:1800000,estimateCost:1460000,estimateMargin:340000,actualCost:1520000,actualMargin:280000,marginBps:1556,invoiceTTC:2160000,partialReceipt:864000,balanceAfterPartial:1296000,finalBalance:0,accounting:t,manualShareLink:true,nativeShareMocked:true,actualWhatsAppSend:false,zipBytes:Array.from(bundle.bytes),steps,elapsedMs:Math.round(performance.now()-started)};
 });
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);fs.writeFileSync(out+'/actual.zip',Buffer.from(result.zipBytes));delete result.zipBytes;fs.writeFileSync(out+'/report.json',JSON.stringify({pass:true,engine,...result,errors,external},null,2));console.log('C0_HESTIA_PASS',JSON.stringify(result));await context.close()
}finally{await browser?.close();server.kill()}
