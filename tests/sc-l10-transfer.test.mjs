import test from 'node:test';import assert from 'node:assert/strict';
import {projectValidatedSimulation,planQuoteTransfer,confirmQuotePreview} from '../src/domain/smartCalculator/transferPlan.ts';
import {emptySimulationRegistry,mutateSimulationRegistry} from '../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
const create=(kind='IMPORT_DISTRIBUTION')=>mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:{title:'Exemple',kind,values:templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:''}});
const valid=(r=create())=>mutateSimulationRegistry(r,r.revision,{kind:'VALIDATE',id:'sim1',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
const request={operationId:'quote1',clientId:'123-client',clientName:'Client test',object:'Devis simulé',lines:[{sourceLine:'LOT',designation:'Lot fictif',vatPercent:'20'}]};
test('L10B read-only validated import projection reconciles HT and keeps tax separate',()=>{const r=valid(),before=JSON.stringify(r),p=projectValidatedSimulation(r,'sim1',1),q=planQuoteTransfer(r,'sim1',1,request);assert.equal(p.totals.revenueMinor,'200000');assert.equal(p.totals.costMinor,'144000');assert.equal(p.lines[0].quantity,'8');assert.equal(q.lines[0].unit,'kg');assert.deepEqual(q.totals,{htMinor:'200000',vatMinor:'40000',ttcMinor:'240000'});assert.equal(q.execution,'DISABLED');assert.equal(JSON.stringify(r),before);assert.deepEqual(confirmQuotePreview(r,'sim1',1,request,q,true),q);});
test('L10B tender maps both source lines in order and applies manual sale VAT independently',()=>{const r=valid(create('TENDER')),q=planQuoteTransfer(r,'sim1',1,{...request,lines:[{sourceLine:'A',designation:'Ligne A',vatPercent:'20'},{sourceLine:'B',designation:'Ligne B',vatPercent:'0'}]});assert.deepEqual(q.lines.map(l=>l.netMinor),['100000','50000']);assert.deepEqual(q.totals,{htMinor:'150000',vatMinor:'20000',ttcMinor:'170000'});});
test('L10B draft, stale revision and altered history refuse projection',()=>{assert.throws(()=>projectValidatedSimulation(create(),'sim1',1),/SC_TRANSFER_UNVALIDATED/);const r=valid(),edited=mutateSimulationRegistry(r,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...r.simulations[0].draft,price:'251'}});assert.throws(()=>projectValidatedSimulation(edited,'sim1',1),/SC_TRANSFER_STALE/);assert.throws(()=>projectValidatedSimulation(edited,'sim1',2),/SC_TRANSFER_UNVALIDATED/);const bad=structuredClone(r);bad.simulations[0].versions[0].wire+=' ';assert.throws(()=>projectValidatedSimulation(bad,'sim1',1),/SC_HISTORY/);});
test('L10B strict mapping and explicit VAT; no automatic fiscal inheritance',()=>{const r=valid();for(const lines of [[],[{sourceLine:'A',designation:'Lot',vatPercent:'20'}],[{sourceLine:'LOT',designation:'Lot',vatPercent:'101'}],[{sourceLine:'LOT',designation:'Lot'}],[{sourceLine:'LOT',designation:'Lot',vatPercent:20}]])assert.throws(()=>planQuoteTransfer(r,'sim1',1,{...request,lines}));});
test('L10B confirmation refuses modified source, target, amounts or absent acknowledgement',()=>{const r=valid(),q=planQuoteTransfer(r,'sim1',1,request);assert.throws(()=>confirmQuotePreview(r,'sim1',1,request,q,false),/SC_TRANSFER_REVIEW/);assert.throws(()=>confirmQuotePreview(r,'sim1',1,{...request,clientId:'another'},q,true),/SC_TRANSFER_STALE/);for(const change of [x=>x.totals.htMinor='1',x=>x.target.clientName='Autre',x=>x.source.wire+=' ',x=>x.operationId='another']){const bad=structuredClone(q);change(bad);assert.throws(()=>confirmQuotePreview(r,'sim1',1,request,bad,true),/SC_TRANSFER_STALE/);}});

test('L10B catalogue import projection uses selling price and unit, never stock or import cost',async()=>{
 const {planCatalogTransfer,confirmCatalogPreview}=await import('../src/domain/smartCalculator/transferPlan.ts'),r=valid(),before=JSON.stringify(r),req={operationId:'item1',sourceLine:'LOT',designation:'Article test',vatPercent:'7'};
 const p=planCatalogTransfer(r,'sim1',1,req);
 assert.deepEqual(p.item,{id:'sc-item-item1',designation:'Article test',unit:'kg',unitPriceHT:'250',vatPercent:'7'});
 assert.equal(p.stock,'UNCHANGED');assert.equal(p.costHistory,'UNCHANGED');assert.equal(p.execution,'DISABLED');assert.equal(JSON.stringify(r),before);assert.deepEqual(confirmCatalogPreview(r,'sim1',1,req,p,true),p);
});
test('L10B catalogue tender requires explicit source line and sale VAT',async()=>{
 const {planCatalogTransfer}=await import('../src/domain/smartCalculator/transferPlan.ts'),r=valid(create('TENDER')),req={operationId:'item1',sourceLine:'B',designation:'Article B',vatPercent:'0'};
 const p=planCatalogTransfer(r,'sim1',1,req);assert.equal(p.item.unit,'Pièce');assert.equal(p.item.unitPriceHT,'100');assert.equal(p.sourceLine,'B');
 for(const change of [{sourceLine:'LOT'},{vatPercent:'101'},{vatPercent:20},{designation:''},{operationId:'9bad'}])assert.throws(()=>planCatalogTransfer(r,'sim1',1,{...req,...change}));
 assert.throws(()=>planCatalogTransfer(create(),'sim1',1,{...req,sourceLine:'LOT'}),/SC_TRANSFER_UNVALIDATED/);
});
test('L10B catalogue preview binds exact item identity, VAT, source and reviewed price',async()=>{
 const {planCatalogTransfer,confirmCatalogPreview}=await import('../src/domain/smartCalculator/transferPlan.ts'),r=valid(),req={operationId:'item1',sourceLine:'LOT',designation:'Article test',vatPercent:'20'},p=planCatalogTransfer(r,'sim1',1,req);
 assert.throws(()=>confirmCatalogPreview(r,'sim1',1,req,p,false),/SC_TRANSFER_REVIEW/);
 for(const change of [x=>x.item.id='different',x=>x.item.unitPriceHT='1',x=>x.item.vatPercent='0',x=>x.source.wire+=' ',x=>x.stock='CHANGED']){const bad=structuredClone(p);change(bad);assert.throws(()=>confirmCatalogPreview(r,'sim1',1,req,bad,true),/SC_TRANSFER_STALE/);}
 assert.throws(()=>confirmCatalogPreview(r,'sim1',1,{...req,designation:'Autre article'},p,true),/SC_TRANSFER_STALE/);
});
