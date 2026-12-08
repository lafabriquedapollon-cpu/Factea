import test from 'node:test';import assert from 'node:assert/strict';import {emptySimulationRegistry,mutateSimulationRegistry,parseSimulationRegistry,mergeSimulationRegistries} from '../src/domain/smartCalculator/registry.ts';import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';import {assertSimulationBackupBudget} from '../src/data/simulationBackup.ts';
const draft=(blank=false)=>({title:'Simulation fictive',kind:'IMPORT_DISTRIBUTION',values:templateValues('IMPORT_DISTRIBUTION',blank),price:blank?'':'250',favorable:blank?'':'275',adverse:blank?'':'225',sourceText:''});
const create=(blank=false)=>mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:draft(blank)});
const validate=r=>mutateSimulationRegistry(r,r.revision,{kind:'VALIDATE',id:'sim1',expectedRevision:r.simulations[0].revision,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
test('L10 registry incomplete autosave not validation',()=>{const r=create(true);assert.equal(r.simulations[0].versions.length,0);assert.throws(()=>validate(r));assert.throws(()=>mutateSimulationRegistry(r,0,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:draft()}),/SC_CAS/);});
test('L10 immutable validation, edit, duplicate, replay and stale revision',()=>{const r=validate(create());assert.equal(r.simulations[0].versions.length,1);const old=r.simulations[0].versions[0].wire;assert.throws(()=>validate(r),/SC_REVIEW/);const n=mutateSimulationRegistry(r,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft(),price:'200'}});const v=validate(n);assert.equal(v.simulations[0].versions[0].wire,old);assert.equal(v.simulations[0].versions.length,2);const dup=mutateSimulationRegistry(v,4,{kind:'DUPLICATE',id:'sim1',expectedRevision:2,newId:'sim2',title:'Copie'});assert.equal(dup.simulations[1].versions.length,0);assert.deepEqual(parseSimulationRegistry(dup),dup);const bad=structuredClone(v);bad.simulations[0].versions[0].wire+=' ';assert.throws(()=>parseSimulationRegistry(bad),/SC_HISTORY/);});
test('L10 combined UTF8 backup budget strict boundary',()=>{const w={version:15,archive:{sample:'é'},simulations:emptySimulationRegistry()};const n=assertSimulationBackupBudget(w);assert.equal(assertSimulationBackupBudget(w,n),n);assert.throws(()=>assertSimulationBackupBudget(w,n-1),/SC_BACKUP_BUDGET/);});
test('L10 conservative merge preserves distinct simulations, identical versions, rejects draft forks',()=>{const a=validate(create());const b=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim2',draft:draft(true)});const m=mergeSimulationRegistries(a,b);assert.equal(m.revision,3);assert.equal(m.simulations.length,2);assert.deepEqual(mergeSimulationRegistries(m,m),m);assert.deepEqual(mergeSimulationRegistries(create(),a),a);const changed=mutateSimulationRegistry(a,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft(),price:'200'}});assert.throws(()=>mergeSimulationRegistries(a,changed),/SC_MERGE_CONFLICT/);const fork=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:{...draft(),price:'200'}});assert.throws(()=>mergeSimulationRegistries(a,fork),/SC_MERGE_CONFLICT/);});

test('L10 UUID digit-leading create and conflict copy are valid distinct IDs',async()=>{const {simulationIdFromUuid}=await import('../src/domain/smartCalculator/registry.ts');const a=simulationIdFromUuid('00000000-0000-4000-8000-000000000001'),b=simulationIdFromUuid('90000000-0000-4000-8000-000000000002');assert.equal(a,'sc_00000000-0000-4000-8000-000000000001');assert.notEqual(a,b);assert.throws(()=>simulationIdFromUuid('not-uuid'),/SC_UUID/);const first=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:a,draft:draft()});const next=mutateSimulationRegistry(first,1,{kind:'CREATE',id:b,draft:{...draft(),title:'Copie',price:'242'}});assert.equal(next.simulations.find(s=>s.id===a).draft.price,'250');assert.equal(next.simulations.find(s=>s.id===b).draft.price,'242');assert.equal(next.simulations.find(s=>s.id===b).versions.length,0);});

test('L10 cached snapshot never admits altered history bytes or altered identity',()=>{
 const r=validate(create());assert.deepEqual(parseSimulationRegistry(r),r);
 for(const edit of [
  x=>{x.simulations[0].versions[0].wire+=' ';},
  x=>{x.simulations[0].versions[0].reviewedAt='2026-12-07T09:01:00.000Z';},
  x=>{x.simulations[0].versions[0].draft.price='251';x.simulations[0].draft.price='251';},
  x=>{x.simulations[0].id='sim2';}
 ]){const bad=structuredClone(r);edit(bad);assert.throws(()=>parseSimulationRegistry(bad),/SC_HISTORY/);}
 assert.deepEqual(parseSimulationRegistry(r),r);
 const next=mutateSimulationRegistry(r,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft(),price:'201'}});assert.equal(next.simulations[0].versions[0].wire,r.simulations[0].versions[0].wire);
});

