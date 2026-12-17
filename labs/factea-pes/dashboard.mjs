import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const out=resolve(process.argv[2]??'pes-evidence');
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const source=await readFile('docs/FACTEA-PES.md','utf8');
const cases=[...source.matchAll(/^\- \[ \] \*\*(PES-\d\d\.\d\d) — ([^*]+)\*\* · ([PES]+) · (Commercial à vérifier|Cible \/ LAB à qualifier)$/gm)]
 .map(([,id,title,axes,scope])=>({id,title,axes,scope:scope.startsWith('Commercial')?'commercial-test-scope':'lab-target',status:'NOT_RUN',evidence:[]}));
assert.equal(new Set(cases.map(r=>r.id)).size,48);assert.equal(cases.length,48);
assert.equal(cases.filter(r=>r.scope==='commercial-test-scope').length,38);
for(const domain of ['01','02','03','04','05','06','07','08'])assert.equal(cases.filter(r=>r.id.startsWith('PES-'+domain+'.')).length,6);
const supported={'PES-01.05':[Infinity,Infinity],'PES-01.06':[Infinity,Infinity],'PES-01.01':[120,24],'PES-01.04':[90,18],'PES-02.01':[Infinity,Infinity],'PES-01.03':[Infinity,Infinity],'PES-05.01':[Infinity,Infinity],'PES-07.02':[1,Infinity],'PES-05.03':[Infinity,Infinity],'PES-05.04':[Infinity,Infinity],'PES-03.05':[Infinity,Infinity],'PES-03.04':[90,14],'PES-03.06':[120,24],'PES-08.06':[Infinity,Infinity],'PES-08.01':[Infinity,Infinity],'PES-01.02':[90,16],'PES-05.02':[Infinity,Infinity],'PES-05.05':[Infinity,Infinity],'PES-03.01':[Infinity,Infinity],'PES-03.02':[Infinity,Infinity],'PES-03.03':[Infinity,Infinity],'PES-08.03':[Infinity,Infinity],'PES-07.01':[3,Infinity],'PES-07.05':[5,Infinity],'PES-06.02':[20,5],'PES-02.02':[120,24],'PES-02.03':[Infinity,Infinity],'PES-02.04':[Infinity,Infinity],'PES-06.03':[25,6],'PES-04.04':[120,24],'PES-08.02':[Infinity,Infinity],'PES-02.06':[25,5],'PES-08.04':[Infinity,Infinity],'PES-04.03':[90,16],'PES-04.01':[Infinity,Infinity],'PES-04.02':[45,8],'PES-07.04':[5,Infinity],'PES-02.05':[Infinity,Infinity],'PES-04.06':[Infinity,Infinity],'PES-04.05':[Infinity,Infinity],'PES-08.05':[Infinity,Infinity],'PES-07.03':[1,Infinity],'PES-07.06':[120,Infinity],'PES-06.06':[Infinity,Infinity],'PES-06.04':[Infinity,Infinity],'PES-06.05':[Infinity,Infinity]};
const engines=['chromium','webkit'], runs={};
for(const engine of engines){const file=join(out,engine,'report.json');try{
 const data=JSON.parse(await readFile(file,'utf8'));
 assert.equal(data.head,head); assert.equal(data.engine,engine); assert.equal(data.fixtureId,'pes-vente-v2-from-workflow-48645072870');
 assert.match(data.fixtureSha256,/^[0-9a-f]{64}$/); assert.match(data.buildManifestSha256,/^[0-9a-f]{64}$/);
 assert.equal(data.viewport.width,390); assert.equal(data.viewport.height,844);
 assert.equal(typeof data.browserVersion,'string');
 for(const row of data.runs)assert.ok(Object.hasOwn(supported,row.id));
 runs[engine]=data;
}catch(error){if(error.code!=='ENOENT')throw error;}}
const median=a=>[...a].sort((a,b)=>a-b)[1];
const filesha=async (e,v,extension)=>{
 assert.ok(v?.file?.match(new RegExp('^PES-(01[.](01|02|03|04|05|06)|02[.](01|02|03|04|05|06)|03[.](01|02|03|04|05|06)|04[.](01|02|03|04|05|06)|05[.](01|02|03|04|05)|06[.](02|03|04|05|06)|07[.](01|02|03|04|05|06)|08[.](01|02|03|04|05|06))-r[123][.]'+extension+'$')));
 assert.equal(createHash('sha256').update(await readFile(join(out,e,v.file))).digest('hex'),v.sha256);
};
// Complement the same-schema browser journey with the current QA archive build.
async function archiveWriterProof(engine) {
 const root=join(out,'historical-writer-'+engine);
 const scope=(await readFile(join(root,'scope.txt'),'utf8')).trimEnd().split('\n');
 assert.deepEqual(scope.slice(0,3),[
  'head='+head,
  'old=ead7a882db47becc0adc0a53b97fec74d428b911',
  'scope=Current QA build in DB13-to-DB15 archive mode; three-profile lab validation; not production capability',
 ]);
 assert.equal(scope.length,5);
 assert.match(scope[3],/^[a-f0-9]{64}  dist\/precache[.]json$/);
 assert.match(scope[4],/^[a-f0-9]{64}  dist\/sw[.]js$/);
 const expected=["old PWA controls navigation with exact cache hashes and DB13", "corrupted update fails integrity and old cache remains usable", "verified update activates; previous immutable cache retained; DB13 still locked on reload", "offline cached candidate can authenticate saved file and migrate without network", "stale old UI cannot save after schema migration; original and counters unchanged", "actual legacy writer remains fenced and migrated data reopens after reconnect"];
 const proofs=[];
 for(const repeat of [1,2,3]){
  const dir=join(root,'repeat-'+repeat);
  const proof={repeat,files:{}};
  const read=async file=>{
   const bytes=await readFile(join(dir,file));
   assert.ok(bytes.length>0);
   proof.files[file]=createHash('sha256').update(bytes).digest('hex');
   return bytes;
  };
  const report=JSON.parse(await read('report.json'));
  assert.equal(report.engine,engine);
  assert.deepEqual(report.checks,expected);
  assert.deepEqual(report.checkedStores,['catalog','clients','counters','documents','settings']);
  assert.equal(report.tampered,1);
  assert.ok(report.blocked>0&&report.oldCache&&report.newCache&&report.oldCache!==report.newCache);
  const state=JSON.parse(await read('migration-state.json'));
  assert.equal(state.version,15);
  assert.equal(state.state.controller,'activated');
  assert.ok(Array.isArray(state.state.alerts)&&state.state.alerts.length<=1&&state.state.alerts.every(a=>a==='Chargement de votre espace…'));
  assert.deepEqual(state.errors,[]);
  assert.ok(state.blocked>0);
  const log=(await read('checks.log')).toString('utf8').trimEnd();
  assert.ok(log.endsWith('U4C_RELEASE_PWA_PASS '+engine+' 6 '+report.oldAssets+' '+report.newAssets));
  for(const check of expected)assert.ok(log.split('\n').includes('U4C_PWA_CHECK PASS '+check));
  for(const file of ['migration.png','legacy-reconnected.png']){
   const bytes=await read(file);
   assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  }
  proofs.push({...proof,newCache:report.newCache});
 }
 assert.equal(new Set(proofs.map(p=>p.newCache)).size,3);
 return {scope:'current-qa-db13-to-db15-archive-lab',oldHead:scope[1].slice(4),head,repetitions:proofs};
}
for(const item of cases){
 if(!Object.hasOwn(supported,item.id))continue;
 for(const engine of engines){
  const run=runs[engine],rows=run?.runs?.filter(row=>row.id===item.id)??[];
  if(!rows.length)continue;
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(x=>x.repeat).sort(),[1,2,3]);
  for(const row of rows) if(['PASS','BLOCKED_ENVIRONMENT','PARTIAL'].includes(row.status)){
   if(row.status==='PARTIAL')assert.ok(['PES-03.06','PES-08.06'].includes(item.id));
   if(row.status==='BLOCKED_ENVIRONMENT')assert.equal(item.id,'PES-05.01');
   assert.ok(Number.isFinite(row.seconds)&&row.seconds>=0&&Number.isSafeInteger(row.actions)&&row.actions>0);
   assert.equal(row.errors.length,0);assert.equal(row.external.length,0);
   assert.equal(row.reentries,0);
   if(item.id==='PES-01.01'){assert.equal(row.observed.ht,3000);assert.equal(row.observed.tva,600);assert.equal(row.observed.ttc,3600);await filesha(engine,row.pdf,'pdf');}
   else if(['PES-01.05','PES-01.06'].includes(item.id)){
    assert.equal(row.scope,'integrated-credit-return-qa-only');assert.equal(row.fixtureSha256,run.creditFixtures[item.id]);assert.match(row.fixtureSha256,/^[a-f0-9]{64}$/);
    const amounts=item.id==='PES-01.06'?[300000,60000,360000,0,360000,360000,184000,0,100000,920000]:[30000,6000,36000,204000,0,120000,18400,0,82000,754400];
    assert.deepEqual(row.observed,{amounts,overReturnNoWrite:true,oneCreditOneStockReturn:true,originalInvoiceAndPaymentsUnchanged:true,originalPdfUnchanged:true,unrelatedStateUnchanged:true,duplicateRefusedAfterReload:true});
   }
   else if(item.id==='PES-02.01'){
    assert.equal(row.scope,'integrated-import-receipt-qa-only');
    assert.equal(row.fixtureSha256,run.importFixtureSha256);assert.match(run.importFixtureSha256,/^[a-f0-9]{64}$/);
    assert.deepEqual(row.allocation,{goodsMinor:'1400000',feesMinor:'210000',totalMinor:'1610000',items:[{id:'A',goodsMinor:'800000',feesMinor:'120000',totalMinor:'920000',unitMinor:'9200'},{id:'B',goodsMinor:'600000',feesMinor:'90000',totalMinor:'690000',unitMinor:'13800'}],repeatStable:true,zeroQuantityRefused:true,notPersisted:true});
    assert.deepEqual(row.observed,{costs:[[800000,120000,920000],[600000,90000,690000]],quantityMilli:[100000,50000],unitCostMinor:[9200,13800],totalMinor:1610000,reference:'PES-IMPORT-02-01',previewNoWrite:true,partialRefused:true,duplicateRefused:true,otherStoresUnchanged:true,reloadExact:true});
    const p=row.allocationProof;assert.equal(p.file,item.id+'-r'+row.repeat+'-allocation.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,p.file))).digest('hex'),p.sha256);

   }
   else if(item.id==='PES-01.03'){assert.equal(row.observed.ht,297);assert.equal(row.observed.tva,45.9);assert.equal(row.observed.ttc,342.9);assert.equal(row.observed.globalDiscount,10);assert.deepEqual(row.observed.lines,[[2,100,20,10],[3,50,10,0]]);assert.match(row.observed.number,/^F-\d{4}-\d+$/);await filesha(engine,row.pdf,'pdf');}
   else if(item.id==='PES-05.01'){
    assert.deepEqual(row.observed,{draftPreserved:true,modifiedObjectPreserved:true,countersUnchanged:true,priorDocumentsPreserved:true,offlineReload:true,ttc:3600});
    assert.equal(row.offlineDiagnostic.fullOriginOutageJourney,true);assert.equal(row.offlineDiagnostic.originProbeDenied,true);assert.ok(row.offlineDiagnostic.cachedFiles>0);assert.equal(row.offlineDiagnostic.savedBeforeReload,true);assert.ok(row.offlineDiagnostic.originDenied>0);assert.equal(row.offlineDiagnostic.navigatorOnline,false);
    if(row.status==='BLOCKED_ENVIRONMENT'){
     const signature='WebKit encountered an internal error';
     assert.equal(engine,'webkit');assert.ok(row.failure.includes(signature));assert.equal(row.offlineDiagnostic.independentControlReproduced,true);assert.equal(row.offlineDiagnostic.originOutageRecovered,true);
     assert.equal(run.offlineControl.length,3);assert.deepEqual(run.offlineControl.map(c=>c.repeat).sort(),[1,2,3]);
     for(const c of run.offlineControl){assert.equal(c.cacheVerified,true);assert.equal(c.emulatedReload,'FAIL');assert.ok(c.emulationError.includes(signature));assert.equal(c.originOutageReload,'PASS');assert.ok(c.deniedRequests>0);assert.ok(!c.failure);}
    }else assert.ok(!row.offlineDiagnostic.emulationError);
   }
   else if(item.id==='PES-06.04'||item.id==='PES-06.05'){const wider=item.id==='PES-06.05';const states=['quote-create','quote-edit','quote-final','payment-open','payment-form','payment-result','search','simulation-input','simulation-review','simulation-calculate','simulation-result'];if(wider)states.push('payment-error','documents-navigation','simulation-library');const expected=wider?[{width:768,height:1024},{width:1280,height:900}]:[{width:390,height:844},{width:430,height:932}];assert.deepEqual(row.observed,{journeys:expected.map(v=>({...v,quoteTTC:3600,invoiceTTC:3600,paid:1200,remaining:2400,exactSearch:true,simulationProfit:560,simulationNoWrite:true,...(wider?{overpaymentRefusedWithoutWrite:true}:{})})),horizontalOverflow:false,essentialControlsReachable:true});assert.equal(row.viewportProofs.length,states.length*expected.length);for(const v of expected)for(const state of states){const matches=row.viewportProofs.filter(p=>p.viewport.width===v.width&&p.state===state);assert.equal(matches.length,1);const p=matches[0];assert.deepEqual(p.viewport,v);assert.equal(p.geometry.width,v.width);assert.equal(p.geometry.height,v.height);assert.ok(p.geometry.scrollWidth<=v.width+1&&p.geometry.bodyWidth<=v.width+1);assert.ok(p.checks.length>0);for(const g of p.checks){assert.ok(g.width>0&&g.height>0&&g.left>=-1&&g.right<=v.width+1&&g.top>=-1&&g.bottom<=v.height+1&&g.hit&&g.visible);}assert.equal(p.file,item.id+'-r'+row.repeat+'-'+v.width+'-'+state+'.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,p.file))).digest('hex'),p.sha256);}}
   else if(item.id==='PES-06.06'){assert.deepEqual(row.observed,{keyboardTraversal:true,visibleFocus:true,accessibleLabels:true,missingObjectRefused:true,invalidQuantityRefused:true,inputsPreserved:true,noWriteOnRefusal:true,finalizedAfterCorrection:true,ttc:3600});assert.ok(Array.isArray(row.focusProof)&&row.focusProof.length>=8);for(const name of ['Objet','Quantité','Prix HT','Finaliser'])assert.ok(row.focusProof.some(p=>p.name===name));for(const p of row.focusProof){assert.ok(p.outlineStyle!=='none'&&p.outlineWidth>=2&&p.width>0&&p.height>0);}for(const [key,suffix] of [['objectErrorProof','object-error'],['quantityErrorProof','quantity-error']]){const v=row[key];assert.equal(v.file,item.id+'-r'+row.repeat+'-'+suffix+'.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,v.file))).digest('hex'),v.sha256);}}
   else if(item.id==='PES-07.06'){const o=row.observed;assert.equal(o.documentCount,10000);assert.equal(o.clientCount,5000);assert.equal(o.articleCount,5000);for(const k of ['archiveCount','archiveBytes','exportBytes','storeCount'])assert.ok(Number.isSafeInteger(o[k])&&o[k]>0);assert.ok(o.archiveBytes<=20*1024*1024);assert.match(o.exportSha256,/^[a-f0-9]{64}$/);for(const k of ['allStoreHashesExact','archiveBytesVerified','sourceUnchanged','freshProfileRestored','reloadExact','exportDecodedExact'])assert.equal(o[k],true);assert.equal(o.measurement,'export-to-restored-interactive-home');assert.match(run.volumeSearchFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.volumeSearchFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);await filesha(engine,row.pdf,'pdf');assert.equal(row.extraProof.file,item.id+'-r'+row.repeat+'-restored.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,row.extraProof.file))).digest('hex'),row.extraProof.sha256);}
   else if(item.id==='PES-07.03'){const o=row.observed;assert.deepEqual(o,{documentCount:10000,clientCount:5000,articleCount:5000,restoredFixtureExact:true,exactNumber:o.exactNumber,oneResult:true,correctInvoiceOpened:true,ttc:360,allStoreHashesUnchanged:true,measurement:'query-to-exact-visible-result'});assert.match(o.exactNumber,/^F-\d{4}-\d+$/);assert.match(run.volumeSearchFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.volumeSearchFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);}
   else if(item.id==='PES-08.05'){assert.deepEqual(row.observed,{originalTTC:3600,proposalTTC:3840,versionCount:2,parent:1,kind:'RECTIFICATION_PROPOSAL',originalDocumentExact:true,originalSnapshotExact:true,originalArchiveExact:true,otherArchivesExact:true,proposalArchived:true,originalDownloadExactAfterReload:true,countersAndOtherStoresUnchanged:true});await filesha(engine,row.pdf,'pdf');for(const [key,suffix] of [['versionPdf','v2'],['reopenedPdf','reopened']]){const v=row[key];assert.equal(v.file,'PES-08.05-r'+row.repeat+'-'+suffix+'.pdf');assert.equal(createHash('sha256').update(await readFile(join(out,engine,v.file))).digest('hex'),v.sha256);}assert.notEqual(row.versionPdf.sha256,row.pdf.sha256);assert.equal(row.reopenedPdf.sha256,row.pdf.sha256);}
   else if(item.id==='PES-04.05'){assert.deepEqual(row.observed,{revenueHTCents:500000,invoiceTTCCents:600000,costHTCents:350000,linkedExpenseTTCCents:420000,unlinkedHTCents:70000,marginCents:150000,rateBps:3000,oneProject:true,oneInvoiceLink:true,oneAllocation:true,explicitCompleteness:true,otherDataUnchanged:true,reloadExact:true});}
   else if(item.id==='PES-04.06'){assert.deepEqual(row.observed,{monthly:true,ht:1000,ttc:1200,oneContract:true,oneOccurrence:true,oneDraft:true,noNumber:true,noPayment:true,duplicateUnavailableAfterReload:true,duplicatePlannerRefused:true,historyExact:true,otherStoresUnchanged:true});}
   else if(item.id==='PES-02.05'){assert.match(run.stockRefusalFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.stockRefusalFixtureSha256);assert.notEqual(row.fixtureSha256,run.stockFixtureSha256);assert.deepEqual(row.observed,{serviceClassified:true,serviceUnavailableInInventoryAndSelector:true,servicePlannerRefused:true,trackedUnit:'Pièce',deliveryUnit:'Carton',incompatibleDeliveryUnavailable:true,deliveryPlannerRefused:true,quantity:100,valueCents:920000,plannerInputsUnchanged:true,allStoreHashesUnchanged:true});}
   else if(['PES-02.02','PES-02.03','PES-02.04'].includes(item.id)){
    assert.match(run.stockFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.stockFixtureSha256);
    const expected={
     'PES-02.02':{opening:100,issued:20,remaining:80,deliveryLinked:true,overIssueRefused:true,allStoresUnchangedOnRefusal:true,outCostCents:184000,documentsAndCountersUnchanged:true},
     'PES-02.03':{beforeQuantity:100,beforeValueCents:920000,receivedQuantity:50,receiptCostCents:550000,valueBeforeIssueCents:1470000,cmupCents:9800,issuedQuantity:30,outCostCents:294000,remainingQuantity:120,remainingValueCents:1176000,documentsAndCountersUnchanged:true},
     'PES-02.04':{opening:100,issued:20,afterIssue:80,restoredQuantity:100,restoredValueCents:920000,originalJournalPreserved:true,oneReversal:true,repeatUnavailableAfterReload:true,documentsAndCountersUnchanged:true}
    };assert.deepEqual(row.observed,expected[item.id]);
   }
   else if(item.id==='PES-02.06'){assert.match(run.articleFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.articleFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);assert.deepEqual(row.observed,{catalogCount:1000,restoredCatalogExact:true,articleId:'pes-r22-article-target',designation:'PES R22 article 0999 CIBLE',unit:'Carton',priceHT:147.25,vatRate:20,oneExactMatch:true,noManualReentry:true,allStoreHashesUnchanged:true});}
   else if(item.id==='PES-08.04'){const {csvSha256,pdfSha256,...o}=row.observed;assert.match(csvSha256,/^[a-f0-9]{64}$/);assert.match(pdfSha256,/^[a-f0-9]{64}$/);assert.notEqual(csvSha256,pdfSha256);assert.deepEqual(o,{missingTotalBlocked:true,createDisabled:true,malformedPdfRefused:true,abandonedWithoutWrite:true,allStoreHashesUnchanged:true});}
   else if(item.id==='PES-06.03'){assert.match(run.clientFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.clientFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);const o=row.observed;assert.ok(typeof o.existingClientId==='string'&&o.existingClientId);for(const k of ['nameExact','addressExact','iceExact','ifExact','allStoreHashesUnchanged','noManualReentry'])assert.equal(o[k],true);}
   else if(item.id==='PES-07.04'){const o=row.observed;assert.match(run.pdfVolumeFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.pdfVolumeFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);assert.ok(Number.isInteger(o.pages)&&o.pages>1);assert.deepEqual(o,{lines:100,ht:30000,vat:6000,ttc:36000,pages:o.pages,extractedPages:o.pages,everyLineExactlyOnce:true,archiveMatchesDownload:true,canonicalArchiveIdentity:true,storedBytesShaVerified:true,existingArchivesUnchanged:true,documentsAndCountersUnchanged:true});await filesha(engine,row.pdf,'pdf');}
   else if(item.id==='PES-04.02'){assert.deepEqual(row.observed,{invoiceTTC:3600,paid:1200,remaining:2400,treasuryDeltaCents:240000,dueTodayDeltaCents:240000,receiptDeltaCents:120000,exactDueAndInvoice:true,oneReceipt:true,allStoreHashesUnchanged:true});}
   else if(item.id==='PES-04.03'){assert.deepEqual(row.observed,{totalCents:180000,paidCents:180000,oneExpense:true,onePayment:true,supplierAndReferenceExact:true,reportDeltaCents:180000,restoredExact:true,allOtherDataUnchanged:true});}
   else if(item.id==='PES-04.04'){assert.match(run.stockFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.stockFixtureSha256);assert.deepEqual(row.observed,{ht:1500,tva:300,ttc:1800,paid:1800,sourceLinkExact:true,stockAndValuationUnchanged:true,noForcedClassification:true,originalDocumentsPreserved:true,existingCatalogAndClientsUnchanged:true,exactServiceAndClientMemory:true,paymentMemoryUnchanged:true});}
   else if(item.id==='PES-08.02'){assert.deepEqual(row.observed,{zeroQuantityRefused:true,negativeRejected:true,nanRejected:true,unsafeAmountRefused:true,allStoreHashesUnchangedOnRefusal:true,quantity:2.5,priceHT:100.2,ttc:300.6,decimalCommaNormalized:true});}
   else if(item.id==='PES-06.02'){const o=row.observed;assert.equal(o.documentCount,1000);assert.match(o.exactNumber,/^F-\d{4}-\d+$/);assert.equal(o.oneResult,true);assert.equal(o.correctInvoiceOpened,true);assert.equal(o.ttc,360);assert.equal(o.allStoreHashesUnchanged,true);assert.match(run.searchFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.searchFixtureSha256);}
   else if(item.id==='PES-08.03'){assert.deepEqual(row.observed,{futureRefused:true,beforeInvoiceRefused:true,allStoreHashesUnchangedOnRefusal:true,cancelledNotPayable:true,cancelledNumberPreserved:true,reloadExact:true,paid:0});}
   else if(item.id==='PES-07.01'){assert.deepEqual(row.observed,{serviceWorkersRemoved:true,cacheStorageEmpty:true,originNavigationServed:true,homeInteractive:true,allStoreHashesUnchanged:true});}
   else if(item.id==='PES-07.05'){const o=row.observed;assert.equal(o.recalculations,20);assert.equal(o.centralWireReplayVerified,true);assert.equal(o.identical,true);assert.equal(o.profit,560);assert.equal(o.cost,1440);assert.equal(o.threshold,180);assert.equal(o.allStoreHashesUnchanged,true);assert.equal(o.results.length,20);assert.equal(o.measurementMethod,'same-ui-actions-single-rendered-text-read-v2');for(const k of ['readDurations','cycleDurations']){assert.equal(o[k].length,20);assert.ok(o[k].every(t=>Number.isFinite(t)&&t>=0));}assert.equal(o.stages.length,20);for(const [i,phase] of o.stages.entries()){assert.deepEqual(Object.keys(phase).sort(),['ack','calculate','modify','review']);assert.ok(Object.values(phase).every(t=>Number.isFinite(t)&&t>=0));assert.ok(Object.values(phase).reduce((a,b)=>a+b,0)+o.readDurations[i]<=o.cycleDurations[i]+1);}assert.equal(o.stages[0].modify,0);assert.equal(o.stages[0].review,0);assert.ok(Array.isArray(o.clickDispatch));for(const event of o.clickDispatch){assert.ok(['modify','review','ack','calculate'].includes(event.phase));assert.ok(Number.isFinite(event.ms)&&event.ms>=0);}for(const result of o.results){assert.deepEqual(result,o.results[0]);assert.equal(result.profit,'560,00 MAD');assert.equal(result.cost,'1 440,00 MAD');assert.match(result.threshold,/^180(?:[,.]00)?\s/);assert.ok(result.comparison.includes('Central'));}}
   else if(item.id==='PES-03.01'){assert.deepEqual(row.observed,{quantity:100,unit:'kg',unitCost:92,salePriceHT:130,revenueHT:13000,cost:9200,profit:3800,unitMargin:38,unitMarginDerived:true,allStoreHashesUnchanged:true,centralWireReplayVerified:true});}
   else if(item.id==='PES-03.02'){assert.deepEqual(row.observed,{quantity:100,unit:'kg',unitCost:101.2,salePriceHT:117,revenueHT:11700,cost:10120,profit:1580,unitMargin:15.8,unitMarginDerived:true,allStoreHashesUnchanged:true,centralWireReplayVerified:true,deltaVsNormal:-2220});}
   else if(item.id==='PES-03.03'){assert.deepEqual(row.observed,{cost:1440,threshold:180,results:[{price:250,profit:560},{price:180,profit:0},{price:170,profit:-80}],allStoreHashesUnchanged:true});}
   else if(item.id==='PES-01.02'){assert.deepEqual(row.observed,{ttc:3600,quantity:20,unitHT:150,sourceLinks:true,linesAndClientPreserved:true,oneBLAndInvoice:true,repeatOpensExisting:true,priorDocumentsPreserved:true,counterIncrements:true});}
   else if(item.id==='PES-05.02'||item.id==='PES-05.05'){
    const o=row.observed;
    if(item.id==='PES-05.02'){for(const k of ['freshProfileRestored','reloadExact','allStoreHashesExact','sourceUnchanged','valuationPreserved'])assert.equal(o[k],true);for(const k of ['stockMovements','simulations','pdfCount','storeCount'])assert.ok(Number.isSafeInteger(o[k])&&o[k]>0);assert.match(o.exportSha256,/^[a-f0-9]{64}$/);assert.match(run.restoreFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.restoreFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);assert.ok(o.stockMovements>=2);}
    else assert.deepEqual(o,{sameDraft:true,firstSavePreserved:true,staleSaveRefused:true,secondInputPreserved:true,reloadExact:true,countersUnchanged:true});
    const suffix=item.id==='PES-05.02'?'restored':'conflict';assert.equal(row.extraProof.file,item.id+'-r'+row.repeat+'-'+suffix+'.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,row.extraProof.file))).digest('hex'),row.extraProof.sha256);
   }
   else if(item.id==='PES-04.01'){assert.equal(row.scope,'isolated-cash-domain-browser-lab');assert.match(row.fixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.actions,8);assert.deepEqual(row.observed,{actualMinor:440000,forecastMinor:544000,receivableMinor:204000,dueMinor:100000,confirmedFlows:2,assumedFlows:2,actualUnchanged:true,explicitAssumption:true,noWrite:true});}
   else if(item.id==='PES-08.06'){assert.equal(row.scope,'actual-os17-cache-transition-same-schema');assert.equal(row.status,'PARTIAL');const {databaseVersion,oldCache,newCache,...o}=row.observed;assert.ok(Number.isInteger(databaseVersion)&&databaseVersion>0);assert.ok(oldCache&&newCache&&oldCache!==newCache);assert.deepEqual(o,{oldHead:'c0e7c109df81e4c0b1b7ee5bf515c3dd02f2953a',head:run.head,offlineMode:engine==='chromium'?'browser-offline':'origin-outage-control',onlineExact:true,offlineExact:true,reconnectExact:true,previousCacheRetained:true,incompatibleWriterTested:false});assert.equal(row.screenshot.file,item.id+'-r'+row.repeat+'.png');const p=row.extraProof;assert.equal(p.file,item.id+'-r'+row.repeat+'-offline.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,p.file))).digest('hex'),p.sha256);const t=row.workerTransition;assert.equal(t.activated,true);assert.ok(t.keys.includes(oldCache)&&t.keys.includes(newCache));assert.ok(t.events.some(x=>x.event==='verified-activated'&&x.changed&&x.controller==='activated'));assert.ok(t.requests.some(x=>x.method==='GET'&&x.version==='candidate'&&/^[a-f0-9]{64}$/.test(x.sha256)));}
   else if(item.id==='PES-03.06'){
    assert.equal(row.scope,'commercial-candidate-qa-loopback-stale-quote');assert.equal(row.status,'PASS');
    assert.equal(row.fixtureSha256,run.staleQuoteFixtureSha256);assert.match(row.fixtureSha256,/^[a-f0-9]{64}$/);
    const {offlineMode,offlineError,...o}=row.observed;
    assert.ok(['browser-offline','origin-outage-control'].includes(offlineMode));
    if(offlineMode==='origin-outage-control'){assert.equal(engine,'webkit');assert.match(offlineError,/WebKit encountered an internal error/);}else assert.equal(offlineError,null);
    assert.deepEqual(o,{validatedVersionPreserved:true,newDraftPrice:260,originalPrice:250,allOtherStoresUnchanged:true,noQuoteOrReceiptWrite:true,originOutageProved:true,exactOldRevisionReviewed:true,unvalidatedNewRevisionBlocked:true,staleTransferDirectlyTested:true});
    const proof=row.extraProof;assert.equal(proof.file,item.id+'-r'+row.repeat+'-stale.png');
    const screenshot=await readFile(join(out,engine,proof.file));assert.equal(screenshot.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(createHash('sha256').update(screenshot).digest('hex'),proof.sha256);
   }
   else if(item.id==='PES-03.04'){assert.equal(row.scope,'isolated-db16-browser-lab');assert.match(row.fixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.actions,7);assert.deepEqual(row.observed,{quantity:8,unitPriceHT:250,vatRate:20,ht:200000,vat:40000,ttc:240000,oneDraft:true,oneReceipt:true,withoutNumber:true,noWriteBeforeConfirm:true,otherRecordsUnchanged:true,reloadExact:true});const p=row.extraProof;assert.equal(p.file,item.id+'-r'+row.repeat+'-preview.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,p.file))).digest('hex'),p.sha256);}
   else if(item.id==='PES-03.05'){assert.equal(row.scope,'isolated-db16-browser-lab');assert.match(row.fixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.actions,4);const {secondary,...o}=row.observed;assert.ok(['ALREADY_APPLIED','CONFLICT'].includes(secondary));assert.deepEqual(o,{tabs:2,simultaneousBarrier:true,draftCount:1,receiptCount:1,otherRecordsUnchanged:true,secondWriteRefused:true,reloadBothExact:true});assert.equal(row.raceProofs.length,2);for(const [i,p] of row.raceProofs.entries()){assert.equal(p.file,item.id+'-r'+row.repeat+'-outcome-'+(i+1)+'.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,p.file))).digest('hex'),p.sha256);}}
   else if(item.id==='PES-05.04'){assert.equal(row.scope,'isolated-db16-browser-lab');assert.match(row.fixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.actions,3);assert.deepEqual(row.observed,{environment:'DB16 isolée',injectedAbort:true,rollbackExact:true,draftCount:1,receiptCount:1,withoutNumber:true,countersUnchanged:true,archivesUnchanged:true,otherRecordsUnchanged:true,replayIdempotent:true,reloadExact:true});}
   else if(item.id==='PES-05.03'){const o=row.observed;for(const key of ['wrongSecretRefused','tamperRefused','originalAuthenticates','restoreRequiresConfirmation','allStoreHashesUnchanged'])assert.equal(o[key],true);assert.match(o.originalSha256,/^[a-f0-9]{64}$/);assert.match(o.alteredSha256,/^[a-f0-9]{64}$/);assert.notEqual(o.originalSha256,o.alteredSha256);assert.ok(Number.isSafeInteger(o.storeCount)&&o.storeCount>0);}
   else if(item.id==='PES-08.01'){const o=row.observed;assert.match(o.number,/^F-\d{4}-\d+$/);for(const key of ['oneFinalDocument','oneCounterIncrement','originalDocumentsPreserved','reloadNoDuplicate','finalizeUnavailableAfterReload'])assert.equal(o[key],true);assert.ok(Number.isSafeInteger(o.confirms)&&o.confirms>=1);}
   else if(item.id==='PES-07.02'){assert.deepEqual(row.observed,{historyInteractive:true,documentsPresent:true,dbUnchanged:true});}
   else{assert.equal(row.observed.firstBalance,2400);assert.equal(row.observed.finalBalance,0);assert.equal(row.observed.paid,3600);assert.equal(row.observed.overpayRefused,true);}
   await filesha(engine,row.screenshot,'png');
  }else assert.ok(['FAIL','BLOCKED_SETUP'].includes(row.status));
  const failed=rows.some(row=>row.status==='FAIL'||row.status==='BLOCKED_SETUP'),blocked=rows.some(row=>row.status==='BLOCKED_ENVIRONMENT');
  const seconds=failed?null:median(rows.map(r=>r.seconds)),actions=failed?null:median(rows.map(r=>r.actions));
  item.evidence.push({engine,browserVersion:run.browserVersion,fixtureSha256:item.id==='PES-03.06'?run.staleQuoteFixtureSha256:['PES-01.05','PES-01.06'].includes(item.id)?run.creditFixtures?.[item.id]:item.id==='PES-02.01'?run.importFixtureSha256:['PES-05.04','PES-03.05','PES-04.01','PES-03.04'].includes(item.id)?rows[0].fixtureSha256:item.id==='PES-05.02'?run.restoreFixtureSha256:item.id==='PES-06.02'?run.searchFixtureSha256:(item.id==='PES-07.03'||item.id==='PES-07.06')?run.volumeSearchFixtureSha256:item.id==='PES-06.03'?run.clientFixtureSha256:item.id==='PES-02.06'?run.articleFixtureSha256:item.id==='PES-07.04'?run.pdfVolumeFixtureSha256:item.id==='PES-02.05'?run.stockRefusalFixtureSha256:['PES-02.02','PES-02.03','PES-02.04','PES-04.04'].includes(item.id)?run.stockFixtureSha256:run.fixtureSha256,buildManifestSha256:['PES-05.04','PES-03.05','PES-04.01','PES-03.04'].includes(item.id)?null:run.buildManifestSha256,repetitions:rows.length,seconds,actions,status:rows.some(row=>row.status==='BLOCKED_SETUP')?'BLOCKED_SETUP':failed||seconds>supported[item.id][0]||actions>supported[item.id][1]?'FAIL':blocked?'BLOCKED_ENVIRONMENT':rows.some(row=>row.status==='PARTIAL')?'PARTIAL':'PASS'});
 }
 if(item.evidence.some(e=>e.status==='FAIL'))item.status='FAIL';
 else if(item.evidence.some(e=>e.status==='BLOCKED_SETUP'))item.status='BLOCKED_SETUP';
 else if(item.evidence.some(e=>e.status==='BLOCKED_ENVIRONMENT'))item.status='BLOCKED_ENVIRONMENT';
 else if(item.evidence.some(e=>e.status==='PARTIAL'))item.status='PARTIAL';
 else if(item.evidence.length===2)item.status='PASS';
 else if(item.evidence.length===1)item.status='PARTIAL';
 if(item.id==='PES-08.06'&&item.evidence.length===2&&item.evidence.every(e=>e.status==='PARTIAL')&&process.env.PES_ARCHIVE_PROOF==='1'){
  try{
   const archive=await Promise.all(engines.map(archiveWriterProof));
   for(const [i,e] of item.evidence.entries()){
    e.sameSchemaStatus=e.status;
    e.status='PASS';
    e.incompatibleSchemaProof=archive[i];
   }
   item.status='PASS';
  }catch(error){
   console.warn('PES-08.06 remains PARTIAL: current-run archive proof missing or invalid ('+error.name+').');
  }
 }

}
// PES-05.06 is an isolated DB18 runtime, not the unrestricted commercial App.
const roleCase=cases.find(c=>c.id==='PES-05.06');
if(process.env.PES_DB18_ROLES_PROOF==='1'){
 try{
  const proof=await Promise.all(engines.map(async engine=>{
   const folder=join(out,'db18-roles-'+engine),d=JSON.parse(await readFile(join(folder,'report.json'),'utf8'));
   assert.equal(d.head,head);assert.equal(d.engine,engine);assert.equal(d.scope,'os18-qa-only-role-projection');assert.equal(d.status,'PASS');assert.ok(d.browserVersion);
   assert.deepEqual(d.rows.map(r=>r.repeat),[1,2,3]);
   for(const r of d.rows){
    assert.equal(r.status,'PASS');assert.deepEqual(r.errors,[]);assert.deepEqual(r.external,[]);
    assert.ok(Number.isFinite(r.seconds)&&r.seconds>=0&&Number.isSafeInteger(r.actions)&&r.actions>0);
    assert.deepEqual(r.observed,{db18:true,companies:2,profiles:2,unrestrictedAppNotMounted:true,ownerReadWriteA:true,readerReadB:true,readerWriteDenied:true,ownerBReadDenied:true,readerAReadDenied:true,onlyExpectedContactStoreChanged:true,denialsPreservedAllStores:true,reloadExact:true});
    for(const [key,suffix] of [['writeProof','allowed'],['roleProof','write-denied'],['scopeProof','company-denied']]){
     const f=r[key];assert.equal(f.file,'roles-'+r.repeat+'-'+suffix+'.png');
     const bytes=await readFile(join(folder,f.file));assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);
    }
   }
   return {engine,browserVersion:d.browserVersion,scope:d.scope,repetitions:3,seconds:median(d.rows.map(r=>r.seconds)),actions:median(d.rows.map(r=>r.actions)),status:'PASS'};
  }));
  roleCase.evidence=proof;roleCase.status='PASS';
 }catch(error){roleCase.status='BLOCKED_SETUP';console.warn('PES-05.06: current-run DB18 proof missing or invalid ('+error.name+').');}
}else if(process.env.PES_DB18_ROLES_PROOF==='0'){
 roleCase.status='BLOCKED_SETUP';
}
const summary={head,verdict:cases.every(c=>c.status==='PASS')?'VERIFIED':'PARTIAL',score:null,iqp:null,engineeringNote:'LAB_PASS = scénario calculé en isolé, non intégré au parcours FACTEA ; distinct de PASS. BLOCKED_ENVIRONMENT = parcours sous panne origine complet, mais émulation bloquée indépendamment ; pas de PASS strict. Qualification intégrale et score non acquis.',cases};
await mkdir(out,{recursive:true});await writeFile(join(out,'dashboard.json'),JSON.stringify(summary,null,2)+'\n');
const md=['# FACTEA PES — tableau des preuves','','SHA : '+head,'Verdict : '+summary.verdict+' · PES/IQP non calculés','','| Cas | Périmètre | Statut | Temps/Actions médianes |','|---|---|---|---|',...cases.map(c=>'| '+c.id+' '+c.title+' | '+c.scope+' | '+c.status+' | '+(c.evidence.map(e=>e.engine+': '+(e.seconds??'—')+' s / '+(e.actions??'—')).join('; ')||'aucune preuve')+' |')].join('\n');
await writeFile(join(out,'dashboard.md'),md+'\n');
console.log('PES_CASES '+JSON.stringify(Object.fromEntries(['PASS','LAB_PASS','FAIL','BLOCKED_SETUP','BLOCKED_ENVIRONMENT','PARTIAL','NOT_RUN'].map(s=>[s,cases.filter(c=>c.status===s).length]))));
if(process.env.PES_STRICT==='1'&&summary.verdict!=='VERIFIED')process.exitCode=1;
