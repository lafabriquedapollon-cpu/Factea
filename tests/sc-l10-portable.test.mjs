import test from 'node:test';import assert from 'node:assert/strict';
import {emptySimulationRegistry,mutateSimulationRegistry,appendQuoteReceipt} from '../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
import {exportNativeSnapshot,readNativeSnapshot,exportAssumptionsCsv,readCsvRows,reviewAssumptionsRows,reviewAssumptionsCsv,reviewPortableImport,confirmPortablePreview,readPortableFile,PORTABLE_LIMIT} from '../src/domain/smartCalculator/portable.ts';
const at='2026-12-08T09:00:00.000Z';
const create=(kind='IMPORT_DISTRIBUTION',extra={})=>mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:{title:'Simulation',kind,values:templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:'',...extra}});
const valid=(r=create())=>mutateSimulationRegistry(r,r.revision,{kind:'VALIDATE',id:'sim1',expectedRevision:1,reviewedAt:at,acknowledged:true});
test('SC portable native replays exact historical snapshot; excludes business receipts and creates fresh unvalidated draft',()=>{
 const r=appendQuoteReceipt(valid(),2,{operationId:'quote1',simulationId:'sim1',simulationRevision:1,documentId:'sc-quote-quote1',reviewSha256:'a'.repeat(64),createdAt:at});
 const edited=mutateSimulationRegistry(r,3,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...r.simulations[0].draft,price:'251'}});
 const text=exportNativeSnapshot(edited,'sim1',1),p=readNativeSnapshot(text),before=JSON.stringify(edited);
 assert.equal(p.draft.price,'250');assert.equal(p.source.revision,1);assert.equal(p.source.reviewedAt,at);assert.ok(!text.includes('quoteReceipts'));
 const plan=reviewPortableImport(edited,'copy1','NATIVE',text);assert.equal(plan.execution,'DISABLED');assert.deepEqual(confirmPortablePreview(edited,'copy1','NATIVE',text,plan,true),plan);
 const next=mutateSimulationRegistry(edited,edited.revision,plan.command);
 assert.equal(next.simulations.find(x=>x.id==='copy1').versions.length,0);assert.deepEqual(next.quoteReceipts,edited.quoteReceipts);assert.equal(JSON.stringify(edited),before);
 assert.throws(()=>exportNativeSnapshot(edited,'sim1',2),/SC_FILE_UNVALIDATED/);
});
test('SC portable native rejects altered canonical history, version, encoding and review',async()=>{
 const r=valid(),text=exportNativeSnapshot(r,'sim1',1),p=reviewPortableImport(r,'copy1','NATIVE',text);
 assert.throws(()=>readNativeSnapshot(text+' '));assert.throws(()=>readNativeSnapshot(text.replace('"version":1','"version":2')));
 const raw=JSON.parse(text);raw.source.versions[0].wire+=' ';assert.throws(()=>readNativeSnapshot(JSON.stringify(raw)));
 assert.throws(()=>confirmPortablePreview(r,'copy1','NATIVE',text,{...p,expectedRegistryRevision:3},true),/SC_FILE_STALE/);
 assert.throws(()=>confirmPortablePreview(r,'copy1','NATIVE',text,p,false),/SC_FILE_REVIEW/);
 assert.throws(()=>reviewPortableImport(r,'sim1','NATIVE',text),/SC_FILE_ID_USED/);
 assert.equal(await readPortableFile(new Blob([text])),text);
 await assert.rejects(()=>readPortableFile(new Blob([new Uint8Array([255])])),/SC_FILE_UTF8/);
 await assert.rejects(()=>readPortableFile(new Blob(['x'.repeat(PORTABLE_LIMIT+1)])),/SC_FILE_SIZE/);
});
test('SC CSV two templates roundtrip exact fields, embedded quotes, multiline and formula-like text escaped with text prefix',()=>{
 for(const kind of ['IMPORT_DISTRIBUTION','TENDER']){
  const r=valid(create(kind,{title:'=2+2',sourceText:'@SUM(1,2)\r\n"quote" ; é'})),wire=exportAssumptionsCsv(r,'sim1',1),p=reviewAssumptionsCsv(wire);
  assert.equal(p.status,'READY_FOR_REVIEW');assert.deepEqual(p.draft,r.simulations[0].draft);
  assert.ok(wire.includes('"text:=2+2"'));assert.ok(wire.includes('"text:@SUM(1,2)'));
  const review=reviewPortableImport(r,'copy1','CSV',wire);assert.deepEqual(confirmPortablePreview(r,'copy1','CSV',wire,review,true),review);
  assert.deepEqual(review.command.draft,r.simulations[0].draft);
 }
});
test('SC CSV errors expose exact row/field, reject formula, wrong unit, missing, unknown, duplicate, ambiguous numeric and syntax',()=>{
 const r=valid(),wire=exportAssumptionsCsv(r,'sim1',1),rows=readCsvRows(wire),i=rows.findIndex(x=>x[0]==='qtyOut');
 for(const [code,mutate] of [['NUMBER',x=>x[i][2]='=SUM(1,2)'],['UNIT',x=>x[i][1]='g'],['MISSING',x=>x.splice(i,1)],['UNKNOWN_FIELD',x=>x[i][0]='newField'],['DUPLICATE',x=>x.push(x[i])],['NUMBER',x=>x[i][2]='1,000'],['TEXT_PREFIX',x=>x[3][2]='=2+2']]){
  const copy=structuredClone(rows);mutate(copy);const p=reviewAssumptionsRows(copy);assert.equal(p.status,'REJECTED');assert.ok(p.issues.some(x=>x.code===code),JSON.stringify(p));
 }
 assert.equal(reviewAssumptionsCsv(wire+'"unclosed').status,'REJECTED');
 const bad=structuredClone(rows);bad[i][2]='11';assert.equal(reviewAssumptionsRows(bad).status,'REJECTED');
 const review=reviewPortableImport(r,'copy1','CSV',wire);assert.throws(()=>confirmPortablePreview(r,'copy1','CSV',wire.replace('"8"','"7"'),review,true));
 assert.throws(()=>reviewPortableImport(r,'copy1','XLSX',wire),/SC_FILE_FORMAT/);
});