test('L10B optional receipt extension retains tombstone across autosave, merge and refuses fork',async()=>{
 const {appendQuoteReceipt}=await import('../src/domain/smartCalculator/registry.ts');
 const r=validate(create()),receipt={operationId:'quote1',simulationId:'sim1',simulationRevision:1,documentId:'sc-quote-quote1',reviewSha256:'a'.repeat(64),createdAt:'2026-12-07T09:00:00.000Z'};
 const next=appendQuoteReceipt(r,r.revision,receipt);assert.equal(next.revision,3);assert.deepEqual(parseSimulationRegistry(next),next);
 assert.throws(()=>appendQuoteReceipt(next,3,receipt),/SC_TRANSFER_DUPLICATE/);
 assert.throws(()=>appendQuoteReceipt(r,2,{...receipt,simulationRevision:2}),/SC_TRANSFER_RECEIPT/);
 const fork=appendQuoteReceipt(r,2,{...receipt,reviewSha256:'b'.repeat(64)});assert.throws(()=>mergeSimulationRegistries(next,fork),/SC_TRANSFER_RECEIPT_CONFLICT/);
 assert.deepEqual(mergeSimulationRegistries(r,next),next);
 const edited=mutateSimulationRegistry(next,3,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft(),price:'201'}});assert.deepEqual(edited.quoteReceipts,[receipt]);assert.equal(edited.revision,4);
});

test('L10B catalogue receipt validates source, retains deletion tombstone, merges and rejects forks or cross-target identities',async()=>{
 const {appendCatalogReceipt,appendQuoteReceipt}=await import('../src/domain/smartCalculator/registry.ts');
 const r=validate(create()),receipt={operationId:'item1',simulationId:'sim1',simulationRevision:1,itemId:'sc-item-item1',reviewSha256:'a'.repeat(64),createdAt:'2026-12-07T09:00:00.000Z'};
 const next=appendCatalogReceipt(r,r.revision,receipt);assert.equal(next.revision,3);assert.deepEqual(parseSimulationRegistry(next),next);
 assert.throws(()=>appendCatalogReceipt(next,3,receipt),/SC_TRANSFER_DUPLICATE/);
 assert.throws(()=>appendCatalogReceipt(r,2,{...receipt,itemId:'wrong'}),/SC_TRANSFER_RECEIPT/);
 assert.throws(()=>appendCatalogReceipt(r,2,{...receipt,simulationRevision:2}),/SC_TRANSFER_RECEIPT/);
 const fork=appendCatalogReceipt(r,2,{...receipt,reviewSha256:'b'.repeat(64)});assert.throws(()=>mergeSimulationRegistries(next,fork),/SC_TRANSFER_RECEIPT_CONFLICT/);
 const q={operationId:'item1',simulationId:'sim1',simulationRevision:1,documentId:'sc-quote-item1',reviewSha256:'a'.repeat(64),createdAt:receipt.createdAt};
 assert.throws(()=>appendQuoteReceipt(next,3,q),/SC_TRANSFER_DUPLICATE/);
 assert.throws(()=>mergeSimulationRegistries(next,appendQuoteReceipt(r,2,q)),/SC_TRANSFER_RECEIPT_CONFLICT/);
 assert.deepEqual(mergeSimulationRegistries(r,next),next);
 const edited=mutateSimulationRegistry(next,3,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft(),price:'201'}});assert.deepEqual(edited.catalogReceipts,[receipt]);assert.equal(edited.revision,4);
});

test('L10B R20 cost receipt merge and cross-target collision remain fail closed',async()=>{
 const {appendCostReceipt,appendCatalogReceipt}=await import('../src/domain/smartCalculator/registry.ts'),r=validate(create()),q={operationId:'cost1',simulationId:'sim1',simulationRevision:1,rateId:'sc-rate-cost1',reviewSha256:'a'.repeat(64),createdAt:'2026-12-08T09:00:00.000Z'};
 const next=appendCostReceipt(r,2,q);assert.equal(next.revision,3);assert.deepEqual(mergeSimulationRegistries(r,next),next);
 assert.throws(()=>appendCostReceipt(next,3,q),/SC_TRANSFER_DUPLICATE/);
 assert.throws(()=>appendCostReceipt(r,2,{...q,rateId:'wrong'}),/SC_TRANSFER_RECEIPT/);
 assert.throws(()=>mergeSimulationRegistries(next,appendCostReceipt(r,2,{...q,reviewSha256:'b'.repeat(64)})),/SC_TRANSFER_RECEIPT_CONFLICT/);
 const {rateId,...shared}=q;const other=appendCatalogReceipt(r,2,{...shared,itemId:'sc-item-cost1'});
 assert.throws(()=>mergeSimulationRegistries(next,other),/SC_TRANSFER_RECEIPT_CONFLICT/);
});

test('L10B project receipt strict merge and cross-target identity',async()=>{
 const {appendProjectReceipt,appendCostReceipt}=await import('../src/domain/smartCalculator/registry.ts'),r=validate(create()),q={operationId:'project1',simulationId:'sim1',simulationRevision:1,projectId:'sc-project-project1',reviewSha256:'a'.repeat(64),createdAt:'2026-12-08T09:00:00.000Z'};
 const next=appendProjectReceipt(r,2,q);assert.equal(next.revision,3);assert.deepEqual(mergeSimulationRegistries(r,next),next);
 assert.throws(()=>appendProjectReceipt(next,3,q),/SC_TRANSFER_DUPLICATE/);
 assert.throws(()=>appendProjectReceipt(r,2,{...q,projectId:'wrong'}),/SC_TRANSFER_RECEIPT/);
 assert.throws(()=>mergeSimulationRegistries(next,appendProjectReceipt(r,2,{...q,reviewSha256:'b'.repeat(64)})),/SC_TRANSFER_RECEIPT_CONFLICT/);
 const {projectId,...shared}=q;const other=appendCostReceipt(r,2,{...shared,rateId:'sc-rate-project1'});
 assert.throws(()=>appendCostReceipt(next,3,{...shared,rateId:'sc-rate-project1'}),/SC_TRANSFER_DUPLICATE/);
 assert.throws(()=>mergeSimulationRegistries(next,other),/SC_TRANSFER_RECEIPT_CONFLICT/);
});
