import test from 'node:test';import assert from 'node:assert/strict';
import {parseOsSummaryCommand,summarizeOsBusiness,contextualizeOsInsights} from '../src/domain/osBusinessSummary.ts';
import {projectIntelligence,defaultInsightRules} from '../src/domain/osIntelligence.ts';
import {projectOsAgenda} from '../src/domain/osAgenda.ts';
import {newDocument} from '../src/domain/documents.ts';
const today='2026-12-12',at='2025-01-01T00:00:00.000Z';
const doc={...newDocument('FACTURE',20),id:'f',number:'F-2026-001',date:'2026-11-01',dueDate:'2026-12-11',status:'FINALIZED',client:'Atlas',lines:[{id:'l',designation:'Gants',unit:'Boîte',quantity:1,unitPriceHT:200,vatRate:20,discountPercent:0}],payments:[{id:'p',amount:100,date:'2026-12-12',method:'CASH'}]};
const expense={id:'e',date:'2026-11-02',label:'Fictif',category:'PURCHASE',supplierId:'',supplierName:'',reference:'',status:'RECORDED',totalCents:6000,htCents:5000,payments:[{id:'ep',date:today,amountCents:2000,method:'CASH'}]};
const input={documents:[doc],expenses:[expense]},metric=(s,id)=>s.metrics.find(m=>m.id===id),modules=(finance=true,expenses=true,assistant=true)=>({version:1,revision:1,enabled:{finance,expenses,assistant}});
test('closed periodic commands and abstention',()=>{
 for(const [raw,period] of [['Synthèse du jour','TODAY'],['Bilan ce mois ?','MONTH'],['Synthèse cette année','YEAR']])assert.deepEqual(parseOsSummaryCommand(raw),{status:'READY',period});
 assert.equal(parseOsSummaryCommand('Synthèse').status,'CLARIFY');
 for(const raw of ['synthèse demain','bilan ce mois puis envoyer','synthèse ce mois; supprimer','synthèse\nce mois','solde bancaire','bilan ce mois x'])assert.equal(parseOsSummaryCommand(raw).status,'UNSUPPORTED');
});
test('current balances independent of selected flow period, exact recorded cents',()=>{
 const day=summarizeOsBusiness(input,today,'TODAY'),month=summarizeOsBusiness(input,today,'MONTH'),year=summarizeOsBusiness(input,today,'YEAR');
 assert.equal(day.from,today);assert.equal(month.from,'2026-12-01');assert.equal(year.from,'2026-01-01');
 for(const s of [day,month,year]){assert.equal(metric(s,'RECEIPTS').cents,10000);assert.equal(metric(s,'RECEIVABLES').cents,14000);assert.equal(metric(s,'OVERDUE').cents,14000);assert.equal(metric(s,'SUPPLIER_DUE').cents,4000);assert.equal(metric(s,'CASH_DIFFERENCE').cents,8000);assert.equal(metric(s,'RECEIVABLES').scope,'CURRENT')}
 assert.equal(metric(month,'EXPENSES').cents,0);assert.equal(metric(year,'EXPENSES').cents,6000);
});
test('disabled modules excluded, not reassuring zeros',()=>{
 const s=summarizeOsBusiness({...input,modules:modules(false,true,false)},today,'MONTH');
 assert.equal(s.assistantEnabled,false);for(const id of ['RECEIPTS','RECEIVABLES','OVERDUE','CASH_DIFFERENCE']){assert.equal(metric(s,id).status,'DISABLED');assert.ok(!('cents' in metric(s,id)))}
 const other=summarizeOsBusiness({...input,modules:modules(true,false)},today,'MONTH');assert.equal(metric(other,'EXPENSES').status,'DISABLED');assert.equal(metric(other,'CASH_DIFFERENCE').status,'DISABLED');
});
test('financial inconsistency abstains by source while healthy module survives',()=>{
 const s=summarizeOsBusiness({...input,documents:[doc,doc]},today,'MONTH');
 assert.equal(metric(s,'RECEIPTS').status,'INVALID');assert.equal(metric(s,'CASH_DIFFERENCE').status,'INVALID');assert.equal(metric(s,'SUPPLIER_DUE').cents,4000);assert.ok(s.warnings.some(x=>x.code==='DUPLICATE_ID'));
 assert.throws(()=>summarizeOsBusiness(input,'2026-02-30','MONTH'));assert.throws(()=>summarizeOsBusiness(input,today,'ALL'));
});
test('summary is deterministic, no mutation; valid empty is zero',()=>{
 const before=JSON.stringify(input);assert.deepEqual(summarizeOsBusiness(input,today,'MONTH'),summarizeOsBusiness(input,today,'MONTH'));assert.equal(JSON.stringify(input),before);
 assert.ok(summarizeOsBusiness({documents:[],expenses:[]},today,'MONTH').metrics.every(m=>m.status==='READY'&&m.cents===0));
});
const events=[{kind:'CREATE',id:'r',target:{kind:'CONTACT',id:'c',createdAt:at},dueDate:today,reason:'Relancer',at}];
const agenda=()=>projectOsAgenda({clients:[{id:'c',name:'Atlas',company:'',createdAt:at}],documents:[doc],reminders:{version:1,revision:1,events},revision:1},today);
test('context from same agenda only; navigation advisory and source changes rejected',()=>{
 const a=agenda(),r=projectIntelligence(a,defaultInsightRules()),g=contextualizeOsInsights(a,r);
 assert.deepEqual(g.map(x=>[x.title,x.action]),[['F-2026-001','OPEN_FINANCE'],['Relancer','OPEN_AGENDA']]);
 assert.throws(()=>contextualizeOsInsights({...a,revision:2},r));assert.throws(()=>contextualizeOsInsights({...a,items:[]},r));
});
test('priority counts cover every result, not merely the first fifty',()=>{
 const a=agenda(),row=a.items.find(x=>x.kind==='REMINDER');
 const r=projectIntelligence({...a,items:Array.from({length:70},(_,i)=>({...row,id:'r'+i}))},defaultInsightRules());
 assert.equal(r.total,70);assert.equal(r.items.length,50);assert.deepEqual(r.counts,{OVERDUE:0,TODAY:70,UPCOMING:0,REVIEW:0});
});
