import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconciliationPlan} from '../src/data/simulationReconciliation.ts';
import {emptySimulationRegistry,mutateSimulationRegistry} from '../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
import {newDocument} from '../src/domain/documents.ts';
const date='2026-12-31',reviewedAt='2026-12-07T09:00:00.000Z',kind='IMPORT_DISTRIBUTION';
const draft={title:'Réconciliation synthétique',kind,values:templateValues(kind),price:'250',favorable:'275',adverse:'225',sourceText:''};
function registry(d=draft){const r=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'reconcile',draft:d});return mutateSimulationRegistry(r,1,{kind:'VALIDATE',id:'reconcile',expectedRevision:1,reviewedAt,acknowledged:true});}
function invoice(id='inv',vatRate=0,price=2100){return {...newDocument('FACTURE',vatRate,'',new Date('2026-12-20T12:00:00.000Z')),id,number:'F-2026-'+id,client:'FICTIF',object:'TEST',status:'PAID',date:'2026-12-20',finalizedAt:'2026-12-20T12:00:00.000Z',paidAt:'2026-12-20T12:00:00.000Z',lines:[{id:'line-'+id,designation:'FICTIF',unit:'kg',quantity:1,unitPriceHT:price,vatRate,discountPercent:0}],payments:[{id:'pay-'+id,date:'2026-12-20',amount:price*(1+vatRate/100),method:'BANK_TRANSFER',note:'synthetic',createdAt:'2026-12-20T12:00:00.000Z'}]};}
function expense(id,totalCents,htCents=totalCents){return {id,date:'2026-12-10',label:'FICTIF '+id,category:'PURCHASE',supplierId:'',supplierName:'',reference:'',status:'RECORDED',totalCents,htCents,payments:[{id:'pay-'+id,date:'2026-12-10',amountCents:totalCents,method:'BANK_TRANSFER'}]};}
function setup(){
 const expenses=[expense('goods',95000),expense('duty',30000),expense('bank',1000),expense('tax',13000),expense('recoverable',13000,0),expense('labor',6000)];
 const mappings=[{postId:'REVENUE:LOT',complete:true,records:[{id:'inv',basis:'INVOICED_HT',evidence:'Association explicite fictive'}]},...['g','d','b','t','rTax','l'].map((source,i)=>({postId:'SOURCE:'+source,complete:true,records:[{id:expenses[i].id,basis:source==='rTax'?'RECOVERABLE_ONLY':'TTC',evidence:'Hypothèse manuelle de coût documentée fictive'}]}))];
 return {r:registry(),workspace:{documents:[invoice()],ledger:{version:1,revision:1,suppliers:[],expenses},modules:undefined,today:date},request:{asOf:date,mappings,cashCoverageReviewed:true}};
}
const run=({r,workspace,request})=>reconciliationPlan(r,'reconcile',1,request,workspace);
test('SC L10D exact explicit record matching, immutable forecast, cost revenue profit and cash deltas',()=>{
 const x=setup(),before=JSON.stringify(x),v=run(x);
 assert.equal(JSON.stringify(x),before);assert.equal(v.source.wire,x.r.simulations[0].versions[0].wire);
 assert.deepEqual(v.totals.revenue,{forecastMinor:'200000',actualMinor:'210000',deltaMinor:'10000'});
 assert.deepEqual(v.totals.cost,{forecastMinor:'144000',actualMinor:'145000',deltaMinor:'1000'});
 assert.deepEqual(v.totals.profit,{forecastMinor:'56000',actualMinor:'65000',deltaMinor:'9000'});
 assert.equal(v.cash.forecastClosingMinor,'43000');assert.equal(v.cash.observedSelectedClosingMinor,'52000');assert.equal(v.cash.deltaClosingMinor,'9000');
 assert.equal(v.cash.forecastPeakMinor,'157000');assert.equal(v.cash.observedSelectedPeakMinor,'158000');assert.equal(v.cash.deltaPeakMinor,'1000');
 assert.equal(v.cash.complete,true);assert.equal(v.sync,'NOT_IMPLEMENTED');assert.equal(v.execution,'DISABLED');
});
test('SC L10D omitted records and partial period withhold aggregates, not invented zero',()=>{
 const x=setup();x.request.mappings=x.request.mappings.filter(m=>m.postId!=='SOURCE:l');const v=run(x);
 assert.deepEqual(v.unassignedInWindow.expenseIds,['labor']);assert.equal(v.rows.find(r=>r.id==='SOURCE:l').observedMinor,null);
 assert.equal(v.totals.cost.actualMinor,null);assert.equal(v.totals.profit.actualMinor,null);assert.equal(v.cash.deltaClosingMinor,null);
 const y=setup();y.request.asOf='2026-12-20';const partial=run(y);
 assert.equal(partial.rows[0].observedMinor,'210000');assert.equal(partial.totals.revenue.actualMinor,null);
});
test('SC L10D unknown HT and unclear tax treatment remain unknown',()=>{
 const x=setup();x.workspace.ledger.expenses[0].htCents=null;x.request.mappings[1].records[0].basis='HT';
 assert.equal(run(x).totals.cost.actualMinor,null);
 const y=setup();y.request.mappings.find(m=>m.postId==='SOURCE:rTax').records[0].basis='UNKNOWN';
 assert.equal(run(y).totals.cost.actualMinor,null);
});
test('SC L10D duplicate expense, duplicate mappings and wrong kind rejected',()=>{
 const x=setup();x.request.mappings[2].records[0].id='goods';assert.throws(()=>run(x),/SC_RECONCILE_MAPPING/);
 const y=setup();y.request.mappings.push(y.request.mappings[0]);assert.throws(()=>run(y),/SC_RECONCILE_MAPPING/);
 const z=setup();z.workspace.documents[0].type='DEVIS';assert.throws(()=>run(z));
 const f=setup();f.request.mappings[0].records[0].basis='TTC';assert.throws(()=>run(f));
});
test('SC L10D sale VAT and unsupported tender guarantees block cash comparability',()=>{
 const x=setup();x.workspace.documents=[invoice('inv',20,2100)];const v=run(x);
 assert.equal(v.totals.revenue.actualMinor,'210000');assert.equal(v.cash.outputVatPresent,true);assert.equal(v.cash.deltaClosingMinor,null);
 const y=setup();y.r=registry({title:'Tender',kind:'TENDER',values:templateValues('TENDER'),price:'100',favorable:'110',adverse:'90',sourceText:''});
 y.request.mappings=[];const t=run(y);assert.equal(t.cash.unsupportedCash,true);assert.equal(t.cash.deltaClosingMinor,null);assert.ok(t.rows.some(r=>r.id==='REVENUE:A')&&t.rows.some(r=>r.id==='REVENUE:B'));
});
test('SC L10D explicit historical revision remains valid after draft changes',()=>{
 const x=setup();x.r=mutateSimulationRegistry(x.r,x.r.revision,{kind:'AUTOSAVE',id:'reconcile',expectedRevision:1,draft:{...draft,price:'300'}});
 const v=run(x);assert.equal(v.source.revision,1);assert.equal(v.totals.profit.forecastMinor,'56000');assert.throws(()=>reconciliationPlan(x.r,'reconcile',2,x.request,x.workspace),/UNVALIDATED/);
});
test('SC L10D disabled modules, duplicate payments, invalid scope refused',()=>{
 const x=setup();x.workspace.modules={version:1,revision:1,enabled:{assistant:true,finance:true,expenses:false}};assert.throws(()=>run(x),/MODULE_DISABLED/);
 const y=setup();y.workspace.ledger.expenses[0].payments[0].id='pay-inv';assert.throws(()=>run(y),/DUPLICATE_PAYMENT/);
 const z=setup();z.request.mappings[0].records=[];assert.throws(()=>run(z),/MAPPING/);
 const f=setup();f.workspace.today='2026-12-09';assert.throws(()=>run(f),/SC_RECONCILE_DATE/);
});

