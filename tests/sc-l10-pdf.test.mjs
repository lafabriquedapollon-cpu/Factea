import test from 'node:test';import assert from 'node:assert/strict';
import {emptySimulationRegistry,mutateSimulationRegistry} from '../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
import {renderSimulationReport,simulationReportData,reportText} from '../src/pdf/simulationReport.ts';
const at='2026-12-08T09:00:00.000Z';
const create=(kind='IMPORT_DISTRIBUTION',sourceText='')=>mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:{title:'Simulation',kind,values:templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText}});
const valid=r=>mutateSimulationRegistry(r,r.revision,{kind:'VALIDATE',id:'sim1',expectedRevision:1,reviewedAt:at,acknowledged:true});
test('SC PDF exact historical snapshot, import and tender reference totals, no mutation',async()=>{
 const r=valid(create()),next=mutateSimulationRegistry(r,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...r.simulations[0].draft,price:'999'}}),before=JSON.stringify(next);
 const d=await simulationReportData(next,'sim1',1),central=d.comparison.rows[0];
 assert.equal(central.revenueMinor,'200000');assert.equal(central.costMinor,'144000');assert.equal(central.profitMinor,'56000');
 const out=await renderSimulationReport(next,'sim1',1);assert.match(new TextDecoder().decode(out.bytes.subarray(0,8)),/^%PDF-/);assert.match(out.sha256,/^[0-9a-f]{64}$/);
 assert.ok(out.layout.some(x=>x.text==='Resultat economique : 560,00 MAD'));assert.equal(JSON.stringify(next),before);
 const assumptions=out.layout.filter(x=>x.kind==='assumption');assert.equal(out.pageCount,2);
 assert.equal(assumptions.length,13);assert.ok(assumptions.every(x=>x.page===2));
 assert.ok(assumptions.some(x=>x.text.includes('[qtyOut] : 8 kg')));
 assert.equal(out.layout.find(x=>x.kind==='section'&&x.text.startsWith('2.')).page,2);
 assert.equal(out.layout.find(x=>x.kind==='section'&&x.text.startsWith('3.')).page,2);

 assert.equal((await renderSimulationReport(r,'sim1',1)).sha256,out.sha256);await assert.rejects(()=>renderSimulationReport(next,'sim1',2),/SC_FILE_UNVALIDATED/);
 const tender=await simulationReportData(valid(create('TENDER')),'sim1',1);
 assert.equal(tender.comparison.rows[0].revenueMinor,'150000');assert.equal(tender.comparison.rows[0].costMinor,'105000');assert.equal(tender.comparison.rows[0].profitMinor,'45000');
});
test('SC PDF multipage bounded layout and explicit unsupported glyph representation',async()=>{
 const r=valid(create('IMPORT_DISTRIBUTION','مرحباً é \\ test\n'+('A'.repeat(8000))));
 const o=await renderSimulationReport(r,'sim1',1);
 assert.ok(o.pageCount>2&&o.pageCount<=64);assert.ok(o.layout.every(x=>x.top>=31&&x.bottom<=269&&x.width<=180.001));
 assert.ok(o.layout.some(x=>x.text.includes('\\u{645}')));
 assert.equal(reportText('é 😀 \\'), 'é \\u{1F600} \\\\');
 for(let i=1;i<o.layout.length;i++){const a=o.layout[i-1],b=o.layout[i];assert.ok(a.page<b.page||a.page===b.page&&a.bottom<=b.top);}
 await assert.rejects(()=>renderSimulationReport(create(),'sim1',1),/SC_FILE_UNVALIDATED/);
});
