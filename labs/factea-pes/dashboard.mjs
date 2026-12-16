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
const supported={'PES-01.01':[120,24],'PES-01.04':[90,18],'PES-02.01':[Infinity,Infinity],'PES-01.03':[Infinity,Infinity],'PES-05.01':[Infinity,Infinity],'PES-07.02':[1,Infinity],'PES-05.03':[Infinity,Infinity],'PES-08.01':[Infinity,Infinity],'PES-01.02':[90,16],'PES-05.02':[Infinity,Infinity],'PES-05.05':[Infinity,Infinity],'PES-03.03':[Infinity,Infinity],'PES-08.03':[Infinity,Infinity],'PES-07.01':[3,Infinity],'PES-07.05':[5,Infinity],'PES-06.02':[20,5],'PES-02.02':[120,24],'PES-02.03':[Infinity,Infinity],'PES-02.04':[Infinity,Infinity],'PES-06.03':[25,6],'PES-04.04':[120,24],'PES-08.02':[Infinity,Infinity],'PES-02.06':[25,5],'PES-08.04':[Infinity,Infinity],'PES-04.03':[90,16],'PES-04.02':[45,8],'PES-07.04':[5,Infinity],'PES-02.05':[Infinity,Infinity],'PES-04.06':[Infinity,Infinity],'PES-04.05':[Infinity,Infinity],'PES-08.05':[Infinity,Infinity],'PES-07.03':[1,Infinity],'PES-07.06':[120,Infinity],'PES-06.06':[Infinity,Infinity]};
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
 assert.ok(v?.file?.match(new RegExp('^PES-(01[.](01|02|03|04)|02[.](01|02|03|04|05|06)|03[.]03|04[.](02|03|04|05|06)|05[.](01|02|03|05)|06[.](02|03|06)|07[.](01|02|03|04|05|06)|08[.](01|02|03|04|05))-r[123][.]'+extension+'$')));
 assert.equal(createHash('sha256').update(await readFile(join(out,e,v.file))).digest('hex'),v.sha256);
};
for(const item of cases){
 if(!Object.hasOwn(supported,item.id))continue;
 for(const engine of engines){
  const run=runs[engine],rows=run?.runs?.filter(row=>row.id===item.id)??[];
  if(!rows.length)continue;
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(x=>x.repeat).sort(),[1,2,3]);
  for(const row of rows) if(row.status==='PASS'||row.status==='BLOCKED_ENVIRONMENT'){
   if(row.status==='BLOCKED_ENVIRONMENT')assert.equal(item.id,'PES-05.01');
   assert.ok(Number.isFinite(row.seconds)&&row.seconds>=0&&Number.isSafeInteger(row.actions)&&row.actions>0);
   assert.equal(row.errors.length,0);assert.equal(row.external.length,0);
   assert.equal(row.reentries,0);
   if(item.id==='PES-01.01'){assert.equal(row.observed.ht,3000);assert.equal(row.observed.tva,600);assert.equal(row.observed.ttc,3600);await filesha(engine,row.pdf,'pdf');}
   else if(item.id==='PES-02.01'){
    assert.equal(row.scope,'isolated-lab-calculation');
    assert.deepEqual(row.observed,{goodsMinor:'1400000',feesMinor:'210000',totalMinor:'1610000',items:[{id:'A',goodsMinor:'800000',feesMinor:'120000',totalMinor:'920000',unitMinor:'9200'},{id:'B',goodsMinor:'600000',feesMinor:'90000',totalMinor:'690000',unitMinor:'13800'}],repeatStable:true,zeroQuantityRefused:true,notPersisted:true});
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
   else if(item.id==='PES-03.03'){assert.deepEqual(row.observed,{cost:1440,threshold:180,results:[{price:250,profit:560},{price:180,profit:0},{price:170,profit:-80}],allStoreHashesUnchanged:true});}
   else if(item.id==='PES-01.02'){assert.deepEqual(row.observed,{ttc:3600,quantity:20,unitHT:150,sourceLinks:true,linesAndClientPreserved:true,oneBLAndInvoice:true,repeatOpensExisting:true,priorDocumentsPreserved:true,counterIncrements:true});}
   else if(item.id==='PES-05.02'||item.id==='PES-05.05'){
    const o=row.observed;
    if(item.id==='PES-05.02'){for(const k of ['freshProfileRestored','reloadExact','allStoreHashesExact','sourceUnchanged','valuationPreserved'])assert.equal(o[k],true);for(const k of ['stockMovements','simulations','pdfCount','storeCount'])assert.ok(Number.isSafeInteger(o[k])&&o[k]>0);assert.match(o.exportSha256,/^[a-f0-9]{64}$/);assert.match(run.restoreFixtureSha256,/^[a-f0-9]{64}$/);assert.equal(row.fixtureSha256,run.restoreFixtureSha256);assert.notEqual(row.fixtureSha256,run.fixtureSha256);assert.ok(o.stockMovements>=2);}
    else assert.deepEqual(o,{sameDraft:true,firstSavePreserved:true,staleSaveRefused:true,secondInputPreserved:true,reloadExact:true,countersUnchanged:true});
    const suffix=item.id==='PES-05.02'?'restored':'conflict';assert.equal(row.extraProof.file,item.id+'-r'+row.repeat+'-'+suffix+'.png');assert.equal(createHash('sha256').update(await readFile(join(out,engine,row.extraProof.file))).digest('hex'),row.extraProof.sha256);
   }
   else if(item.id==='PES-05.03'){const o=row.observed;for(const key of ['wrongSecretRefused','tamperRefused','originalAuthenticates','restoreRequiresConfirmation','allStoreHashesUnchanged'])assert.equal(o[key],true);assert.match(o.originalSha256,/^[a-f0-9]{64}$/);assert.match(o.alteredSha256,/^[a-f0-9]{64}$/);assert.notEqual(o.originalSha256,o.alteredSha256);assert.ok(Number.isSafeInteger(o.storeCount)&&o.storeCount>0);}
   else if(item.id==='PES-08.01'){const o=row.observed;assert.match(o.number,/^F-\d{4}-\d+$/);for(const key of ['oneFinalDocument','oneCounterIncrement','originalDocumentsPreserved','reloadNoDuplicate','finalizeUnavailableAfterReload'])assert.equal(o[key],true);assert.ok(Number.isSafeInteger(o.confirms)&&o.confirms>=1);}
   else if(item.id==='PES-07.02'){assert.deepEqual(row.observed,{historyInteractive:true,documentsPresent:true,dbUnchanged:true});}
   else{assert.equal(row.observed.firstBalance,2400);assert.equal(row.observed.finalBalance,0);assert.equal(row.observed.paid,3600);assert.equal(row.observed.overpayRefused,true);}
   await filesha(engine,row.screenshot,'png');
  }else assert.ok(['FAIL','BLOCKED_SETUP'].includes(row.status));
  const failed=rows.some(row=>row.status==='FAIL'||row.status==='BLOCKED_SETUP'),blocked=rows.some(row=>row.status==='BLOCKED_ENVIRONMENT');
  const seconds=failed?null:median(rows.map(r=>r.seconds)),actions=failed?null:median(rows.map(r=>r.actions));
  item.evidence.push({engine,browserVersion:run.browserVersion,fixtureSha256:item.id==='PES-05.02'?run.restoreFixtureSha256:item.id==='PES-06.02'?run.searchFixtureSha256:(item.id==='PES-07.03'||item.id==='PES-07.06')?run.volumeSearchFixtureSha256:item.id==='PES-06.03'?run.clientFixtureSha256:item.id==='PES-02.06'?run.articleFixtureSha256:item.id==='PES-07.04'?run.pdfVolumeFixtureSha256:item.id==='PES-02.05'?run.stockRefusalFixtureSha256:['PES-02.02','PES-02.03','PES-02.04','PES-04.04'].includes(item.id)?run.stockFixtureSha256:run.fixtureSha256,buildManifestSha256:run.buildManifestSha256,repetitions:rows.length,seconds,actions,status:rows.some(row=>row.status==='BLOCKED_SETUP')?'BLOCKED_SETUP':failed||seconds>supported[item.id][0]||actions>supported[item.id][1]?'FAIL':blocked?'BLOCKED_ENVIRONMENT':'PASS'});
 }
 if(item.evidence.some(e=>e.status==='FAIL'))item.status='FAIL';
 else if(item.evidence.some(e=>e.status==='BLOCKED_SETUP'))item.status='BLOCKED_SETUP';
 else if(item.evidence.some(e=>e.status==='BLOCKED_ENVIRONMENT'))item.status='BLOCKED_ENVIRONMENT';
 else if(item.evidence.length===2)item.status=item.id==='PES-02.01'?'LAB_PASS':'PASS';
 else if(item.evidence.length===1)item.status='PARTIAL';
}
const summary={head,verdict:cases.every(c=>c.status==='PASS')?'VERIFIED':'PARTIAL',score:null,iqp:null,engineeringNote:'LAB_PASS = scénario calculé en isolé, non intégré au parcours FACTEA ; distinct de PASS. BLOCKED_ENVIRONMENT = parcours sous panne origine complet, mais émulation bloquée indépendamment ; pas de PASS strict. Qualification intégrale et score non acquis.',cases};
await mkdir(out,{recursive:true});await writeFile(join(out,'dashboard.json'),JSON.stringify(summary,null,2)+'\n');
const md=['# FACTEA PES — tableau des preuves','','SHA : '+head,'Verdict : '+summary.verdict+' · PES/IQP non calculés','','| Cas | Périmètre | Statut | Temps/Actions médianes |','|---|---|---|---|',...cases.map(c=>'| '+c.id+' '+c.title+' | '+c.scope+' | '+c.status+' | '+(c.evidence.map(e=>e.engine+': '+(e.seconds??'—')+' s / '+(e.actions??'—')).join('; ')||'aucune preuve')+' |')].join('\n');
await writeFile(join(out,'dashboard.md'),md+'\n');
console.log('PES_CASES '+JSON.stringify(Object.fromEntries(['PASS','LAB_PASS','FAIL','BLOCKED_SETUP','BLOCKED_ENVIRONMENT','PARTIAL','NOT_RUN'].map(s=>[s,cases.filter(c=>c.status===s).length]))));
if(process.env.PES_STRICT==='1'&&summary.verdict!=='VERIFIED')process.exitCode=1;