test('SC L10D tender actual A/B whole invoices and cost posts, no guarantee cash fiction',()=>{
 const x=setup();
 x.r=registry({title:'Tender',kind:'TENDER',values:templateValues('TENDER'),price:'100',favorable:'110',adverse:'90',sourceText:''});
 x.workspace.documents=[invoice('a',0,1100),invoice('b',0,500)];
 x.workspace.ledger.expenses=[expense('da',60000),expense('db',30000),expense('overhead',11000),expense('risk',5000)];
 x.request.mappings=[
 ...['A','B'].map((line,i)=>({postId:'REVENUE:'+line,complete:true,records:[{id:x.workspace.documents[i].id,basis:'INVOICED_HT',evidence:'Association fictive explicite'}]})),
 ...['a','b','o','r'].map((source,i)=>({postId:'SOURCE:'+source,complete:true,records:[{id:x.workspace.ledger.expenses[i].id,basis:'TTC',evidence:'Coût fictif revu'}]}))
 ];
 const v=run(x);
 assert.deepEqual(v.totals.revenue,{forecastMinor:'150000',actualMinor:'160000',deltaMinor:'10000'});
 assert.deepEqual(v.totals.cost,{forecastMinor:'105000',actualMinor:'106000',deltaMinor:'1000'});
 assert.deepEqual(v.totals.profit,{forecastMinor:'45000',actualMinor:'54000',deltaMinor:'9000'});
 assert.equal(v.cash.observedSelectedClosingMinor,'54000');assert.equal(v.cash.deltaClosingMinor,null);assert.equal(v.cash.unsupportedCash,true);
 x.request.mappings[1].records[0].id='a';assert.throws(()=>run(x),/MAPPING/);
});
test('SC L10D recoverable-only treatment cannot exclude a nonzero or unknown recorded HT',()=>{
 const x=setup();x.workspace.ledger.expenses.find(e=>e.id==='recoverable').htCents=100;
 assert.throws(()=>run(x),/MAPPING/);
 const y=setup();y.workspace.ledger.expenses.find(e=>e.id==='recoverable').htCents=null;
 assert.throws(()=>run(y),/MAPPING/);
});
