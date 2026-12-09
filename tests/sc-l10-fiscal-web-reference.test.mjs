// Documentary arithmetic checks for the CGI 2026 arts 99/121.
 // Inputs are hypothetical; these tests cannot admit a tariff or entitlement.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateImport,calculateVat} from '../src/domain/smartCalculator/fiscal.ts';
const asOf='2026-12-09',policy={currency:'MAD',scale:2,mode:'HALF_AWAY'};
const a=(id,value)=>({kind:'MANUAL',id,value,validFrom:'2026-01-01',validThrough:'2026-12-31',evidence:'Hypothetical scenario; CGI 2026 arithmetic reference only',reviewId:'webReference'});
const charge=(evidenceId,kind,basis,value,includedInVatBase)=>({evidenceId,kind,basis,parameter:a(evidenceId+'Rate',value),includedInVatBase});
const sample=()=>({version:1,asOf,policy,origin:'FICTITIOUS',regime:'FICTITIOUS',hsCode:'123456',valuationEvidence:'Synthetic value only',customsComponents:[{evidenceId:'lot',currency:'USD',amount:'1000',customsFx:a('cf','10'),paymentFx:a('pf','9.5')}],charges:[charge('duty','DUTY','VALUE','0.1',true),charge('entryTax','OTHER_TAX','FIXED','25',true),charge('bank','BANK','FIXED','50',false)],vatRate:a('vat','0.2'),recovery:a('recovery','0.5'),paymentDate:asOf});
test('CGI art 121 arithmetic scenario: other entry tax included, bank excluded, two FX rates',()=>{
 const x=calculateImport(sample());
 assert.equal(x.status,'SIMULATION_MANUAL');
 assert.deepEqual([x.customsValueMinor,x.supplierPaymentMinor,x.vatBaseMinor,x.vatMinor,x.cashOutMinor,x.recoverableMinor,x.economicMinor,x.automaticRecoveryCashMinor],['1000000','950000','1102500','220500','1278000','110250','1167750','0']);
 assert.deepEqual(x.charges.map(c=>c.minor.toString()),['100000','2500','5000']);
});
test('10% is a hypothetical selected reduced rate, not an inferred classification',()=>{
 const s=sample();s.vatRate=a('vat','0.1');const x=calculateImport(s);
 assert.deepEqual([x.vatBaseMinor,x.vatMinor,x.cashOutMinor,x.recoverableMinor,x.economicMinor],['1102500','110250','1167750','55125','1112625']);
});
test('recovery 0/50/100 percent never changes gross import cash or implies refund',()=>{
 for(const [r,rec,cost] of [['0','0','1278000'],['0.5','110250','1167750'],['1','220500','1057500']]){
  const s=sample();s.recovery=a('recovery',r);const x=calculateImport(s);
  assert.deepEqual([x.cashOutMinor,x.recoverableMinor,x.economicMinor,x.automaticRecoveryCashMinor],['1278000',rec,cost,'0']);
 }
});
test('domestic HT/TTC with explicitly selected rates and partial recovery',()=>{
 for(const [rate,ht,ttc,tax,rec,economic] of [['0.2','1000','1200','20000','10000','110000'],['0.1','1000','1100','10000','5000','105000']]){
  const calc=(basis,amount)=>calculateVat({version:1,asOf,policy,basis,amount,rate:a('vat',rate),recovery:a('rec','0.5'),evidenceId:'invoice',paymentDate:asOf});
  const h=calc('HT',ht),t=calc('TTC',ttc);
  assert.deepEqual(h.amounts,t.amounts);
  assert.deepEqual([h.amounts.net,h.amounts.vat,h.amounts.recoverable,h.amounts.economic,h.cashOutMinor,h.automaticRecoveryCashMinor],['100000',tax,rec,economic,String(Number(ttc)*100),'0']);
 }
});
test('unadmitted rule, expired rate, duplicate source and recovery above 100% refuse',()=>{
 for(const [mutate,code] of [
  [s=>s.vatRate.kind='DOCUMENTARY_CANDIDATE',/RULE_NOT_ADMITTED/],
  [s=>s.vatRate.validThrough='2026-12-08',/RULE_EXPIRED/],
  [s=>s.charges[1].evidenceId='lot',/DUP_EVIDENCE/],
  [s=>s.recovery.value='1.01',/FRACTION/],
  [s=>s.customsComponents[0].customsFx.value='0',/FX/],
 ]){const s=sample();mutate(s);assert.throws(()=>calculateImport(s),code);}
});
test('manual mode does not guarantee statutory completeness: missing entry tax is a different scenario',()=>{
 const s=sample();s.charges[1].includedInVatBase=false;const x=calculateImport(s);
 assert.equal(x.status,'SIMULATION_MANUAL');assert.equal(x.vatBaseMinor,'1100000');assert.equal(x.vatMinor,'220000');
 // An authoritative rules layer MUST NOT treat this manual result as an admitted legal assessment.
});

