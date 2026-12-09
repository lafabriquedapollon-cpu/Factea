// Regression of actual partial documentary evidence; no tariff admission and no live declaration.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseDocumentaryRegistry,appendDocumentaryCandidate,documentaryPreflight} from '../labs/smart-calculator-l10/fiscal-documentary.mjs';
import {assumption,calculateImport} from '../src/domain/smartCalculator/fiscal.ts';
const load=name=>JSON.parse(readFileSync(new URL('../labs/smart-calculator-l10/'+name,import.meta.url),'utf8'));
const original=load('fiscal-source-capture.v1.json'),bo=load('fiscal-source-capture.v2.json'),partial=load('fiscal-adii-alternate-evidence.v1.json'),index=load('fiscal-reference-index.v1.json');
const date='2026-12-09';
const scope={jurisdiction:'MA',kind:'IMPORT_DUTY',product:'8517130030',origin:'CN',regime:'HYPOTHETICAL_COMMON',basis:'CUSTOMS_VALUE',currencyPair:null};
const q={scope,eventDate:date,observedOn:date,evidenceIds:['classification','origin','declaration','datedTariff','manufacturerList']};
const empty={version:1,candidates:[]};
const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:date,validThrough:date,evidence:'Hypothetical manual sensitivity, not verified applicable tariff',reviewId:'ckdSensitivity'});
test('ADII partial retrieval remains HOLD and cannot silently replace damaged source',()=>{
 assert.equal(partial.legalAdmission,'HOLD');
 assert.equal(partial.alternateRun.conclusion,'failure');
 assert.equal(partial.original.status,'STRUCTURALLY_DAMAGED');
 assert.equal(partial.original.sha256,original.sources.find(s=>s.id==='adii6702').sha256);
 const readable=partial.sources.filter(s=>s.status==='MARKERS_LOCATED');
 assert.equal(readable.length,1);
 assert.equal(readable[0].authority,'THIRD_PARTY_COPY');
 assert.notEqual(readable[0].sha256,partial.original.sha256);
 assert.equal(partial.sources.find(s=>s.id==='iib').pdfinfoExit,99);
 assert.equal(bo.legalAdmission,'HOLD');
 assert.deepEqual(index.usableRates,[]);
 assert.deepEqual(parseDocumentaryRegistry(empty),empty);
 const p=documentaryPreflight(empty,q);
 assert.equal(p.reason,'NO_EXACT_SCOPE');
 assert.equal(p.usableRate,null);
 assert.equal(p.execution,'DISABLED');
});
test('even a documentary candidate with plausible references cannot authorize CKD duty',()=>{
 // Fictional candidate for negative-path testing only. A host is not a legal authority.
 const law=bo.sources.find(s=>s.id==='bo7465_mef_fr'),mirror=partial.sources.find(s=>s.id==='ecoactu');
 const c={id:'ckdDocTest',revision:1,scope,value:'0.025',effectiveFrom:'2026-01-01',effectiveThrough:null,checkedOn:date,reviewBy:date,
 sources:[{authority:'SGG',reference:law.url,edition:'BO7465bis',locator:'Candidate PDF page 21',sha256:law.sha256},{authority:'ADII',reference:mirror.url,edition:'Third-party copy of circular 6702/210',locator:'PDF page 5',sha256:mirror.sha256}],
 requiredEvidence:q.evidenceIds,method:'Negative-path test, no legal review',status:'DOCUMENTARY_CANDIDATE'};
 const r=appendDocumentaryCandidate(empty,c);
 for(const query of [q,{...q,evidenceIds:['classification']},{...q,scope:{...scope,product:'8517130090'}},{...q,observedOn:'2026-12-10'}]){
  const p=documentaryPreflight(r,query);
  assert.equal(p.status,'HOLD');assert.equal(p.usableRate,null);assert.equal(p.execution,'DISABLED');
 }
 assert.throws(()=>assumption({...a('duty','0.025'),kind:'DOCUMENTARY_CANDIDATE'},date),/RULE_NOT_ADMITTED/);
});
test('historical rate comparison remains explicit manual sensitivity, not duty selection',()=>{
 const sample=rate=>({version:1,asOf:date,policy:{currency:'MAD',scale:2,mode:'HALF_AWAY'},origin:'CN',regime:'HYPOTHETICAL_COMMON',hsCode:'8517130030',valuationEvidence:'Hypothetical value',customsComponents:[{evidenceId:'lot',currency:'MAD',amount:'10000',customsFx:a('cf','1'),paymentFx:a('pf','1')}],charges:[{evidenceId:'duty',kind:'DUTY',basis:'VALUE',parameter:a('dutyRate',rate),includedInVatBase:true}],vatRate:a('vat','0.2'),recovery:a('rec','0'),paymentDate:date});
 for(const [rate,duty,basis,vat,cash] of [['0.025','25000','1025000','205000','1230000'],['0.175','175000','1175000','235000','1410000']]){
  const v=calculateImport(sample(rate));assert.equal(v.status,'SIMULATION_MANUAL');assert.deepEqual([v.charges[0].minor.toString(),v.vatBaseMinor,v.vatMinor,v.cashOutMinor,v.automaticRecoveryCashMinor],[duty,basis,vat,cash,'0']);
 }
});
