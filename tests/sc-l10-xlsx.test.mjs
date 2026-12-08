import test from 'node:test';import assert from 'node:assert/strict';
import * as xlsx from '../public/vendor/xlsx-YQ4lDkt_.js';
import {emptySimulationRegistry,mutateSimulationRegistry} from '../src/domain/smartCalculator/registry.ts';
import {templateValues} from '../src/domain/smartCalculator/demoExamples.ts';
import {decodeScWorkbook,encodeScWorkbook,extractScWorkbookRows} from '../src/domain/smartCalculator/xlsxAssumptions.ts';
const valid=(kind='IMPORT_DISTRIBUTION')=>{
 const r=mutateSimulationRegistry(emptySimulationRegistry(),0,{kind:'CREATE',id:'sim1',draft:{title:'=1+1',kind,values:templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:'Texte @sum, é'}});
 return mutateSimulationRegistry(r,1,{kind:'VALIDATE',id:'sim1',expectedRevision:1,reviewedAt:'2026-12-08T09:00:00.000Z',acknowledged:true});
};
test('SC XLSX real pinned codec roundtrip, strings and explicit units intact',()=>{
 for(const kind of ['IMPORT_DISTRIBUTION','TENDER']){
  const r=valid(kind),bytes=encodeScWorkbook(r,'sim1',1,xlsx),p=decodeScWorkbook(bytes,xlsx);
  assert.equal(p.review.status,'READY_FOR_REVIEW');assert.deepEqual(p.review.draft,r.simulations[0].draft);
  assert.ok(p.rows.find(r=>r[0]==='title')[2].startsWith('text:='));
 }
});
test('SC XLSX refuses numeric cells, cached formulas, linked cells, extra/hidden sheet and range',()=>{
 const bytes=encodeScWorkbook(valid(),'sim1',1,xlsx),book=xlsx.read(bytes,{type:'array',cellFormula:true,cellText:false,cellNF:true});
 for(const mutation of [
  b=>b.Sheets.SC.C4={t:'n',v:1},
  b=>b.Sheets.SC.C4={t:'s',v:'text:cached',f:'1+1'},
  b=>b.Sheets.SC.C4.l={Target:'https://example.invalid/'},
  b=>b.Sheets.SC.D4={t:'s',v:'extra'},
  b=>b.Sheets.SC['!ref']='A1:D10',
  b=>b.Workbook.Sheets[0].Hidden=1,
  b=>b.SheetNames.push('Other')
 ]){const copy=structuredClone(book);mutation(copy);assert.throws(()=>extractScWorkbookRows(copy));}
});