import {reconcileImportBasis} from '../labs/smart-calculator-l10/import-basis-review.mjs';
const review=()=>({version:1,referenceEdition:'CGI_2026_ART_121',declarationReference:'Fictitious declaration',reviewedOn:asOf,eventDate:asOf,origin:'FICTITIOUS',regime:'FICTITIOUS',hsCode:'123456',customsValueMinor:'1000000',entryTaxesComplete:true,valuationReconciled:true,outsideCostsReviewed:true,entryTaxes:[{evidenceId:'duty',sourceLine:'Line 1',kind:'DUTY',minor:'100000'},{evidenceId:'entryTax',sourceLine:'Line 2',kind:'OTHER_TAX',minor:'2500'}]});
test('article 121 reviewed inventory matches exact computed basis and stays manual',()=>{
 const s=sample(),r=review(),before=JSON.stringify({s,r}),v=reconcileImportBasis(s,r);
 assert.equal(v.status,'RECONCILED_MANUAL_ONLY');assert.equal(v.inventoryRows,2);assert.equal(v.vatBaseMinor,'1102500');assert.equal(v.calculation.vatMinor,'220500');assert.equal(v.calculation.cashOutMinor,'1278000');
 assert.equal(v.sourceAuthenticity,'NOT_VERIFIED');assert.equal(v.legalApplicability,'NOT_VERIFIED');assert.equal(v.taxCompleteness,'DECLARED_ONLY');assert.equal(JSON.stringify({s,r}),before);
});
test('reconciled import refuses omitted, excess, misclassified or mismatched tax lines',()=>{
 for(const change of [r=>r.entryTaxes.pop(),r=>r.entryTaxes.push({evidenceId:'extra',sourceLine:'Line 3',kind:'OTHER_TAX',minor:'1'}),r=>r.entryTaxes[1].minor='2501',r=>r.entryTaxes[1].kind='DUTY']){
  const r=review();change(r);assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_TAX_INVENTORY/);
 }
 const s=sample();s.charges.pop();s.charges.pop();assert.throws(()=>reconcileImportBasis(s,review()),/IMPORT_BASIS_TAX_INVENTORY/);
});
test('reconciled import refuses excluded entry taxes and outside service in VAT basis',()=>{
 for(const i of [0,1,2]){const s=sample();s.charges[i].includedInVatBase=!s.charges[i].includedInVatBase;assert.throws(()=>reconcileImportBasis(s,review()),/IMPORT_BASIS_INCLUSION/);}
});
test('reconciled import refuses unresolved review and declaration scope mismatch',()=>{
 for(const key of ['entryTaxesComplete','valuationReconciled','outsideCostsReviewed']){const r=review();r[key]=false;assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_REVIEW_REQUIRED/);}
 for(const [key,value] of [['origin','OTHER'],['regime','OTHER'],['hsCode','654321']]){const r=review();r[key]=value;assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_DECLARATION_SCOPE/);}
 const r=review();r.customsValueMinor='999999';assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_CUSTOMS_VALUE/);
});
test('reconciled import refuses duplicate evidence or declaration line, invalid amounts and dates',()=>{
 for(const key of ['evidenceId','sourceLine']){const r=review();r.entryTaxes[1][key]=r.entryTaxes[0][key];assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_DUPLICATE_LINE/);}
 for(const v of ['-1','02500','2.5']){const r=review();r.entryTaxes[1].minor=v;assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_MINOR/);}
 for(const [key,v] of [['reviewedOn','2026-12-08'],['reviewedOn','2026-12-10'],['eventDate','2025-12-31']]){const r=review();r[key]=v;assert.throws(()=>reconcileImportBasis(sample(),r),/IMPORT_BASIS_REFERENCE_SCOPE/);}
});
test('reconciled import zero declared taxes does not invent duty or certify exemption',()=>{
 const s=sample(),r=review();s.charges=s.charges.filter(c=>c.kind==='BANK');r.entryTaxes=[];
 const v=reconcileImportBasis(s,r);assert.equal(v.inventoryRows,0);assert.equal(v.vatBaseMinor,'1000000');assert.equal(v.legalApplicability,'NOT_VERIFIED');
});
